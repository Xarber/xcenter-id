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
import {generateKeyPairSync} from 'node:crypto';

import {issuer} from './navigation.mjs';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  preparePackagedDashboard
} from './prepare-packaged-dashboard.mjs';

import {
  createDashboardResponder
} from './web-bundle-serving.mjs';

const root=process.env.XID_SMOKE_USER_DATA;

if(!root)
  throw new Error('Missing isolated smoke-test directory');

app.setPath('userData',root);

let window;
let phase='initialization';

function checkpoint(value){
  phase=value;
  console.log('Checkpoint:',value);
}

const watchdog=setTimeout(()=>{
  console.error('Timed out during:',phase);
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

async function main(){
  await app.whenReady();

  console.log('Electron:',process.versions.electron);
  console.log('Chromium:',process.versions.chrome);
  console.log('Node:',process.versions.node);

  const isolated=session.fromPartition(
    'xid-interception-probe'
  );

  assert.equal(isolated.storagePath,null);

  isolated.setPermissionCheckHandler(
    ()=>false
  );

  isolated.setPermissionRequestHandler(
    (_contents,_permission,finish)=>finish(false)
  );

  const network=[];
  const observedWebRequests=[];
  const observedProtocolRequests=[];
  const observedCDPRequests=[];
  const served=[];
  const errors=[];

  const filter={
    urls:[issuer+'/*']
  };

  checkpoint('installing isolated request observers');

  isolated.webRequest.onBeforeRequest(
    filter,
    (details,callback)=>{
      observedWebRequests.push({
        phase:'beforeRequest',
        id:details.id,
        path:new URL(details.url).pathname,
        method:details.method,
        resourceType:details.resourceType,
        webContentsId:details.webContentsId,
        initiatorOrigin:details.initiatorOrigin
      });

      callback({});
    }
  );

  isolated.webRequest.onBeforeSendHeaders(
    filter,
    (details,callback)=>{
      observedWebRequests.push({
        phase:'beforeSendHeaders',
        id:details.id,
        path:new URL(details.url).pathname,
        method:details.method,
        resourceType:details.resourceType
      });

      // Observe only. Do not modify request headers.
      callback({});
    }
  );

  // Disposable fixture network. Never contact production.
  isolated.protocol.handle(
    'https',
    async request=>{
      const url=new URL(request.url);

      observedProtocolRequests.push({
        path:url.pathname,
        method:request.method,
        mode:request.mode,
        destination:request.destination,
        initiatorOrigin:request.initiatorOrigin,
        fetchMode:request.headers.get('sec-fetch-mode'),
        fetchDestination:request.headers.get('sec-fetch-dest'),
        referrer:request.headers.get('referer')
      });

      if(url.origin!==issuer)
        return new Response(null,{status:403});

      network.push({
        path:url.pathname,
        method:request.method
      });

      if(url.pathname==='/dashboard')
        return html(
          '<html><body>Hosted dashboard fixture</body></html>'
        );

      if(url.pathname==='/signin')
        return html(`
          <!doctype html>
          <html>
          <head><title>Hosted sign-in</title></head>
          <body>
          Hosted sign-in fixture
          <script src="/assets/main.js"></script>
          </body>
          </html>
        `);

      if(url.pathname==='/assets/main.js')
        return javascript(
          'window.xidVerifiedAsset="hosted";'
        );

      if(url.pathname==='/account/environment')
        return new Response('network fixture');

      if(url.pathname==='/account/files'&&
         request.method==='POST')
        return new Response(
          await request.text()
        );

      if(url.pathname==='/service-worker.js')
        return new Response(null,{status:404});

      return new Response(null,{status:404});
    }
  );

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

  // First establish the metadata available without
  // DevTools interception.
  checkpoint('probing original Electron request metadata');

  await window.loadURL(issuer+'/dashboard');

  const baseline=await window.webContents.executeJavaScript(`
    fetch('/dashboard').then(response=>response.text())
  `);

  assert.match(
    baseline,
    /Hosted dashboard fixture/
  );

  console.log(
    'Baseline webRequest observations:',
    JSON.stringify(observedWebRequests,null,2)
  );

  console.log(
    'Baseline protocol observations:',
    JSON.stringify(observedProtocolRequests,null,2)
  );

  observedWebRequests.length=0;
  observedProtocolRequests.length=0;
  network.length=0;

  checkpoint('preparing canonical signed fixture');

  const exportRoot=join(root,'fixture-export');
  const publication=join(root,'fixture-publication');

  await mkdir(exportRoot);
  await mkdir(publication);
  await mkdir(join(exportRoot,'assets'));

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
    destination:join(root,'packaged'),
    digest:release.digest,
    expectedVersion:'1.9.13',
    publicKey:keys.publicKey
  });

  const responder=createDashboardResponder({
    candidate
  });

  checkpoint('attaching internal Chromium debugger');

  const debuggerAPI=window.webContents.debugger;

  debuggerAPI.attach('1.3');

  await debuggerAPI.sendCommand('Page.enable');

  const {frameTree}=await debuggerAPI.sendCommand(
    'Page.getFrameTree'
  );

  const mainFrameId=frameTree.frame.id;

  assert.ok(mainFrameId);

  let localDocument=false;

  async function continueRequest(requestId){
    await debuggerAPI.sendCommand(
      'Fetch.continueRequest',
      {requestId}
    );
  }

  async function fulfillRequest(requestId,response){
    const body=Buffer.from(
      await response.arrayBuffer()
    );

    await debuggerAPI.sendCommand(
      'Fetch.fulfillRequest',
      {
        requestId,
        responseCode:response.status,

        responseHeaders:[
          ...response.headers.entries()
        ].map(([name,value])=>({
          name,value
        })),

        body:body.toString('base64')
      }
    );
  }

  async function handlePaused(event){
    const {
      requestId,
      request,
      resourceType,
      frameId
    }=event;

    const url=new URL(request.url);

    observedCDPRequests.push({
      path:url.pathname,
      method:request.method,
      resourceType,
      mainFrame:frameId===mainFrameId
    });

    if(url.origin!==issuer){
      await continueRequest(requestId);
      return;
    }

    // Only the known main frame is eligible for
    // this isolated experiment.
    if(frameId!==mainFrameId){
      await continueRequest(requestId);
      return;
    }

    const headers=new Headers(request.headers);

    if(resourceType==='Document'){
      localDocument=false;

      const normalized={
        url:request.url,
        method:request.method,
        mode:'navigate',
        destination:'document',
        referrer:headers.get('referer')??'',
        headers
      };

      const decision=responder.classify(normalized);

      if(decision.kind!=='local'||
         decision.asset!=='index.html'){
        await continueRequest(requestId);
        return;
      }

      const response=await responder.respond(
        normalized
      );

      localDocument=response.status===200;

      served.push({
        path:url.pathname,
        resourceType,
        status:response.status
      });

      await fulfillRequest(requestId,response);
      return;
    }

    // Generic fetches and all account/API traffic
    // retain normal Chromium request behavior.
    if(!localDocument||
       ![
         'Script',
         'Stylesheet',
         'Image',
         'Font',
         'Media',
         'Manifest'
       ].includes(resourceType)){
      await continueRequest(requestId);
      return;
    }

    const normalized={
      url:request.url,
      method:request.method,
      mode:'cors',
      destination:'empty',
      referrer:headers.get('referer')??'',
      headers
    };

    const decision=responder.classify(normalized);

    if(decision.kind!=='local'||
       decision.asset==='index.html'){
      await continueRequest(requestId);
      return;
    }

    const response=await responder.respond(
      normalized
    );

    served.push({
      path:url.pathname,
      resourceType,
      status:response.status
    });

    await fulfillRequest(requestId,response);
  }

  debuggerAPI.on(
    'message',
    (_event,method,params)=>{
      if(method!=='Fetch.requestPaused')return;

      void handlePaused(params).catch(async error=>{
        errors.push(error.message);

        console.error(
          'Chromium interception error:',
          error.message
        );

        try{
          await debuggerAPI.sendCommand(
            'Fetch.failRequest',
            {
              requestId:params.requestId,
              errorReason:'Failed'
            }
          );
        }catch{}
      });
    }
  );

  await debuggerAPI.sendCommand(
    'Network.enable'
  );

  await debuggerAPI.sendCommand(
    'Network.setCacheDisabled',
    {cacheDisabled:true}
  );

  // This is a disposable experimental browser target,
  // not a production service-worker policy.
  await debuggerAPI.sendCommand(
    'Network.setBypassServiceWorker',
    {bypass:true}
  );

  await debuggerAPI.sendCommand(
    'Fetch.enable',
    {
      patterns:[
        {
          urlPattern:issuer+'/*',
          requestStage:'Request'
        }
      ]
    }
  );

  checkpoint('testing Chromium main-frame interception');

  await window.loadURL(issuer+'/dashboard');

  const observed=await window.webContents.executeJavaScript(`
    (async()=>{
      localStorage.setItem(
        'xid-interception-fixture',
        'preserve'
      );

      return {
        origin:location.origin,
        secureContext:isSecureContext,
        title:document.title,
        asset:window.xidVerifiedAsset??null,
        nodeAvailable:typeof require!=='undefined',

        genericFetch:await (
          await fetch('/dashboard')
        ).text(),

        api:await (
          await fetch('/account/environment')
        ).text(),

        mutation:await (
          await fetch('/account/files',{
            method:'POST',
            body:'fixture mutation'
          })
        ).text()
      };
    })()
  `);

  console.log(
    'Observed renderer:',
    JSON.stringify(observed,null,2)
  );

  console.log(
    'Observed Chromium requests:',
    JSON.stringify(observedCDPRequests,null,2)
  );

  console.log(
    'Observed webRequest events:',
    JSON.stringify(observedWebRequests,null,2)
  );

  console.log(
    'Observed protocol requests:',
    JSON.stringify(observedProtocolRequests,null,2)
  );

  console.log(
    'Locally fulfilled requests:',
    JSON.stringify(served,null,2)
  );

  console.log(
    'Network fixture requests:',
    JSON.stringify(network,null,2)
  );

  assert.deepEqual(errors,[]);

  assert.equal(observed.origin,issuer);
  assert.equal(observed.secureContext,true);
  assert.equal(observed.title,'Verified local fixture');
  assert.equal(observed.asset,'verified');
  assert.equal(observed.nodeAvailable,false);

  assert.match(
    observed.genericFetch,
    /Hosted dashboard fixture/
  );

  assert.equal(observed.api,'network fixture');
  assert.equal(observed.mutation,'fixture mutation');

  const documentRequests=observedCDPRequests.filter(
    request=>request.path==='/dashboard'
  );

  assert.ok(documentRequests.some(
    request=>request.resourceType==='Document'&&
      request.mainFrame
  ));

  assert.ok(documentRequests.some(
    request=>['Fetch','XHR'].includes(
      request.resourceType
    )
  ));

  assert.equal(
    served.filter(
      request=>request.path==='/dashboard'
    ).length,
    1
  );

  checkpoint('testing hosted authentication separation');

  await isolated.cookies.set({
    url:issuer,
    name:'xid-interception-cookie',
    value:'preserve',
    secure:true,
    httpOnly:true,
    path:'/'
  });

  await window.loadURL(issuer+'/signin');

  const hosted=await window.webContents.executeJavaScript(`
    ({
      origin:location.origin,
      title:document.title,
      asset:window.xidVerifiedAsset??null,
      preference:localStorage.getItem(
        'xid-interception-fixture'
      )
    })
  `);

  console.log(
    'Hosted authentication state:',
    JSON.stringify(hosted,null,2)
  );

  assert.equal(hosted.origin,issuer);
  assert.equal(hosted.title,'Hosted sign-in');
  assert.equal(hosted.asset,'hosted');
  assert.equal(hosted.preference,'preserve');

  const cookies=await isolated.cookies.get({
    url:issuer,
    name:'xid-interception-cookie'
  });

  assert.equal(cookies.length,1);
  assert.equal(cookies[0].value,'preserve');
  assert.equal(cookies[0].httpOnly,true);

  checkpoint('testing iframe document isolation');

  const subframe=await window.webContents.executeJavaScript(`
    new Promise((resolve,reject)=>{
      const frame=document.createElement('iframe');

      const timer=setTimeout(()=>{
        reject(new Error('Fixture iframe timed out'));
      },5000);

      frame.onload=()=>{
        clearTimeout(timer);
        resolve(frame.contentDocument.body.textContent);
      };

      frame.src='/dashboard';

      document.body.appendChild(frame);
    })
  `);

  assert.match(
    subframe,
    /Hosted dashboard fixture/
  );

  assert.equal(
    served.filter(
      request=>request.path==='/dashboard'
    ).length,
    1
  );

  console.log(
    'Final Chromium request classifications:',
    JSON.stringify(observedCDPRequests,null,2)
  );

  assert.deepEqual(errors,[]);

  checkpoint('removing experimental interception');

  await debuggerAPI.sendCommand('Fetch.disable');

  debuggerAPI.detach();

  await window.loadURL(issuer+'/dashboard');

  const finalBody=await window.webContents
    .executeJavaScript('document.body.textContent');

  assert.match(finalBody,/Hosted dashboard fixture/);

  isolated.webRequest.onBeforeRequest(
    filter,null
  );

  isolated.webRequest.onBeforeSendHeaders(
    filter,null
  );

  window.destroy();
  window=null;

  isolated.protocol.unhandle('https');

  console.log('=== CHROMIUM INTERCEPTION PROBE PASSED ===');
  console.log('No production account session was opened.');
  console.log('No production endpoint was contacted.');
}

app.on('window-all-closed',()=>{});

async function run(){
  try{
    await main();

    clearTimeout(watchdog);
    app.exit(0);
  }catch(error){
    console.error('Probe failed during:',phase);
    console.error(error.stack??error);

    clearTimeout(watchdog);

    if(window&&!window.isDestroyed())
      window.destroy();

    app.exit(1);
  }
}

// Do not block Electron's ESM initialization.
void run();
