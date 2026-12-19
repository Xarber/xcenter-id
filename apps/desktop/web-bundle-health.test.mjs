// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  waitForDashboardHealth,
  waitForLoopbackHealthForTest
} from './web-bundle-health.mjs';

const origin='https://id.xcenter.it';
const digest='a'.repeat(64);

function fixture(){
  const state={
    lifecycle:{
      state:'active',
      pending:0
    },

    ownership:{
      mode:'local',
      generation:1,
      frameId:'main-frame',
      loaderId:'local-document',
      closed:false
    },

    correlation:{
      closed:false,
      pending:0
    },

    health:{
      verifiedScripts:1,
      blockedResources:0
    }
  };

  const observed={
    origin,
    readyState:'complete',
    secureContext:true,
    nodeAvailable:false,
    mounted:true,
    textLength:100,
    interactive:3
  };

  const adapter={
    digest,

    snapshot(){
      return structuredClone(state);
    }
  };

  const contents={
    debugger:{
      isAttached:()=>true
    },

    isDestroyed:()=>false,

    getURL:()=>origin+'/dashboard',

    async executeJavaScriptInIsolatedWorld(
      world,scripts
    ){
      assert.equal(world,1001);

      assert.equal(scripts.length,1);

      return structuredClone(observed);
    }
  };

  return {
    state,
    observed,
    adapter,
    contents,

    run(overrides={}){
      return waitForDashboardHealth({
        adapter,
        contents,
        digest,
        timeoutMs:40,
        intervalMs:1,
        stableSamples:2,
        ...overrides
      });
    }
  };
}

test('stable mounted signed document satisfies health gate',async()=>{
  const f=fixture();

  // Windows CI can pause a worker while the test runner starts other suites.
  const health=await f.run({timeoutMs:2000});

  assert.ok(health);
  assert.equal(health.digest,digest);
  assert.equal(health.loaderId,'local-document');
  assert.equal(health.stableSamples,2);
  assert.equal(Object.isFrozen(health),true);
});

test('wrong bundle identity cannot confirm',async()=>{
  const f=fixture();

  assert.equal(
    await f.run({
      digest:'b'.repeat(64)
    }),
    null
  );
});

test('hosted document cannot confirm a local trial',async()=>{
  const f=fixture();

  f.state.ownership.mode='hosted';

  assert.equal(await f.run(),null);
});

test('HTML alone cannot confirm without verified scripts',async()=>{
  const f=fixture();

  f.state.health.verifiedScripts=0;

  assert.equal(await f.run(),null);
});

test('blocked local resources prevent confirmation',async()=>{
  const f=fixture();

  f.state.health.blockedResources=1;

  assert.equal(await f.run(),null);
});

test('failed interception cannot confirm',async()=>{
  const f=fixture();

  f.state.lifecycle.state='failed';

  assert.equal(await f.run(),null);
});

test('outstanding requests prevent confirmation',async()=>{
  const f=fixture();

  f.state.lifecycle.pending=1;

  assert.equal(await f.run(),null);
});

test('unmounted application cannot confirm',async()=>{
  const f=fixture();

  f.observed.mounted=false;

  assert.equal(await f.run(),null);
});

test('blank application shell cannot confirm',async()=>{
  const f=fixture();

  f.observed.textLength=0;

  assert.equal(await f.run(),null);
});

test('application without interactive content cannot confirm',async()=>{
  const f=fixture();

  f.observed.interactive=0;

  assert.equal(await f.run(),null);
});

test('insecure renderer cannot confirm',async()=>{
  const f=fixture();

  f.observed.secureContext=false;

  assert.equal(await f.run(),null);
});

test('renderer with Node access cannot confirm',async()=>{
  const f=fixture();

  f.observed.nodeAvailable=true;

  assert.equal(await f.run(),null);
});

test('foreign navigation cannot confirm',async()=>{
  const f=fixture();

  f.contents.getURL=()=>
    'https://example.com/dashboard';

  assert.equal(await f.run(),null);
});

test('document replacement during observation cannot confirm',async()=>{
  const f=fixture();

  f.contents.executeJavaScriptInIsolatedWorld=
    async()=>{
      f.state.ownership.generation++;

      return structuredClone(f.observed);
    };

  assert.equal(await f.run(),null);
});

test('detached debugger cannot confirm',async()=>{
  const f=fixture();

  f.contents.debugger.isAttached=()=>false;

  assert.equal(await f.run(),null);
});

test('destroyed renderer cannot confirm',async()=>{
  const f=fixture();

  f.contents.isDestroyed=()=>true;

  assert.equal(await f.run(),null);
});

test('stalled renderer observation is bounded',async()=>{
  const f=fixture();

  f.contents.executeJavaScriptInIsolatedWorld=
    ()=>new Promise(()=>{});

  assert.equal(await f.run(),null);
});

test('cancelled health assessment cannot confirm',async()=>{
  const f=fixture();

  const controller=new AbortController();

  controller.abort();

  await assert.rejects(
    f.run({
      signal:controller.signal
    }),
    {name:'AbortError'}
  );
});

test('production health origin cannot be overridden',async()=>{
  const f=fixture();

  f.contents.getURL=()=>
    'http://127.0.0.1:1234/docs';

  f.observed.origin=
    'http://127.0.0.1:1234';

  assert.equal(
    await f.run({
      origin:f.observed.origin
    }),
    null
  );
});

test('test health entry point refuses external origins',()=>{
  assert.throws(
    ()=>waitForLoopbackHealthForTest({
      origin:'https://example.com'
    }),
    /Invalid loopback health fixture origin/
  );
});
