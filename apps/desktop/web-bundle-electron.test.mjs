// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {sha256} from './web-bundle.mjs';
import {issuer} from './navigation.mjs';

import {
  createElectronDashboardHandler,
  forwardElectronRequest,
  installElectronDashboard,
  isolateDashboardCaches
} from './web-bundle-electron.mjs';

function fixture(){
  const assets=new Map([
    ['index.html',Buffer.from('<html>Local</html>')],
    ['assets/main.js',Buffer.from('local fixture')]
  ]);

  const candidate={
    source:'packaged',
    digest:'a'.repeat(64),

    manifest:{
      files:[...assets].map(([path,bytes])=>({
        path,
        size:bytes.length,
        sha256:sha256(bytes)
      }))
    },

    async readAsset(path){
      return Buffer.from(assets.get(path));
    }
  };

  const events=[];
  const forwarded=[];

  let registered=null;

  const accountSession={
    async fetch(request,options){
      forwarded.push({request,options});
      return new Response('network');
    },

    async clearStorageData(options){
      events.push(['storage',options]);
    },

    async clearCache(){
      events.push(['cache']);
    },

    protocol:{
      handle(scheme,handler){
        assert.equal(scheme,'https');
        registered=handler;
        events.push(['handle',scheme]);
      },

      unhandle(scheme){
        registered=null;
        events.push(['unhandle',scheme]);
      }
    }
  };

  return {
    assets,
    candidate,
    accountSession,
    events,
    forwarded,
    registered:()=>registered,

    handler:createElectronDashboardHandler({
      accountSession,candidate
    })
  };
}

function request(path,overrides={}){
  return {
    url:issuer+path,
    method:'GET',
    mode:'cors',
    destination:'empty',
    referrer:'',
    headers:new Headers(),
    ...overrides
  };
}

function navigation(path){
  return request(path,{
    headers:new Headers({
      'sec-fetch-mode':'navigate',
      'sec-fetch-dest':'document'
    })
  });
}

test('Chromium navigation metadata selects local document',async()=>{
  const {handler}=fixture();

  const response=await handler(
    navigation('/dashboard')
  );

  assert.equal(response.status,200);
  assert.equal(await response.text(),'<html>Local</html>');
});

test('missing navigation metadata cannot turn a fetch into dashboard HTML',async()=>{
  const {handler}=fixture();

  const response=await handler(
    request('/dashboard')
  );

  assert.equal(await response.text(),'network');
});

test('local asset with dashboard referrer is verified and served',async()=>{
  const {handler}=fixture();

  const response=await handler(
    request('/assets/main.js',{
      initiatorOrigin:issuer,
      headers:new Headers({
        referer:issuer+'/dashboard'
      })
    })
  );

  assert.equal(await response.text(),'local fixture');
});

test('signed asset requested by hosted sign-in page remains hosted',async()=>{
  const {handler,forwarded}=fixture();

  const input=request('/assets/main.js',{
    referrer:issuer+'/signin'
  });

  assert.equal(
    await (await handler(input)).text(),
    'network'
  );

  assert.equal(forwarded[0].request,input);
});

test('foreign initiator cannot select signed local assets',async()=>{
  const {handler}=fixture();

  const response=await handler(
    request('/assets/main.js',{
      referrer:issuer+'/dashboard',
      initiatorOrigin:'https://example.test'
    })
  );

  assert.equal(await response.text(),'network');
});

test('API mutations retain the original request object',async()=>{
  const {handler,forwarded}=fixture();

  const input=new Request(
    issuer+'/account/files',
    {
      method:'POST',
      body:'fixture upload'
    }
  );

  await handler(input);

  assert.equal(forwarded.length,1);
  assert.equal(forwarded[0].request,input);

  assert.deepEqual(
    forwarded[0].options,
    {bypassCustomProtocolHandlers:true}
  );

  assert.equal(await input.text(),'fixture upload');
});

test('network forwarding uses the original session',async()=>{
  const {
    accountSession,forwarded
  }=fixture();

  const input=new Request(
    issuer+'/account/environment'
  );

  await forwardElectronRequest(
    accountSession,input
  );

  assert.equal(forwarded[0].request,input);

  assert.deepEqual(
    forwarded[0].options,
    {bypassCustomProtocolHandlers:true}
  );
});

test('service worker responses are blocked without network fallback',async()=>{
  const {handler,forwarded}=fixture();

  const response=await handler(
    request('/service-worker.js')
  );

  assert.equal(response.status,404);
  assert.equal(forwarded.length,0);
});

test('cache isolation preserves persistent account storage',async()=>{
  const {
    accountSession,events
  }=fixture();

  await isolateDashboardCaches(
    accountSession
  );

  assert.deepEqual(events,[
    [
      'storage',{
        origin:issuer,
        storages:[
          'serviceworkers',
          'cachestorage'
        ]
      }
    ],
    ['cache']
  ]);
});

test('cache isolation completes before HTTPS handler installation',async()=>{
  const {
    accountSession,candidate,events,registered
  }=fixture();

  const installed=await installElectronDashboard({
    accountSession,candidate
  });

  assert.equal(installed.digest,candidate.digest);

  assert.equal(typeof registered(),'function');

  assert.deepEqual(
    events.map(event=>event[0]),
    ['storage','cache','handle']
  );

  installed.dispose();
  installed.dispose();

  assert.equal(registered(),null);

  assert.deepEqual(
    events.map(event=>event[0]),
    ['storage','cache','handle','unhandle']
  );
});

test('failed cache isolation never installs protocol handler',async()=>{
  const {
    accountSession,candidate,registered
  }=fixture();

  accountSession.clearStorageData=async()=>{
    throw new Error('Fixture cache failure');
  };

  await assert.rejects(
    installElectronDashboard({
      accountSession,candidate
    }),
    /Fixture cache failure/
  );

  assert.equal(registered(),null);
});

test('damaged verified asset is never replaced with hosted bytes',async()=>{
  const {
    handler,assets,forwarded
  }=fixture();

  assets.set(
    'assets/main.js',
    Buffer.from('corrupt')
  );

  const response=await handler(
    request('/assets/main.js',{
      referrer:issuer+'/dashboard'
    })
  );

  assert.equal(response.status,503);
  assert.equal(forwarded.length,0);
});
