// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateKeyPairSync
} from 'node:crypto';

import {
  mkdtemp,
  readdir,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {
  bundleLimits,
  sha256
} from './web-bundle.mjs';

import {
  signBundleManifest
} from './generate-web-bundle.mjs';

import {
  createBundleStore
} from './web-bundle-store.mjs';

import {
  createBundleTransport,
  updateOrigin
} from './web-bundle-transport.mjs';

const keys=generateKeyPairSync('ed25519');

const runtime={
  desktopProtocol:1,
  apiProtocol:1
};

const currentURL=
  updateOrigin+'/desktop-bundles/current/manifest.json';

function release(
  version='1.9.13',
  content='dashboard',
  compatibility=runtime,
  key=keys.privateKey,
  sequence=1
){
  const assets=new Map([
    [
      'index.html',
      Buffer.from(`<html>${content}</html>`)
    ],
    [
      '_expo/static/js/web/main.js',
      Buffer.from('console.log("fixture")')
    ]
  ]);

  const signed=signBundleManifest({
    format:2,
    version,
    sequence,
    revision:'a'.repeat(40),
    compatibility,
    files:[...assets].map(([path,bytes])=>({
      path,
      size:bytes.length,
      sha256:sha256(bytes)
    }))
  },key);

  const digest=sha256(signed.manifestBytes);

  const base=updateOrigin+
    '/desktop-bundles/releases/'+digest;

  const endpoints=new Map([
    [currentURL,signed.manifestBytes],
    [base+'/manifest.sig',signed.signature],
    ...[...assets].map(([path,bytes])=>[
      base+'/web/'+path,
      bytes
    ])
  ]);

  return {
    ...signed,
    digest,
    assets,
    endpoints,
    base,
    readAsset:async entry=>
      Buffer.from(assets.get(entry.path))
  };
}

function response(
  url,
  bytes,
  {
    status=200,
    headers={},
    redirected=false
  }={}
){
  const result=new Response(bytes,{
    status,
    headers
  });

  // Simulate the URL and redirect information supplied
  // by a real fetch response. No network is contacted.
  Object.defineProperties(result,{
    url:{value:url},
    redirected:{value:redirected}
  });

  return result;
}

async function fixture(t,input=release(),override=null){
  const root=await mkdtemp(
    join(tmpdir(),'xid-bundle-transport-test-')
  );

  t.after(()=>rm(root,{
    recursive:true,
    force:true
  }));

  const calls=[];

  const store=createBundleStore({
    root,
    runtime,
    publicKey:keys.publicKey
  });

  const transport=createBundleTransport({
    runtime,
    publicKey:keys.publicKey,

    fetchImpl:async(url,options)=>{
      calls.push({url,options});

      options.signal.throwIfAborted();

      const bytes=input.endpoints.get(url);

      if(override){
        const result=await override(
          url,
          options,
          bytes
        );

        if(result!==undefined)return result;
      }

      if(!bytes)
        return response(url,null,{status:404});

      return response(url,bytes,{
        headers:{
          'content-length':String(bytes.length)
        }
      });
    }
  });

  return {
    root,
    store,
    transport,
    calls,
    input
  };
}

async function install(store,input){
  const candidate=await store.stage(input);
  await store.beginTrial(candidate.digest);
  await store.confirmTrial(candidate.digest);

  return {...candidate,source:'active'};
}

test('trusted complete download stages without activation',async t=>{
  const {
    store,transport,calls,input
  }=await fixture(t);

  const result=await transport.stageUpdate({store});

  assert.equal(result.action,'staged');

  assert.equal(
    result.candidate.digest,
    input.digest
  );

  assert.deepEqual(
    calls.map(call=>call.url),
    [...input.endpoints.keys()]
  );

  const state=await store.state();

  assert.equal(state.active,null);
  assert.equal(state.trial,null);
  assert.equal(state.highWater,null);
});

test('update requests carry no account credentials',async t=>{
  const {
    store,transport,calls
  }=await fixture(t);

  await transport.stageUpdate({store});

  for(const {url,options} of calls){
    assert.equal(new URL(url).origin,updateOrigin);
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');

    assert.equal(
      options.referrerPolicy,
      'no-referrer'
    );

    const headers=new Headers(options.headers);

    for(const name of [
      'cookie',
      'authorization',
      'referer'
    ])assert.equal(headers.has(name),false);
  }
});

test('HTTP redirects are refused',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(),url=>
    response(url,null,{status:302})
  );

  await assert.rejects(
    transport.stageUpdate({store}),
    /HTTP status 302/
  );

  assert.equal(calls.length,1);
});

test('redirected or foreign response URL is refused',async t=>{
  for(const foreign of [false,true]){
    const {
      store,transport,calls
    }=await fixture(t,release(),(url,_,bytes)=>
      response(
        foreign?'https://example.test/manifest.json':url,
        bytes,
        {redirected:!foreign}
      )
    );

    await assert.rejects(
      transport.stageUpdate({store}),
      /Unexpected bundle response origin/
    );

    assert.equal(calls.length,1);
  }
});

test('oversized manifest content-length is refused',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(),(url,_,bytes)=>
    response(url,bytes,{
      headers:{
        'content-length':String(
          bundleLimits.manifestBytes+1
        )
      }
    })
  );

  await assert.rejects(
    transport.stageUpdate({store}),
    /exceeds size limit/
  );

  assert.equal(calls.length,1);
});

test('oversized streaming manifest without length is refused',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(),url=>
    response(url,new ReadableStream({
      start(controller){
        controller.enqueue(
          new Uint8Array(bundleLimits.manifestBytes)
        );

        controller.enqueue(new Uint8Array(1));
        controller.close();
      }
    }))
  );

  await assert.rejects(
    transport.stageUpdate({store}),
    /exceeds size limit/
  );

  assert.equal(calls.length,1);
});

test('encoded download responses are refused',async t=>{
  const {
    store,transport
  }=await fixture(t,release(),(url,_,bytes)=>
    response(url,bytes,{
      headers:{'content-encoding':'gzip'}
    })
  );

  await assert.rejects(
    transport.stageUpdate({store}),
    /Unexpected bundle content encoding/
  );
});

test('invalid detached signature prevents all asset downloads',async t=>{
  const input=release();

  const {
    store,transport,calls
  }=await fixture(t,input,url=>{
    if(url.endsWith('/manifest.sig'))
      return response(url,Buffer.alloc(64));
  });

  await assert.rejects(
    transport.stageUpdate({store}),
    /signature verification failed/
  );

  assert.equal(calls.length,2);
});

test('untrusted signing key prevents asset downloads',async t=>{
  const other=generateKeyPairSync('ed25519');

  const {
    store,transport,calls
  }=await fixture(t,release(
    '1.9.13',
    'untrusted',
    runtime,
    other.privateKey
  ));

  await assert.rejects(
    transport.stageUpdate({store}),
    /signature verification failed/
  );

  assert.equal(calls.length,2);
});

test('truncated signature is refused',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(),url=>{
    if(url.endsWith('/manifest.sig'))
      return response(url,Buffer.alloc(63));
  });

  await assert.rejects(
    transport.stageUpdate({store}),
    /Unexpected bundle response length/
  );

  assert.equal(calls.length,2);
});

test('newer incompatible bundle is not downloaded',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(
    '2.0.0',
    'incompatible',
    {desktopProtocol:2,apiProtocol:1}
  ));

  const result=await transport.stageUpdate({store});

  assert.equal(result.action,'keep-local');
  assert.equal(result.reason,'incompatible');
  assert.equal(calls.length,2);
});

test('newer local bundle requires no asset download',async t=>{
  const {
    store,transport,calls
  }=await fixture(t);

  const local=await install(
    store,
    release('1.9.14')
  );

  const result=await transport.stageUpdate({
    store,local
  });

  assert.equal(result.action,'keep-local');
  assert.equal(result.reason,'downgrade');
  assert.equal(calls.length,2);
});

test('identical release requires no asset download',async t=>{
  const input=release();

  const {
    store,transport,calls
  }=await fixture(t,input);

  const local=await install(store,input);

  const result=await transport.stageUpdate({
    store,local
  });

  assert.equal(result.reason,'current');
  assert.equal(calls.length,2);
});

test('same-version substitution prevents asset downloads',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(
    '1.9.13','replacement'
  ));

  const local=await install(store,release());

  const result=await transport.stageUpdate({
    store,local
  });

  assert.equal(result.reason,'version-conflict');
  assert.equal(calls.length,2);
});

test('corrupt asset preserves confirmed active bundle',async t=>{
  const input=release('1.9.14');

  const {
    store,transport,root
  }=await fixture(t,input,(url,_,bytes)=>{
    if(url.endsWith('/web/index.html')){
      const corrupt=Buffer.from(bytes);
      corrupt[0]^=1;

      return response(url,corrupt);
    }
  });

  const local=await install(store,release());

  await assert.rejects(
    transport.stageUpdate({store,local}),
    /integrity verification failed/
  );

  assert.equal(
    (await store.state()).active,
    local.digest
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    [local.digest]
  );
});

test('truncated asset never enters managed cache',async t=>{
  const {
    store,transport,root
  }=await fixture(t,release(),(url,_,bytes)=>{
    if(url.endsWith('/web/index.html'))
      return response(url,bytes.subarray(1));
  });

  await assert.rejects(
    transport.stageUpdate({store}),
    /Unexpected bundle response length/
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    []
  );
});

test('oversized asset never enters managed cache',async t=>{
  const {
    store,transport,root
  }=await fixture(t,release(),(url,_,bytes)=>{
    if(url.endsWith('/web/index.html'))
      return response(
        url,
        Buffer.concat([bytes,Buffer.from('x')])
      );
  });

  await assert.rejects(
    transport.stageUpdate({store}),
    /exceeds size limit/
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    []
  );
});

test('network failure leaves installed bundle unchanged',async t=>{
  const {
    store,transport
  }=await fixture(t,release(),()=>{
    throw new Error('Network unavailable');
  });

  const local=await install(
    store,
    release('1.9.12')
  );

  await assert.rejects(
    transport.stageUpdate({store,local}),
    /Network unavailable/
  );

  assert.equal(
    (await store.state()).active,
    local.digest
  );
});

test('aborted update never starts a network request',async t=>{
  const {
    store,transport,calls
  }=await fixture(t);

  const controller=new AbortController();

  controller.abort();

  await assert.rejects(
    transport.stageUpdate({
      store,
      signal:controller.signal
    }),
    {name:'AbortError'}
  );

  assert.equal(calls.length,0);
});

test('aborted asset retrieval removes incomplete staging',async t=>{
  const controller=new AbortController();

  const {
    store,transport,root
  }=await fixture(t,release(),(url,_,bytes)=>{
    if(url.endsWith('/web/index.html')){
      controller.abort();
      return response(url,bytes);
    }
  });

  await assert.rejects(
    transport.stageUpdate({
      store,
      signal:controller.signal
    }),
    {name:'AbortError'}
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    []
  );
});

test('independent hosted revision downloads without version increment',async t=>{
  const input=release(
    '1.9.13','updated dashboard',
    runtime,keys.privateKey,2
  );

  const {
    store,transport,calls
  }=await fixture(t,input);

  const local=await install(
    store,
    release(
      '1.9.13','original dashboard',
      runtime,keys.privateKey,1
    )
  );

  const result=await transport.stageUpdate({
    store,local
  });

  assert.equal(result.action,'staged');
  assert.equal(result.candidate.manifest.sequence,2);
  assert.equal(calls.length,input.endpoints.size);

  const state=await store.state();

  assert.equal(state.active,local.digest);
  assert.equal(state.trial,null);
  assert.equal(state.highWater.sequence,1);
});

test('older hosted revision downloads no assets',async t=>{
  const {
    store,transport,calls
  }=await fixture(t,release(
    '1.9.13','older dashboard',
    runtime,keys.privateKey,1
  ));

  const local=await install(
    store,
    release(
      '1.9.13','newer dashboard',
      runtime,keys.privateKey,2
    )
  );

  const result=await transport.stageUpdate({
    store,local
  });

  assert.equal(result.action,'keep-local');
  assert.equal(result.reason,'downgrade');
  assert.equal(calls.length,2);
});

test('backend compatibility is retrieved independently from manifest',async t=>{
  const {
    transport,calls
  }=await fixture(t,release(),url=>{
    if(url.endsWith('/compatibility.json'))
      return response(
        url,
        JSON.stringify({
          format:1,
          apiProtocol:2
        })
      );
  });

  assert.deepEqual(
    await transport.readCompatibility(),
    {
      format:1,
      apiProtocol:2
    }
  );

  assert.equal(calls.length,1);

  assert.equal(
    calls[0].url,
    updateOrigin+'/desktop-bundles/compatibility.json'
  );

  assert.equal(
    calls[0].options.credentials,
    'omit'
  );
});

test('malformed backend compatibility responses are rejected',async t=>{
  for(const value of [
    null,
    [],
    {},
    {format:2,apiProtocol:1},
    {format:1,apiProtocol:0},
    {format:1,apiProtocol:65536},
    {format:1,apiProtocol:'1'},
    {format:1,apiProtocol:1.5},
    {format:1,apiProtocol:1,extra:true}
  ]){
    const {transport}=await fixture(
      t,release(),url=>response(
        url,
        JSON.stringify(value)
      )
    );

    await assert.rejects(
      transport.readCompatibility(),
      /Invalid backend compatibility response/
    );
  }
});

test('oversized compatibility response is refused',async t=>{
  const {transport}=await fixture(
    t,release(),url=>response(
      url,
      Buffer.alloc(4097)
    )
  );

  await assert.rejects(
    transport.readCompatibility(),
    /exceeds size limit/
  );
});

test('unavailable compatibility never becomes an assumed protocol',async t=>{
  const {transport}=await fixture(
    t,release(),url=>response(
      url,null,{status:404}
    )
  );

  await assert.rejects(
    transport.readCompatibility(),
    /HTTP status 404/
  );
});
