// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';

import {
  prepareDesktopDashboard
} from './web-bundle-startup.mjs';

import {
  desktopBundleTrust
} from './web-bundle-trust.mjs';

const keys=generateKeyPairSync('ed25519');

const trust={
  enabled:true,

  publicKey:keys.publicKey.export({
    type:'spki',
    format:'pem'
  })
};

function fixture(overrides={}){
  const events=[];
  const accountSession={};

  const candidate={
    digest:'a'.repeat(64)
  };

  const runtime={
    async prepareStartup(options){
      events.push('startup');

      assert.equal(options.checkUpdates,false);

      return {
        mode:'local',
        backendVerified:true,
        trial:false,
        candidate
      };
    }
  };

  const options={
    packaged:true,
    trust,
    root:'/fixture/cache',
    packagedRoot:'/fixture/package',
    expectedVersion:'1.9.12',
    accountSession,

    createRuntime(config){
      events.push('runtime');

      assert.equal(
        config.publicKey.asymmetricKeyType,
        'ed25519'
      );

      return runtime;
    },

    async prepareSession(value){
      assert.equal(value,accountSession);

      events.push('session');
    },

    ...overrides
  };

  return {
    options,
    events,
    candidate,
    runtime
  };
}

test('disabled preview trust keeps local startup disabled',async()=>{
  const f=fixture({
    trust:{
      enabled:false,
      updatesEnabled:false,
      publicKey:null
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('development builds never activate local dashboard',async()=>{
  const f=fixture({
    packaged:false
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('invalid public key cannot start the runtime',async()=>{
  const f=fixture({
    trust:{
      enabled:true,
      publicKey:'not a public key'
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('non Ed25519 trust keys are refused',async()=>{
  const pair=generateKeyPairSync('ec',{
    namedCurve:'prime256v1'
  });

  const f=fixture({
    trust:{
      enabled:true,

      publicKey:pair.publicKey.export({
        type:'spki',
        format:'pem'
      })
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('verified local selection precedes session cleanup',async()=>{
  const f=fixture();

  const result=await prepareDesktopDashboard(
    f.options
  );

  assert.equal(result.candidate,f.candidate);
  assert.equal(result.runtime,f.runtime);
  assert.equal(Object.isFrozen(result),true);

  assert.deepEqual(f.events,[
    'runtime',
    'startup',
    'session'
  ]);
});

test('hosted fallback does not clear account storage',async()=>{
  const f=fixture({
    createRuntime(){
      return {
        async prepareStartup(){
          return {
            mode:'hosted',
            backendVerified:false
          };
        }
      };
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('unverified or trial candidates cannot activate',async()=>{
  for(const selection of [
    {
      mode:'local',
      backendVerified:false,
      trial:false,
      candidate:{}
    },
    {
      mode:'local',
      backendVerified:true,
      trial:true,
      candidate:{}
    },
    {
      mode:'local',
      backendVerified:true,
      trial:false,
      candidate:null
    }
  ]){
    const f=fixture({
      createRuntime(){
        return {
          async prepareStartup(){
            return selection;
          }
        };
      }
    });

    assert.equal(
      await prepareDesktopDashboard(f.options),
      null
    );

    assert.deepEqual(f.events,[]);
  }
});

test('runtime failure preserves hosted startup',async()=>{
  const f=fixture({
    createRuntime(){
      throw new Error('Fixture runtime failure');
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('session preparation failure prevents local activation',async()=>{
  const f=fixture({
    async prepareSession(){
      throw new Error('Fixture session failure');
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[
    'runtime',
    'startup'
  ]);
});

test('aborted startup cannot activate local content',async()=>{
  const controller=new AbortController();

  controller.abort();

  const f=fixture({
    signal:controller.signal
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );

  assert.deepEqual(f.events,[]);
});

test('abort during session preparation prevents activation',async()=>{
  const controller=new AbortController();

  const f=fixture({
    signal:controller.signal,

    async prepareSession(){
      controller.abort();
    }
  });

  assert.equal(
    await prepareDesktopDashboard(f.options),
    null
  );
});


test('production trust pins the approved identity',async()=>{
  if(!desktopBundleTrust.enabled){
    assert.equal(
      desktopBundleTrust.updatesEnabled,false
    );
    assert.equal(
      desktopBundleTrust.publicKey,null
    );
    return;
  }

  const {createPublicKey,createHash}=
    await import('node:crypto');

  assert.equal(
    desktopBundleTrust.updatesEnabled,true
  );

  const key=createPublicKey(
    desktopBundleTrust.publicKey
  );

  assert.equal(
    key.asymmetricKeyType,'ed25519'
  );

  assert.equal(
    createHash('sha256')
      .update(key.export({
        format:'der',
        type:'spki'
      }))
      .digest('hex'),
    'aec62495cb8fb36c23cb2136b7b505d7c88627d0bd229f3737912887b4da2f41'
  );
});
test('unreachable discovery signals a disconnected launch, never live access',async()=>{
  for(const [reason,backendVerified,allow] of [
    ['compatibility-unavailable',false,true],
    ['incompatible',true,false],
    ['persistent-state-unavailable',true,false],
    ['compatibility-unavailable',true,false],
  ]){
    const f=fixture();
    f.runtime.prepareStartup=async()=>({mode:'hosted',reason,backendVerified,candidate:null});
    let fallback=false;
    const value=await prepareDesktopDashboard({
      ...f.options,onCompatibilityUnavailable:()=>{fallback=true;},
    });
    assert.equal(value,null);
    assert.equal(fallback,allow);
    assert.ok(!f.events.includes('session'));
  }
});
