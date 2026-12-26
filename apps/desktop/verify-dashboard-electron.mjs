// SPDX-License-Identifier: AGPL-3.0-only

import {
  app,
  BrowserWindow,
  session
} from 'electron';

import assert from 'node:assert/strict';

import {
  mkdir,
  writeFile
} from 'node:fs/promises';

import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';

import {
  generateKeyPairSync
} from 'node:crypto';

import {issuer} from './navigation.mjs';
import {openOfflineDashboard,offlineDownloadsURL} from './web-bundle-offline.mjs';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  preparePackagedDashboard
} from './prepare-packaged-dashboard.mjs';

import {forwardElectronRequest} from './web-bundle-electron.mjs';
import {installChromiumDashboard} from './web-bundle-chromium.mjs';
import {prepareDashboardSession,shouldBlockDashboardWorker} from './web-bundle-session.mjs';

const root=process.env.XID_SMOKE_USER_DATA;

if(!root)
  throw new Error('Missing isolated smoke-test directory');

// No production application data is opened.
app.setPath('userData',root);

let window;
let installation;
let server;
let phase='waiting for Electron initialization';

function checkpoint(value){
  phase=value;
  console.log('Acceptance checkpoint:',value);
}

const watchdog=setTimeout(()=>{
  console.error(
    'Electron acceptance timed out during:',phase
  );

  console.error('Electron ready:',app.isReady());

  app.exit(1);
},60000);

function html(body){
  return new Response(body,{
    headers:{
      'content-type':'text/html; charset=utf-8',
      'cache-control':'no-store'
    }
  });
}

function javascript(body){
  return new Response(body,{
    headers:{
      'content-type':'text/javascript; charset=utf-8',
      'cache-control':'no-store'
    }
  });
}

function createWindow(accountSession){
  return new BrowserWindow({
    show:false,
    width:800,
    height:600,

    webPreferences:{
      session:accountSession,
      sandbox:true,
      contextIsolation:true,
      nodeIntegration:false
    }
  });
}

async function main(){
  checkpoint('waiting for app.whenReady');

  await app.whenReady();

  checkpoint('Electron ready');

  console.log('Electron:',process.versions.electron);
  console.log('Chromium:',process.versions.chrome);
  console.log('Node:',process.versions.node);

  const accountSession=session.fromPartition(
    'xid-bundle-acceptance'
  );

  assert.equal(accountSession.storagePath,null);

  accountSession.setPermissionCheckHandler(
    ()=>false
  );

  accountSession.setPermissionRequestHandler(
    (_contents,_permission,finish)=>finish(false)
  );

  // Seed simulated previous hosted dashboard state.
  // No request from this handler contacts production.
  accountSession.protocol.handle(
    'https',
    request=>{
      const url=new URL(request.url);

      if(url.origin!==issuer)
        return new Response(null,{status:404});

      if(url.pathname==='/service-worker.js')
        return javascript(`
          self.addEventListener('install',()=>{
            self.skipWaiting();
          });
          self.addEventListener('activate',event=>{
            event.waitUntil(self.clients.claim());
          });
        `);

      return html(
        '<html><body>Hosted fixture</body></html>'
      );
    }
  );

  window=createWindow(accountSession);

  checkpoint('loading initial hosted fixture');

  await window.loadURL(issuer+'/signin');

  checkpoint('seeding service worker and cache');

  const seeded=await window.webContents.executeJavaScript(`
    (async()=>{
      localStorage.setItem(
        'xid-acceptance-preference',
        'preserve'
      );

      const cache=await caches.open(
        'xid-acceptance-stale-cache'
      );

      await cache.put(
        '/assets/main.js',
        new Response('stale fixture')
      );

      await navigator.serviceWorker.register(
        '/service-worker.js'
      );

      await navigator.serviceWorker.ready;

      return {
        caches:await caches.keys(),
        workers:(
          await navigator.serviceWorker.getRegistrations()
        ).length
      };
    })()
  `);

  assert.ok(
    seeded.caches.includes(
      'xid-acceptance-stale-cache'
    )
  );

  assert.equal(seeded.workers,1);

  await accountSession.cookies.set({
    url:issuer,
    name:'xid-acceptance-cookie',
    value:'preserve',
    secure:true,
    httpOnly:true,
    path:'/'
  });

  window.destroy();
  window=null;

  accountSession.protocol.unhandle('https');

  console.log('Seeded previous service worker, cache and account storage.');

  const exportRoot=join(root,'fixture-export');
  const publication=join(root,'fixture-publication');

  await mkdir(exportRoot);
  await mkdir(publication);

  await mkdir(
    join(exportRoot,'assets')
  );

  await writeFile(
    join(exportRoot,'index.html'),
    `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Verified local fixture</title>
</head>
<body>
<div id="dashboard">Verified local dashboard</div>
<script src="/assets/main.js"></script>
</body>
</html>`
  );

  await writeFile(
    join(exportRoot,'assets','main.js'),
    'window.xidVerifiedAsset="verified";'
  );

  checkpoint('signing and publishing local fixture');

  const keys=generateKeyPairSync('ed25519');

  const release=await publishWebBundle({
    root:publication,
    exportRoot,
    version:'1.9.13',
    revision:'0'.repeat(40),
    compatibility:{
      desktopProtocol:1,
      apiProtocol:1
    },
    privateKey:keys.privateKey,
    publicKey:keys.publicKey
  });

  const candidate=await preparePackagedDashboard({
    releaseDirectory:release.directory,
    destination:join(root,'fixture-packaged'),
    digest:release.digest,
    expectedVersion:'1.9.13',
    publicKey:keys.publicKey
  });

  const forwarded=[];

  checkpoint('isolating caches and installing HTTPS handler');

  // Match main.mjs. Electron does not preserve navigation metadata in
  // protocol.handle, so use it only as a stand-in for the remote service.
  await prepareDashboardSession(accountSession);
  accountSession.webRequest.onBeforeRequest({urls:[issuer+'/*']},(details,finish)=>{
    finish({cancel:shouldBlockDashboardWorker(details.url)});
  });
  accountSession.protocol.handle('https',async request=>{
      const url=new URL(request.url);

      forwarded.push({
        path:url.pathname,
        method:request.method,
        mode:request.mode,
        destination:request.destination,
        fetchMode:request.headers.get('sec-fetch-mode'),
        fetchDestination:request.headers.get('sec-fetch-dest')
      });

      if(url.origin!==issuer)
        return new Response(null,{status:404});

      if(url.pathname==='/account/environment')
        return new Response('network fixture');

      if(url.pathname==='/account/files'&&
         request.method==='POST')
        return new Response(
          await request.text()
        );

      if(url.pathname==='/signin')
        return html(`
          <html>
          <body>Hosted sign-in fixture
          <script src="/assets/main.js"></script>
          </body>
          </html>
        `);

      if(url.pathname==='/assets/main.js')
        return javascript(
          'window.xidVerifiedAsset="hosted";'
        );

      return html(
        '<html><body>Network fallback fixture</body></html>'
      );
  });

  const dashboard=window=createWindow(accountSession);
  checkpoint('initializing a neutral Chromium target before installing interception');
  await dashboard.loadURL('about:blank');
  installation=await installChromiumDashboard({
    contents:dashboard.webContents,candidate,
    destroy:()=>{if(!dashboard.isDestroyed())dashboard.destroy();}
  });
  checkpoint('loading verified local dashboard');

  await window.loadURL(
    issuer+'/dashboard'
  );

  checkpoint('checking Chromium renderer and API behavior');

  const observed=await window.webContents.executeJavaScript(`
    (async()=>{
      let workerBlocked=false;

      try{
        await navigator.serviceWorker.register(
          '/service-worker.js'
        );
      }catch{
        workerBlocked=true;
      }

      return {
        origin:location.origin,
        secureContext:isSecureContext,
        title:document.title,
        asset:window.xidVerifiedAsset??null,
        nodeAvailable:typeof require!=='undefined',
        preference:localStorage.getItem(
          'xid-acceptance-preference'
        ),
        caches:await caches.keys(),
        workers:(
          await navigator.serviceWorker.getRegistrations()
        ).length,
        workerBlocked,
        api:await (
          await fetch('/account/environment')
        ).text(),
        mutation:await (
          await fetch('/account/files',{
            method:'POST',
            body:'fixture mutation'
          })
        ).text(),
        genericFetch:await (
          await fetch('/dashboard')
        ).text()
      };
    })()
  `);

  console.log(
    'Observed Chromium state:',
    JSON.stringify(observed,null,2)
  );

  console.log(
    'Forwarded fixture requests:',
    JSON.stringify(forwarded,null,2)
  );

  assert.equal(observed.origin,issuer);
  assert.equal(observed.secureContext,true);
  assert.equal(observed.title,'Verified local fixture');
  assert.equal(observed.asset,'verified');
  assert.equal(observed.nodeAvailable,false);

  assert.equal(
    observed.preference,
    'preserve'
  );

  assert.equal(
    observed.caches.includes(
      'xid-acceptance-stale-cache'
    ),
    false
  );

  assert.equal(observed.workers,0);
  assert.equal(observed.workerBlocked,true);
  assert.equal(observed.api,'network fixture');
  assert.equal(observed.mutation,'fixture mutation');

  assert.match(
    observed.genericFetch,
    /Network fallback fixture/
  );

  const cookies=await accountSession.cookies.get({
    url:issuer,
    name:'xid-acceptance-cookie'
  });

  assert.equal(cookies.length,1);
  assert.equal(cookies[0].value,'preserve');
  assert.equal(cookies[0].httpOnly,true);

  console.log('Verified HTTPS origin, renderer isolation and preserved account storage.');
  console.log('Verified local asset serving and API passthrough.');

  // Hosted sign-in must not accidentally use local JS.
  checkpoint('checking hosted authentication asset isolation');

  await window.loadURL(issuer+'/signin');

  const hostedAsset=await window.webContents
    .executeJavaScript(
      'window.xidVerifiedAsset??null'
    );

  assert.equal(hostedAsset,'hosted');

  console.log('Hosted authentication asset isolation passed.');

  installation.dispose();
  assert.equal(dashboard.isDestroyed(),true);
  window=null;
  installation=null;
  accountSession.protocol.unhandle('https');
  accountSession.webRequest.onBeforeRequest(null);

  checkpoint('checking isolated offline startup, account preservation and API denial');
  const stop=await openOfflineDashboard({
    packagedRoot:join(root,'fixture-packaged'),expectedVersion:'1.9.13',
    root:join(root,'fixture-cache'),accountSession,isOnline:()=>false,
    trust:{enabled:true,updatesEnabled:true,publicKey:keys.publicKey.export({type:'spki',format:'pem'})}
  });
  assert.equal(typeof stop,'function');
  window=createWindow(accountSession);
  await window.loadURL(offlineDownloadsURL);
  assert.equal(await window.webContents.executeJavaScript('window.xidVerifiedAsset'),'verified');
  assert.equal(await window.webContents.executeJavaScript(
    "fetch('/account/me').then(()=>'unexpected',()=>'blocked')"
  ),'blocked');
  assert.equal((await accountSession.cookies.get({name:'xid-acceptance-cookie'})).length,1);
  window.destroy();
  window=null;
  stop();
  assert.equal(accountSession.protocol.isProtocolHandled('https'),false);

  // Separate real network forwarding test using only
  // an isolated loopback HTTP server. This verifies
  // the Electron session.fetch bypass API without
  // disabling TLS verification or contacting production.
  checkpoint('starting loopback network forwarding test');

  let networkRequests=0;

  server=createServer(async(req,res)=>{
    networkRequests++;

    const chunks=[];

    for await(const chunk of req)
      chunks.push(chunk);

    res.writeHead(200,{
      'content-type':'text/plain',
      'cache-control':'no-store'
    });

    res.end(
      req.method+':'+
      Buffer.concat(chunks).toString('utf8')
    );
  });

  server.listen(0,'127.0.0.1');

  await once(server,'listening');

  const loopback=
    'http://127.0.0.1:'+
    server.address().port;

  let intercepted=0;

  accountSession.protocol.handle(
    'http',
    request=>{
      intercepted++;

      if(!request.url.startsWith(
        loopback+'/'
      ))
        return new Response(null,{status:403});

      return forwardElectronRequest(
        accountSession,
        request
      );
    }
  );

  try{
    const reply=await accountSession.fetch(
      loopback+'/fixture',
      {
        method:'POST',
        body:'loopback forwarding'
      }
    );

    assert.equal(reply.status,200);

    assert.equal(
      await reply.text(),
      'POST:loopback forwarding'
    );

    assert.equal(intercepted,1);
    assert.equal(networkRequests,1);
  }finally{
    accountSession.protocol.unhandle('http');
  }

  console.log('Real Chromium network passthrough preserved POST body.');
  console.log('No recursive protocol interception occurred.');
  console.log('=== REAL ELECTRON ACCEPTANCE PASSED ===');
}

app.on('window-all-closed',()=>{});

async function runAcceptance(){
try{
  await main();

  clearTimeout(watchdog);

  if(server){
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }

  app.exit(0);
}catch(error){
  console.error('Acceptance failed during:',phase);
  console.error(error.stack??error);

  clearTimeout(watchdog);

  if(window&&!window.isDestroyed())
    window.destroy();

  installation?.dispose();

  if(server){
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }

  app.exit(1);
}

}

// The entry module must finish evaluating before
// Electron emits ready. Do not top-level await this.
console.log('Electron acceptance entry initialized.');

void runAcceptance();
