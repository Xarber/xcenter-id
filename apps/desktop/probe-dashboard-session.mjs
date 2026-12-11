// SPDX-License-Identifier: AGPL-3.0-only

import {app,BrowserWindow,session} from 'electron';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPairSync} from 'node:crypto';

import {issuer} from './navigation.mjs';
import {publishWebBundle} from './publish-web-bundle.mjs';
import {preparePackagedDashboard} from './prepare-packaged-dashboard.mjs';
import {createDashboardResponder} from './web-bundle-serving.mjs';
import {installLoopbackDashboardForTest} from './web-bundle-chromium.mjs';

import {
  prepareLoopbackSessionForTest,
  shouldBlockLoopbackWorkerForTest
} from './web-bundle-session.mjs';

const root=process.env.XID_SMOKE_USER_DATA;

if(!root)
  throw new Error('Missing isolated smoke-test directory');

app.setPath('userData',root);

let window;
let server;
let phase='initialization';

function checkpoint(value){
  phase=value;
  console.log('Checkpoint:',value);
}

const watchdog=setTimeout(()=>{
  console.error('Timed out during:',phase);
  app.exit(1);
},60000);

async function main(){
  await app.whenReady();

  console.log('Electron:',process.versions.electron);
  console.log('Chromium:',process.versions.chrome);
  console.log('Node:',process.versions.node);

  const isolated=session.fromPartition(
    'persist:xid-session-preparation-fixture'
  );

  assert.ok(isolated.storagePath);

  console.log(
    'Using temporary persistent Electron partition.'
  );

  isolated.setPermissionCheckHandler(()=>false);

  isolated.setPermissionRequestHandler(
    (_contents,_permission,finish)=>finish(false)
  );

  const requests=[];

  let blockLegacyWorker=false;
  let blockedWorkerAttempts=0;
  const externalBlocked=[];
  const rendererExceptions=[];

  const ownershipEvents=[];

  let eventSequence=0;

  function trace(event,fields){
    if(ownershipEvents.length>=2000)
      throw new Error('Ownership trace limit exceeded');

    ownershipEvents.push({
      sequence:++eventSequence,
      event,
      ...fields
    });
  }

  checkpoint('starting real loopback fixture server');

  server=createServer(async(req,res)=>{
    const path=new URL(
      req.url,'http://127.0.0.1'
    ).pathname;

    requests.push({
      path,
      method:req.method,
      cookiePresent:
        req.headers.cookie?.includes(
          'xid-probe=preserve'
        )??false
    });

    res.setHeader('Cache-Control','no-store');

    if(path==='/signin'){
      res.setHeader(
        'Set-Cookie',
        'xid-probe=preserve; HttpOnly; SameSite=Strict; Path=/'
      );

      res.setHeader(
        'Content-Type',
        'text/html; charset=utf-8'
      );

      return res.end(`
        <!doctype html>
        <html>
        <head><title>Hosted sign-in</title></head>
        <body>
          Hosted sign-in fixture
          <script src="/assets/main.js"></script>
        </body>
        </html>
      `);
    }

    if(path==='/dashboard'){
      res.setHeader(
        'Content-Type',
        'text/html; charset=utf-8'
      );

      return res.end(`
        <!doctype html>
        <html>
        <head><title>Hosted dashboard</title></head>
        <body>Hosted dashboard fixture</body>
        </html>
      `);
    }

    if(path==='/assets/main.js'){
      res.setHeader(
        'Content-Type',
        'text/javascript; charset=utf-8'
      );

      return res.end(
        'window.xidVerifiedAsset="hosted";'
      );
    }

    if(path==='/account/environment'){
      res.writeHead(401,{
        'Content-Type':'application/json; charset=utf-8'
      });

      return res.end(JSON.stringify({
        error:'unauthenticated',
        authenticated:false
      }));
    }

    if(path==='/account/files'&&req.method==='POST'){
      const chunks=[];

      for await(const chunk of req)
        chunks.push(chunk);

      return res.end(
        Buffer.concat(chunks).toString('utf8')
      );
    }

    if(path==='/service-worker.js'){
      res.setHeader(
        'Content-Type',
        'text/javascript; charset=utf-8'
      );

      return res.end(`
        self.addEventListener(
          'install',
          event=>event.waitUntil(self.skipWaiting())
        );

        self.addEventListener(
          'activate',
          event=>event.waitUntil(self.clients.claim())
        );
      `);
    }

    if(path==='/redirect'){
      res.writeHead(302,{Location:'/signin'});
      return res.end();
    }

    if(path==='/redirect-dashboard'){
      res.writeHead(302,{Location:'/dashboard'});
      return res.end();
    }

    if(path.startsWith('/account/')||
       path.startsWith('/v1/')){
      res.writeHead(401,{
        'Content-Type':'application/json; charset=utf-8'
      });

      return res.end(JSON.stringify({
        error:'unauthenticated',
        authenticated:false
      }));
    }

    res.writeHead(404);
    res.end();
  });

  server.listen(0,'127.0.0.1');

  await once(server,'listening');

  const origin=
    'http://127.0.0.1:'+
    server.address().port;

  console.log('Fixture origin:',origin);

  // The actual dashboard may contain absolute URLs.
  // Never allow this acceptance program to contact
  // production or another external network service.
  isolated.webRequest.onBeforeRequest(
    {urls:['<all_urls>']},
    (details,callback)=>{
      try{
        const target=new URL(details.url);

        if(blockLegacyWorker&&
           shouldBlockLoopbackWorkerForTest(
             details.url,
             origin
           )){
          blockedWorkerAttempts++;

          callback({cancel:true});

          return;
        }

        const networkProtocol=[
          'http:',
          'https:',
          'ws:',
          'wss:',
          'ftp:'
        ].includes(target.protocol);

        if(networkProtocol&&
           target.origin!==origin){
          externalBlocked.push(target.origin);

          callback({cancel:true});
          return;
        }

        callback({});
      }catch{
        callback({cancel:true});
      }
    }
  );

  checkpoint('preparing signed actual Expo export');

  const configuredExport=process.env.XID_EXPO_DIST;

  if(!configuredExport)
    throw new Error('Missing actual Expo export path');

  const exportRoot=resolve(configuredExport);

  const publication=join(root,'publication');

  await mkdir(publication);

  const packageConfig=JSON.parse(
    await readFile(
      new URL('./package.json',import.meta.url),
      'utf8'
    )
  );

  const version=packageConfig.version;

  // Test-only ephemeral signing key.
  const keys=generateKeyPairSync('ed25519');

  const release=await publishWebBundle({
    root:publication,
    exportRoot,
    version,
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
    destination:join(root,'packaged'),
    digest:release.digest,
    expectedVersion:version,
    publicKey:keys.publicKey
  });

  console.log('Actual export version:',version);
  console.log('Actual signed release:',candidate.digest);
  console.log(
    'Actual signed assets:',
    candidate.manifest.files.length
  );

  console.log(
    'Actual signed bytes:',
    candidate.manifest.files.reduce(
      (total,file)=>total+file.size,
      0
    )
  );

  const responder=createDashboardResponder({
    candidate
  });

  function createFixtureWindow(){
  window=new BrowserWindow({
    show:false,
    width:800,
    height:600,
    webPreferences:{
      session:isolated,
      sandbox:true,
      contextIsolation:true,
      nodeIntegration:false
    }
  });

  window.webContents.setWindowOpenHandler(
    ()=>({action:'deny'})
  );

  // No custom HTTP or HTTPS protocol handlers.
  // All non-fulfilled fixture requests use Chromium's
  // ordinary network stack.

  window.webContents.setUserAgent(
    window.webContents.getUserAgent()+
      ' XCenterIDDesktop/1.9.12'
  );

  }

  createFixtureWindow();

  checkpoint('establishing normal network baseline');

  await window.loadURL(origin+'/signin');

  const baseline=await window.webContents.executeJavaScript(`
    ({
      title:document.title,
      asset:window.xidVerifiedAsset,
      origin:location.origin
    })
  `);

  assert.equal(baseline.title,'Hosted sign-in');
  assert.equal(baseline.asset,'hosted');
  assert.equal(baseline.origin,origin);

  await window.webContents.executeJavaScript(`
    localStorage.setItem('xid-probe','preserve')
  `);

  const cookies=await isolated.cookies.get({
    url:origin,
    name:'xid-probe'
  });

  assert.equal(cookies.length,1);
  assert.equal(cookies[0].httpOnly,true);

  requests.length=0;

  checkpoint('seeding legacy worker and persistent cache');

  const seeded=await window.webContents.executeJavaScript(`
    (async()=>{
      await navigator.serviceWorker.register(
        '/service-worker.js'
      );

      await navigator.serviceWorker.ready;

      const cache=await caches.open(
        'xid-legacy-cache-fixture'
      );

      await cache.put(
        '/legacy-cache-fixture',
        new Response('legacy cached data')
      );

      localStorage.setItem(
        'xid-session-preparation',
        'preserve'
      );

      return {
        workers:(
          await navigator.serviceWorker.getRegistrations()
        ).length,

        cacheNames:await caches.keys(),

        preference:localStorage.getItem(
          'xid-session-preparation'
        )
      };
    })()
  `);

  console.log(
    'Before preparation:',
    JSON.stringify(seeded,null,2)
  );

  assert.equal(seeded.workers,1);

  assert.ok(
    seeded.cacheNames.includes(
      'xid-legacy-cache-fixture'
    )
  );

  assert.equal(seeded.preference,'preserve');

  const oldCookies=await isolated.cookies.get({
    url:origin,
    name:'xid-probe'
  });

  assert.equal(oldCookies.length,1);
  assert.equal(oldCookies[0].httpOnly,true);

  checkpoint('destroying legacy renderer');

  window.destroy();
  window=null;

  // Enable the composed request guard before
  // creating a replacement browser window.
  blockLegacyWorker=true;

  checkpoint('clearing only legacy worker and cache storage');

  await prepareLoopbackSessionForTest(
    isolated,
    origin
  );

  const preservedCookies=await isolated.cookies.get({
    url:origin,
    name:'xid-probe'
  });

  assert.equal(preservedCookies.length,1);
  assert.equal(
    preservedCookies[0].value,
    oldCookies[0].value
  );
  assert.equal(preservedCookies[0].httpOnly,true);

  checkpoint('recreating isolated account window');

  createFixtureWindow();

  // This route does not issue a replacement cookie.
  await window.loadURL(origin+'/dashboard');

  const cleaned=await window.webContents.executeJavaScript(`
    (async()=>({
      workers:(
        await navigator.serviceWorker.getRegistrations()
      ).length,

      controllerPresent:
        !!navigator.serviceWorker.controller,

      cacheNames:await caches.keys(),

      preference:localStorage.getItem(
        'xid-session-preparation'
      ),

      originalPreference:localStorage.getItem(
        'xid-probe'
      )
    }))()
  `);

  console.log(
    'After preparation:',
    JSON.stringify(cleaned,null,2)
  );

  assert.equal(cleaned.workers,0);
  assert.equal(cleaned.controllerPresent,false);
  assert.deepEqual(cleaned.cacheNames,[]);
  assert.equal(cleaned.preference,'preserve');
  assert.equal(cleaned.originalPreference,'preserve');

  checkpoint('verifying legacy worker network refusal');

  const requestsBefore=requests.filter(
    entry=>entry.path==='/service-worker.js'
  ).length;

  const workerAttempt=await window.webContents.executeJavaScript(`
    (async()=>{
      try{
        await navigator.serviceWorker.register(
          '/service-worker.js'
        );

        return 'unexpected-registration';
      }catch{
        return 'blocked';
      }
    })()
  `);

  assert.equal(workerAttempt,'blocked');

  assert.ok(
    blockedWorkerAttempts>0,
    'Session worker guard was not exercised'
  );

  assert.equal(
    requests.filter(
      entry=>entry.path==='/service-worker.js'
    ).length,
    requestsBefore,
    'Worker request reached the network'
  );

  console.log(
    'Legacy service worker registration blocked.'
  );

  console.log(
    'Existing cookies and localStorage preserved.'
  );

  requests.length=0;

  checkpoint('installing reusable Chromium adapter');

  const adapter=await installLoopbackDashboardForTest({
    contents:window.webContents,
    candidate,
    origin,

    destroy(){
      if(window&&!window.isDestroyed())
        window.destroy();
    }
  });

  const debug=window.webContents.debugger;

  const {
    served,
    blockedRequests,
    errors
  }=adapter.diagnostics;

  const lifecycle={
    snapshot:()=>adapter.snapshot().lifecycle
  };

  const ownership={
    snapshot:()=>adapter.snapshot().ownership
  };

  const correlation={
    snapshot:()=>adapter.snapshot().correlation
  };

  checkpoint('enabling renderer exception diagnostics');

  debug.on(
    'message',
    (_event,method,params)=>{
      if(method!=='Runtime.exceptionThrown')
        return;

      rendererExceptions.push({
        text:params.exceptionDetails?.text??'Exception',
        line:params.exceptionDetails?.lineNumber??null,
        column:params.exceptionDetails?.columnNumber??null
      });
    }
  );

  await debug.sendCommand('Runtime.enable');

  checkpoint('loading real signed Expo documentation page');

  await window.loadURL(origin+'/docs');

  let observed=null;

  const deadline=Date.now()+15000;

  // Verify React/Expo actually mounts and renders
  // content instead of merely loading index.html.
  do{
    observed=await window.webContents.executeJavaScript(`
      (()=>{
        const root=document.getElementById('root');

        return {
          origin:location.origin,
          pathname:location.pathname,
          title:document.title,
          readyState:document.readyState,
          secureContext:isSecureContext,
          nodeAvailable:typeof require!=='undefined',

          rootPresent:!!root,
          rootChildren:root?.children.length??0,
          rootTextLength:(
            root?.innerText??''
          ).trim().length,

          bodyTextLength:(
            document.body?.innerText??''
          ).trim().length,

          interactiveElements:
            document.querySelectorAll(
              'a,button,[role="button"]'
            ).length,

          scripts:[
            ...document.querySelectorAll('script[src]')
          ].map(script=>new URL(script.src).pathname),

          fixtureScript:
            window.xidVerifiedAsset??null
        };
      })()
    `);

    if(observed.rootChildren>0&&
       observed.rootTextLength>=30&&
       observed.interactiveElements>0)
      break;

    await new Promise(
      resolve=>setTimeout(resolve,150)
    );
  }while(Date.now()<deadline);

  console.log(
    'Actual Expo renderer:',
    JSON.stringify(observed,null,2)
  );

  console.log(
    'Verified local responses:',
    JSON.stringify(served,null,2)
  );

  console.log(
    'Blocked bundle requests:',
    JSON.stringify(blockedRequests,null,2)
  );

  console.log(
    'Loopback server requests:',
    JSON.stringify(requests,null,2)
  );

  console.log(
    'Prevented external network origins:',
    JSON.stringify([...new Set(externalBlocked)])
  );

  console.log(
    'Renderer exceptions:',
    JSON.stringify(rendererExceptions,null,2)
  );

  console.log(
    'Lifecycle state:',
    JSON.stringify(lifecycle.snapshot())
  );

  console.log(
    'Ownership state:',
    JSON.stringify(ownership.snapshot())
  );

  const localDocument=served.find(
    entry=>
      entry.path==='/docs'&&
      entry.resourceType==='Document'&&
      entry.status===200
  );

  assert.ok(
    localDocument,
    'Actual Expo document was not fulfilled locally'
  );

  const localScripts=served.filter(
    entry=>
      entry.resourceType==='Script'&&
      entry.status===200&&
      entry.path.startsWith('/_expo/')
  );

  assert.ok(
    localScripts.length>0,
    'No real Expo JavaScript was served locally'
  );

  assert.equal(observed.origin,origin);
  assert.equal(observed.pathname,'/docs');
  assert.equal(observed.secureContext,true);
  assert.equal(observed.nodeAvailable,false);

  assert.equal(
    observed.fixtureScript,
    null,
    'Hosted fixture JavaScript leaked into local dashboard'
  );

  assert.equal(observed.rootPresent,true);

  assert.ok(
    observed.rootChildren>0,
    'Expo application failed to mount'
  );

  assert.ok(
    observed.rootTextLength>=30,
    'Expo application did not render meaningful content'
  );

  assert.ok(
    observed.interactiveElements>0,
    'Expo application did not render interactive content'
  );

  assert.deepEqual(errors,[]);
  assert.deepEqual(rendererExceptions,[]);
  assert.deepEqual(blockedRequests,[]);

  assert.equal(
    requests.filter(
      entry=>
        entry.path.startsWith('/_expo/')||
        entry.path.startsWith('/assets/')
    ).length,
    0,
    'Local dashboard attempted hosted asset fallback'
  );

  assert.equal(
    ownership.snapshot().mode,
    'local'
  );

  checkpoint('checking service worker state');

  const workers=await window.webContents.executeJavaScript(`
    (async()=>{
      if(!('serviceWorker' in navigator))
        return 0;

      return (
        await navigator.serviceWorker.getRegistrations()
      ).length;
    })()
  `);

  assert.equal(workers,0);

  console.log('Registered fixture service workers:',workers);

  assert.equal(
    requests.filter(
      entry=>entry.path==='/service-worker.js'
    ).length,
    0,
    'Desktop attempted service worker registration'
  );

  console.log(
    'Desktop service worker registration guard passed.'
  );

  console.log(
    'Verified real Expo scripts:',
    localScripts.length
  );

  console.log(
    'Total local responses:',
    served.length
  );

  checkpoint('checking clean interception shutdown');

  const shutdownDeadline=Date.now()+5000;

  while(
    lifecycle.snapshot().pending>0&&
    Date.now()<shutdownDeadline
  ){
    await new Promise(resolve=>setTimeout(resolve,25));
  }

  assert.equal(lifecycle.snapshot().state,'active');
  assert.equal(lifecycle.snapshot().pending,0);

  // Destroy the local document rather than exposing
  // it to hosted resources after disabling interception.
  adapter.dispose();

  assert.equal(window.isDestroyed(),true);

  window=null;

  assert.equal(lifecycle.snapshot().state,'closed');
  assert.equal(correlation.snapshot().closed,true);
  assert.equal(ownership.snapshot().closed,true);

  console.log('=== PERSISTENT SESSION PREPARATION ACCEPTANCE PASSED ===');
  console.log('Only the temporary persistent account partition was opened.');
  console.log('External browser network requests were blocked.');
  console.log('Only ephemeral signing keys were used.');

}

app.on('window-all-closed',()=>{});

async function run(){
  try{
    await main();

    if(server){
      server.closeAllConnections();
      await new Promise(resolve=>server.close(resolve));
    }

    clearTimeout(watchdog);
    app.exit(0);
  }catch(error){
    console.error('Probe failed during:',phase);
    console.error(error.stack??error);

    clearTimeout(watchdog);

    if(window&&!window.isDestroyed())
      window.destroy();

    server?.closeAllConnections();
    server?.close();

    app.exit(1);
  }
}

// Avoid blocking Electron's ESM initialization.
void run();
