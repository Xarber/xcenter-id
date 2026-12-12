// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {sha256} from './web-bundle.mjs';
import {issuer} from './navigation.mjs';
import {createOfflineDashboardHandler} from './web-bundle-offline.mjs';

import {
  createDashboardResponder
} from './web-bundle-serving.mjs';

function fixture(){
  const assets=new Map([
    ['index.html',Buffer.from('<html>Verified</html>')],
    ['_expo/static/js/web/main.js',Buffer.from('console.log(1)')],
    ['assets/@expo/font.woff2',Buffer.from('font fixture')],
    ['assets/style.css',Buffer.from('body{}')],
    ['authnjs-icon.svg',Buffer.from('<svg/>')],
    ['manifest.webmanifest',Buffer.from('{}')],
    ['metadata.json',Buffer.from('{}')],
    ['revision.txt',Buffer.from('fixture')],
    ['service-worker.js',Buffer.from('self.skipWaiting()')]
  ]);

  const reads=[];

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
      reads.push(path);

      if(!assets.has(path))
        throw new Error('Missing asset');

      return Buffer.from(assets.get(path));
    }
  };

  return {
    assets,
    reads,
    candidate,
    responder:createDashboardResponder({
      candidate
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

function page(path,overrides={}){
  return request(path,{
    mode:'navigate',
    destination:'document',
    ...overrides
  });
}

test('ordinary dashboard navigation serves the signed entry point',async()=>{
  const {responder,reads}=fixture();

  for(const path of [
    '/',
    '/dashboard',
    '/files',
    '/profile/visibility',
    '/docs/sdk/example',
    '/changelog/1.9.13',
    '/apps/example/backups',
    '/admin/users/example'
  ]){
    const response=await responder.respond(
      page(path)
    );

    assert.equal(response.status,200,path);

    assert.equal(
      await response.text(),
      '<html>Verified</html>'
    );
  }

  assert.ok(
    reads.every(path=>path==='index.html')
  );
});

test('same-origin dashboard response retains restrictive framing and cache headers',async()=>{
  const {responder}=fixture();

  const response=await responder.respond(
    page('/dashboard')
  );

  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('x-frame-options'),'DENY');
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');

  assert.equal(
    response.headers.get('content-security-policy'),
    "frame-ancestors 'none'"
  );

  assert.equal(
    response.headers.get('content-type'),
    'text/html; charset=utf-8'
  );
});

test('Files navigation retains supported folder and app parameters',async()=>{
  const {responder}=fixture();

  for(const path of [
    '/files?folder=example',
    '/files?app=example',
    '/files?folder=example&app=test'
  ]){
    assert.equal(
      (await responder.respond(page(path))).status,
      200
    );
  }
});

test('unknown and authentication-sensitive query parameters stay hosted',async()=>{
  const {responder}=fixture();

  for(const path of [
    '/files?code=example',
    '/files?proof=example',
    '/files?folder=a&folder=b',
    '/files?folder=../../',
    '/files?native=1',
    '/dashboard?token=example',
    '/?code=example',
    '/?state=example'
  ]){
    assert.equal(
      await responder.respond(page(path)),
      null,
      path
    );
  }
});

test('authentication entry points and OAuth interactions stay hosted',async()=>{
  const {responder,reads}=fixture();

  for(const path of [
    '/signin',
    '/signup',
    '/reauth',
    '/native-session',
    '/passkey-cleanup',
    '/authorize',
    '/oauth/authorize',
    '/oidc/authorize',
    '/interaction/example',
    '/device',
    '/account-approval/example',
    '/app-approval/example',
    '/.well-known/openid-configuration',
    '/token'
  ]){
    assert.equal(
      await responder.respond(page(path)),
      null,
      path
    );
  }

  assert.deepEqual(reads,[]);
});

test('account APIs and user file downloads are never locally substituted',async()=>{
  const {responder,reads}=fixture();

  for(const path of [
    '/account/environment',
    '/account/files',
    '/account/files/example?media=1',
    '/account/files/uploads',
    '/account/inbox',
    '/account/protected-vault',
    '/account/admin/search',
    '/v1/account/overview',
    '/v1/files',
    '/v1/files/uploads',
    '/v1/peers/peerjs/session',
    '/peerjs/example',
    '/public/profiles/example',
    '/desktop-bundles/compatibility.json',
    '/desktop-bundles/current/manifest.json'
  ]){
    assert.equal(
      await responder.respond(request(path)),
      null,
      path
    );

    assert.equal(
      await responder.respond(page(path)),
      null,
      path
    );
  }

  assert.deepEqual(reads,[]);
});

test('non-read requests are never intercepted',async()=>{
  const {responder}=fixture();

  for(const method of [
    'POST','PUT','PATCH','DELETE','OPTIONS'
  ]){
    assert.equal(
      await responder.respond(
        page('/files',{method})
      ),
      null
    );

    assert.equal(
      await responder.respond(
        request('/assets/style.css',{method})
      ),
      null
    );
  }
});

test('generic fetch and iframe do not receive dashboard HTML',async()=>{
  const {responder}=fixture();

  assert.equal(
    await responder.respond(
      request('/dashboard')
    ),
    null
  );

  assert.equal(
    await responder.respond(
      page('/dashboard',{
        destination:'iframe'
      })
    ),
    null
  );

  assert.equal(
    await responder.respond(
      request('/index.html')
    ),
    null
  );
});

test('foreign origins and credential-bearing URLs are never intercepted',async()=>{
  const {responder}=fixture();

  for(const url of [
    'http://id.xcenter.it/dashboard',
    'https://id.xcenter.it.evil.test/dashboard',
    'https://example.test/dashboard',
    'https://name@id.xcenter.it/dashboard',
    'https://id.xcenter.it:444/dashboard',
    'file:///dashboard',
    'https://id.xcenter.it/dashboard#fragment'
  ]){
    assert.equal(
      await responder.respond(
        page('/dashboard',{url})
      ),
      null,
      url
    );
  }
});

test('signed static assets receive correct MIME types and verified bytes',async()=>{
  const {responder,assets}=fixture();

  for(const [path,type] of [
    ['_expo/static/js/web/main.js','text/javascript; charset=utf-8'],
    ['assets/@expo/font.woff2','font/woff2'],
    ['assets/style.css','text/css; charset=utf-8'],
    ['authnjs-icon.svg','image/svg+xml'],
    ['manifest.webmanifest','application/manifest+json']
  ]){
    const response=await responder.respond(
      request('/'+path)
    );

    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),type);

    assert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      assets.get(path)
    );
  }
});

test('canonical encoded Expo asset names are supported',async()=>{
  const {responder}=fixture();

  const response=await responder.respond(
    request('/assets/%40expo/font.woff2')
  );

  assert.equal(response.status,200);
  assert.equal(await response.text(),'font fixture');
});

test('unsafe and ambiguous asset paths remain outside local serving',async()=>{
  const {responder,reads}=fixture();

  for(const path of [
    '/assets/../index.html',
    '/assets/%2e%2e/index.html',
    '/assets/%2Fstyle.css',
    '/assets/%5Cstyle.css',
    '/assets/%73tyle.css',
    '/assets//style.css',
    '/assets/style.css?v=1',
    '/metadata.json',
    '/revision.txt'
  ]){
    assert.equal(
      await responder.respond(request(path)),
      null,
      path
    );
  }

  assert.deepEqual(reads,[]);
});

test('HEAD returns signed asset length without response body',async()=>{
  const {responder,assets}=fixture();

  const response=await responder.respond(
    request('/assets/style.css',{
      method:'HEAD'
    })
  );

  assert.equal(response.status,200);

  assert.equal(
    response.headers.get('content-length'),
    String(assets.get('assets/style.css').length)
  );

  assert.equal(
    (await response.arrayBuffer()).byteLength,
    0
  );
});

test('local dashboard service worker scripts are refused',async()=>{
  const {responder,reads}=fixture();

  for(const path of [
    '/service-worker.js',
    '/service-worker.js?version=2'
  ]){
    assert.equal(
      (await responder.respond(request(path))).status,
      404
    );
  }

  assert.equal(
    (await responder.respond(
      request('/_expo/static/js/web/main.js',{
        destination:'serviceworker'
      })
    )).status,
    404
  );

  assert.deepEqual(reads,[]);
});

test('missing assets referenced by local dashboard do not fall through',async()=>{
  const {responder}=fixture();

  for(const referrer of [
    issuer+'/dashboard',
    issuer+'/files?folder=example',
    issuer+'/_expo/static/js/web/main.js'
  ]){
    const response=await responder.respond(
      request('/assets/missing.js',{referrer})
    );

    assert.equal(response.status,404);
  }
});

test('unknown hosted authentication assets can use the network',async()=>{
  const {responder}=fixture();

  assert.equal(
    await responder.respond(
      request('/_expo/static/js/web/hosted.js',{
        referrer:issuer+'/signin'
      })
    ),
    null
  );

  assert.equal(
    await responder.respond(
      request('/assets/unknown.js')
    ),
    null
  );
});

test('corrupt local assets fail closed without network fallback',async()=>{
  const {responder,assets}=fixture();

  assets.set(
    'assets/style.css',
    Buffer.from('corrupt')
  );

  const response=await responder.respond(
    request('/assets/style.css')
  );

  assert.equal(response.status,503);

  assert.equal(
    await response.text(),
    'Verified dashboard integrity failure'
  );
});

test('unreadable local entry point fails closed',async()=>{
  const {responder,assets}=fixture();

  assets.delete('index.html');

  const response=await responder.respond(
    page('/dashboard')
  );

  assert.equal(response.status,503);
});

test('requests carrying explicit authorization are not locally substituted',async()=>{
  const {responder,reads}=fixture();

  const response=await responder.respond(
    request('/assets/style.css',{
      headers:new Headers({
        authorization:'Bearer fixture'
      })
    })
  );

  assert.equal(response,null);
  assert.deepEqual(reads,[]);
});

test('offline Electron serves signed dashboard pages and assets while blocking account APIs',async()=>{
  const {candidate,reads}=fixture();
  const handle=createOfflineDashboardHandler(candidate);
  const response=await handle(page('/offline-downloads'));
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-security-policy'),/connect-src 'none'/);
  assert.equal(await response.text(),'<html>Verified</html>');
  const electronNavigation=request('/offline-downloads',{headers:new Headers({'upgrade-insecure-requests':'1'})});
  assert.equal((await handle(electronNavigation)).status,200);
  assert.equal((await handle(request('/_expo/static/js/web/main.js'))).status,200);
  assert.equal((await handle(page('/files'))).status,200);
  assert.equal((await handle(page('/settings'))).status,200);

  for(const entry of [
    page('/files?code=private'),page('/offline-downloads?session=private'),
    page('/login'),request('/account/me'),
    request('/service-worker.js'),request('/_expo/static/js/web/missing.js'),
    request('/_expo/static/js/web/main.js',{headers:new Headers({authorization:'Bearer test'})}),
    request('/_expo/static/js/web/main.js',{url:'https://other.example.test/_expo/static/js/web/main.js'}),
  ])assert.equal((await handle(entry)).status,503);
  assert.deepEqual(reads,['index.html','index.html','_expo/static/js/web/main.js','index.html','index.html']);
});
