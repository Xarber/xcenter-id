// SPDX-License-Identifier: AGPL-3.0-only

import {app,BrowserWindow,session} from 'electron';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPairSync} from 'node:crypto';

import {issuer} from './navigation.mjs';
import {publishWebBundle} from './publish-web-bundle.mjs';
import {preparePackagedDashboard} from './prepare-packaged-dashboard.mjs';
import {createDashboardResponder} from './web-bundle-serving.mjs';
import {createRequestCorrelation} from './web-bundle-correlation.mjs';
import {createDocumentOwnership} from './web-bundle-document.mjs';
import {createInterceptionLifecycle} from './web-bundle-lifecycle.mjs';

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
    'xid-real-network-probe'
  );

  assert.equal(isolated.storagePath,null);

  isolated.setPermissionCheckHandler(()=>false);

  isolated.setPermissionRequestHandler(
    (_contents,_permission,finish)=>finish(false)
  );

  const requests=[];
  const paused=[];
  const served=[];
  const errors=[];

  const ownershipEvents=[];
  const correlatedRequests=[];

  const correlation=createRequestCorrelation();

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
      return res.end(
        req.headers.cookie?.includes(
          'xid-probe=preserve'
        )
          ?'authenticated fixture'
          :'missing fixture cookie'
      );
    }

    if(path==='/account/files'&&req.method==='POST'){
      const chunks=[];

      for await(const chunk of req)
        chunks.push(chunk);

      return res.end(
        Buffer.concat(chunks).toString('utf8')
      );
    }

    if(path==='/redirect'){
      res.writeHead(302,{Location:'/signin'});
      return res.end();
    }

    if(path==='/redirect-dashboard'){
      res.writeHead(302,{Location:'/dashboard'});
      return res.end();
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

  checkpoint('preparing verified signed dashboard');

  const exportRoot=join(root,'export');
  const publication=join(root,'publication');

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
<div>Verified local dashboard</div>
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

  checkpoint('attaching internal Chromium debugger');

  const debug=window.webContents.debugger;

  debug.attach('1.3');

  await debug.sendCommand('Page.enable');

  const {frameTree}=await debug.sendCommand(
    'Page.getFrameTree'
  );

  const mainFrameId=frameTree.frame.id;

  assert.ok(mainFrameId);

  const ownership=createDocumentOwnership({
    mainFrameId
  });

  let navigationEpoch=0;
  let documentToken=null;

  const ownershipDecisions=[];
  const blockedRequests=[];

  async function handle(event){
    const {
      requestId,
      request,
      resourceType,
      frameId
    }=event;

    const url=new URL(request.url);

    const document=resourceType==='Document';

    const mainDocument=
      document&&frameId===mainFrameId;

    let epoch=navigationEpoch;

    // Invalidate ownership before awaiting correlation.
    // Earlier asynchronous completions cannot establish
    // ownership after a newer navigation has started.
    if(mainDocument){
      epoch=++navigationEpoch;

      ownership.reset();
      documentToken=null;
    }

    const match=await correlation.wait(event);

    if(!match)
      throw new Error(
        'Cannot establish intercepted request ownership'
      );

    correlatedRequests.push({
      path:url.pathname,
      resourceType,
      networkId:match.networkId,
      loaderId:match.loaderId,
      frameId:match.frameId,
      fetchRequestId:match.fetchRequestId,
      redirected:match.redirected
    });

    paused.push({
      path:url.pathname,
      method:request.method,
      resourceType,
      mainFrame:frameId===mainFrameId
    });

    async function proceed(){
      await lifecycle.send(
        'Fetch.continueRequest',
        {requestId}
      );
    }

    async function block(reason){
      blockedRequests.push({
        path:url.pathname,
        reason,
        loaderId:match.loaderId
      });

      await lifecycle.send(
        'Fetch.failRequest',
        {
          requestId,
          errorReason:'BlockedByClient'
        }
      );
    }

    async function fulfill(response,body){
      await lifecycle.send(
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

      served.push({
        path:url.pathname,
        resourceType,
        status:response.status
      });
    }

    if(url.origin!==origin||
       frameId!==mainFrameId)
      return proceed();

    // Test-only loopback mapping, not production
    // origin substitution.
    const normalized={
      url:issuer+url.pathname+url.search,
      method:request.method,
      mode:document?'navigate':'cors',
      destination:document?'document':'empty',
      referrer:'',
      headers:new Headers(request.headers)
    };

    const decision=responder.classify(
      normalized
    );

    if(document){
      if(epoch!==navigationEpoch)
        return block('superseded-navigation');

      const token=ownership.begin(match);

      if(!token)
        return block('invalid-document-identity');

      documentToken=token;

      // Redirects originating from hosted pages remain
      // hosted, including redirects to eligible SPA URLs.
      if(match.redirected||
         decision.kind!=='local'||
         decision.asset!=='index.html'){
        ownership.resolve(token,'hosted');

        ownershipDecisions.push({
          path:url.pathname,
          loaderId:match.loaderId,
          mode:'hosted',
          redirected:match.redirected
        });

        return proceed();
      }

      try{
        const response=await responder.respond(
          normalized
        );

        if(!response||response.status!==200){
          ownership.cancel(token);

          return block(
            'invalid-local-document-response'
          );
        }

        const body=Buffer.from(
          await response.arrayBuffer()
        );

        if(epoch!==navigationEpoch||
           !ownership.isCurrent(token))
          return block('superseded-local-document');

        // Establish ownership before fulfillment:
        // Chromium may request subresources immediately.
        if(!ownership.resolve(token,'local'))
          return block('document-resolution-failed');

        ownershipDecisions.push({
          path:url.pathname,
          loaderId:match.loaderId,
          mode:'local',
          redirected:false
        });

        await fulfill(response,body);

        return;
      }catch(error){
        ownership.cancel(token);

        throw error;
      }
    }

    const staticResource=[
      'Script',
      'Stylesheet',
      'Image',
      'Font',
      'Media',
      'Manifest'
    ].includes(resourceType);

    // All non-static requests retain the original
    // browser network behavior, including API mutations.
    if(!staticResource)
      return proceed();

    // Account/user-file resources are never classified
    // as dashboard bundle assets based on MIME type alone.
    const bundleNamespace=
      url.pathname.startsWith('/assets/')||
      url.pathname.startsWith('/_expo/')||
      url.pathname==='/manifest.webmanifest'||
      (
        url.pathname.startsWith('/authnjs-')&&
        (
          url.pathname.endsWith('.svg')||
          url.pathname.endsWith('.png')
        )
      );

    if(!bundleNamespace)
      return proceed();

    const mode=ownership.resource(match);

    if(mode==='network')
      return proceed();

    if(mode!=='local')
      return block('ambiguous-document-ownership');

    // A verified local document must not load a
    // different hosted revision of an unsigned asset.
    if(decision.kind!=='local'||
       decision.asset==='index.html')
      return block('unsigned-local-document-asset');

    const token=documentToken;

    if(!token||!ownership.isCurrent(token))
      return block('missing-current-document-token');

    const response=await responder.respond(
      normalized
    );

    if(!response||response.status!==200)
      return block('local-asset-integrity-failure');

    const body=Buffer.from(
      await response.arrayBuffer()
    );

    // Repeat ownership checks after asynchronous I/O.
    if(!ownership.isCurrent(token)||
       ownership.resource(match)!=='local')
      return block('superseded-local-asset');

    await fulfill(response,body);
  }


  const lifecycle=createInterceptionLifecycle({
    debug,
    contents:window.webContents,
    handle,

    onInvalidate(){
      ownership.close();
      correlation.close();
    },

    onFatal(reason){
      errors.push(reason);

      console.error(
        'Fatal interception lifecycle:',
        reason
      );

      if(window&&!window.isDestroyed())
        window.destroy();
    }
  });

  debug.on(
    'message',
    (_event,method,params)=>{
      if(method==='Network.requestWillBeSent'){
        if(new URL(params.request.url).origin===origin)
          correlation.record(params);

        trace(method,{
          requestId:params.requestId,
          loaderId:params.loaderId??null,
          frameId:params.frameId??null,
          resourceType:params.type??null,
          path:new URL(params.request.url).pathname,
          method:params.request.method,
          redirected:!!params.redirectResponse
        });

        return;
      }

      if(method==='Page.frameNavigated'){
        trace(method,{
          frameId:params.frame.id,
          loaderId:params.frame.loaderId??null,
          parentFrameId:params.frame.parentId??null
        });

        return;
      }

      if(method==='Network.loadingFailed'||
         method==='Network.loadingFinished'){
        correlation.finish(params.requestId);

        trace(method,{
          requestId:params.requestId
        });

        return;
      }

      if(method!=='Fetch.requestPaused')return;

      trace(method,{
        fetchRequestId:params.requestId,
        networkId:params.networkId??null,
        frameId:params.frameId??null,
        resourceType:params.resourceType,
        path:new URL(params.request.url).pathname,
        method:params.request.method,
        redirectedRequestId:params.redirectedRequestId??null
      });

      void lifecycle.dispatch(params);
    }
  );

  await debug.sendCommand('Network.enable');

  await debug.sendCommand(
    'Network.setCacheDisabled',
    {cacheDisabled:true}
  );

  await debug.sendCommand(
    'Network.setBypassServiceWorker',
    {bypass:true}
  );

  await debug.sendCommand(
    'Fetch.enable',
    {
      patterns:[
        {
          urlPattern:origin+'/*',
          requestStage:'Request'
        }
      ]
    }
  );

  checkpoint('loading signed dashboard through ordinary network stack');

  await window.loadURL(origin+'/dashboard');

  const observed=await window.webContents.executeJavaScript(`
    (async()=>({
      origin:location.origin,
      secureContext:isSecureContext,
      title:document.title,
      asset:window.xidVerifiedAsset??null,
      nodeAvailable:typeof require!=='undefined',
      preference:localStorage.getItem('xid-probe'),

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
    }))()
  `);

  console.log(
    'Observed renderer:',
    JSON.stringify(observed,null,2)
  );

  console.log(
    'Paused Chromium requests:',
    JSON.stringify(paused,null,2)
  );

  console.log(
    'Locally fulfilled requests:',
    JSON.stringify(served,null,2)
  );

  console.log(
    'Actual HTTP server requests:',
    JSON.stringify(requests,null,2)
  );

  assert.deepEqual(errors,[]);
  assert.equal(observed.origin,origin);
  assert.equal(observed.title,'Verified local fixture');
  assert.equal(observed.asset,'verified');
  assert.equal(observed.nodeAvailable,false);
  assert.equal(observed.preference,'preserve');

  assert.match(
    observed.genericFetch,
    /Hosted dashboard fixture/
  );

  assert.equal(
    observed.api,
    'authenticated fixture'
  );

  assert.equal(
    observed.mutation,
    'fixture mutation'
  );

  assert.equal(
    served.filter(
      entry=>entry.path==='/dashboard'
    ).length,
    1
  );

  assert.equal(
    requests.filter(
      entry=>entry.path==='/dashboard'
    ).length,
    1
  );

  assert.equal(
    requests.filter(
      entry=>entry.path==='/assets/main.js'
    ).length,
    0
  );

  assert.ok(paused.some(
    entry=>entry.path==='/dashboard'&&
      entry.resourceType==='Document'&&
      entry.mainFrame
  ));

  assert.ok(paused.some(
    entry=>entry.path==='/dashboard'&&
      ['Fetch','XHR'].includes(entry.resourceType)
  ));

  checkpoint('verifying actual redirect and hosted authentication');

  await window.loadURL(origin+'/redirect');

  const hosted=await window.webContents.executeJavaScript(`
    ({
      title:document.title,
      asset:window.xidVerifiedAsset,
      preference:localStorage.getItem('xid-probe')
    })
  `);

  console.log(
    'Hosted renderer:',
    JSON.stringify(hosted,null,2)
  );

  assert.equal(hosted.title,'Hosted sign-in');
  assert.equal(hosted.asset,'hosted');
  assert.equal(hosted.preference,'preserve');

  checkpoint('verifying subframe isolation');

  const iframe=await window.webContents.executeJavaScript(`
    new Promise((resolve,reject)=>{
      const frame=document.createElement('iframe');

      const timer=setTimeout(()=>{
        reject(new Error('Iframe timed out'));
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
    iframe,
    /Hosted dashboard fixture/
  );

  assert.ok(paused.some(
    entry=>entry.path==='/dashboard'&&
      entry.resourceType==='Document'&&
      !entry.mainFrame
  ));

  assert.equal(
    served.filter(
      entry=>entry.path==='/dashboard'
    ).length,
    1
  );

  console.log(
    'Final Chromium classifications:',
    JSON.stringify(paused,null,2)
  );

  assert.deepEqual(errors,[]);

  checkpoint('testing successive same-URL document loads');

  await window.loadURL(origin+'/dashboard');

  assert.equal(
    await window.webContents.executeJavaScript(
      'document.title'
    ),
    'Verified local fixture'
  );

  await window.loadURL(origin+'/dashboard');

  assert.equal(
    await window.webContents.executeJavaScript(
      'document.title'
    ),
    'Verified local fixture'
  );

  console.log(
    '=== CHROMIUM DOCUMENT OWNERSHIP EVENT TRACE ==='
  );

  console.log(
    JSON.stringify(ownershipEvents,null,2)
  );

  const networkEvents=ownershipEvents.filter(
    entry=>entry.event==='Network.requestWillBeSent'
  );

  const fetchEvents=ownershipEvents.filter(
    entry=>entry.event==='Fetch.requestPaused'
  );

  assert.ok(networkEvents.length>0);
  assert.ok(fetchEvents.length>0);

  const correlated=fetchEvents.map(entry=>{
    const candidates=networkEvents.filter(
      network=>
        network.requestId===entry.networkId&&
        network.path===entry.path&&
        network.method===entry.method&&
        network.frameId===entry.frameId
    );

    const earlier=candidates.filter(
      network=>network.sequence<entry.sequence
    );

    return {
      path:entry.path,
      resourceType:entry.resourceType,
      networkId:entry.networkId,
      matchingEvents:candidates.length,
      earlierEvents:earlier.length,
      loaderIds:[...new Set(
        candidates.map(candidate=>candidate.loaderId)
      )]
    };
  });

  console.log(
    '=== REQUEST CORRELATION ANALYSIS ==='
  );

  console.log(
    JSON.stringify(correlated,null,2)
  );

  console.log(
    'Fetch events:',fetchEvents.length
  );

  console.log(
    'Events with matching Network metadata:',
    correlated.filter(entry=>entry.matchingEvents>0).length
  );

  console.log(
    'Events with earlier Network metadata:',
    correlated.filter(entry=>entry.earlierEvents>0).length
  );

  console.log(
    '=== LIVE ASYNCHRONOUS CORRELATION RESULTS ==='
  );

  console.log(
    JSON.stringify(correlatedRequests,null,2)
  );

  console.log(
    'Successfully correlated requests:',
    correlatedRequests.length
  );

  console.log(
    'Correlation state:',
    JSON.stringify(correlation.snapshot())
  );

  assert.equal(
    correlatedRequests.length,
    fetchEvents.length
  );

  assert.equal(
    correlation.snapshot().pending,
    0
  );

  assert.equal(
    correlation.snapshot().closed,
    false
  );

  for(const item of correlatedRequests){
    const matching=networkEvents.filter(
      event=>
        event.requestId===item.networkId&&
        event.path===item.path&&
        event.frameId===item.frameId&&
        event.loaderId===item.loaderId
    );

    assert.ok(
      matching.length>0,
      'Live correlation disagrees with event trace'
    );
  }

  const dashboardLoads=correlatedRequests.filter(
    item=>
      item.path==='/dashboard'&&
      item.resourceType==='Document'&&
      item.frameId===mainFrameId
  );

  assert.equal(dashboardLoads.length,3);

  assert.equal(
    new Set(
      dashboardLoads.map(item=>item.loaderId)
    ).size,
    3
  );

  assert.deepEqual(errors,[]);

  console.log(
    'Live correlation and repeated navigation checks passed.'
  );

  checkpoint('testing hosted redirect to eligible dashboard URL');

  const beforeRedirect=served.length;

  await window.loadURL(
    origin+'/redirect-dashboard'
  );

  const redirectedTitle=
    await window.webContents.executeJavaScript(
      'document.title'
    );

  assert.equal(
    redirectedTitle,
    'Hosted dashboard'
  );

  assert.equal(
    served.length,
    beforeRedirect
  );

  assert.equal(
    ownership.snapshot().mode,
    'hosted'
  );

  checkpoint('testing unsigned local asset isolation');

  await window.loadURL(origin+'/dashboard');

  assert.equal(
    await window.webContents.executeJavaScript(
      'document.title'
    ),
    'Verified local fixture'
  );

  assert.equal(
    ownership.snapshot().mode,
    'local'
  );

  const unsignedResult=
    await window.webContents.executeJavaScript(`
      new Promise(resolve=>{
        const script=document.createElement('script');

        script.onload=()=>resolve('loaded');
        script.onerror=()=>resolve('blocked');

        script.src='/assets/missing.js';

        document.head.appendChild(script);
      })
    `);

  assert.equal(unsignedResult,'blocked');

  assert.equal(
    requests.filter(
      entry=>entry.path==='/assets/missing.js'
    ).length,
    0
  );

  assert.ok(blockedRequests.some(
    entry=>
      entry.path==='/assets/missing.js'&&
      entry.reason==='unsigned-local-document-asset'
  ));

  assert.ok(ownershipDecisions.some(
    entry=>
      entry.path==='/dashboard'&&
      entry.mode==='hosted'&&
      entry.redirected
  ));

  console.log(
    '=== VERIFIED DOCUMENT OWNERSHIP DECISIONS ==='
  );

  console.log(
    JSON.stringify(ownershipDecisions,null,2)
  );

  console.log(
    'Blocked requests:',
    JSON.stringify(blockedRequests,null,2)
  );

  console.log(
    'Final ownership:',
    JSON.stringify(ownership.snapshot())
  );

  assert.deepEqual(errors,[]);

  assert.equal(
    correlation.snapshot().pending,
    0
  );

  console.log(
    'Hosted redirect and unsigned asset isolation passed.'
  );

  checkpoint('disabling experimental interception');

  assert.deepEqual(
    lifecycle.snapshot(),
    {
      state:'active',
      reason:null,
      pending:0
    }
  );

  await debug.sendCommand('Fetch.disable');

  lifecycle.close();

  debug.detach();

  assert.equal(
    lifecycle.snapshot().state,
    'closed'
  );

  assert.equal(
    ownership.snapshot().closed,
    true
  );

  assert.equal(
    correlation.snapshot().closed,
    true
  );

  await window.loadURL(origin+'/dashboard');

  assert.equal(
    await window.webContents.executeJavaScript(
      'document.title'
    ),
    'Hosted dashboard'
  );

  checkpoint('testing unexpected debugger detachment');

  debug.attach('1.3');

  let invalidated=false;
  let fatalReason=null;

  const detachedLifecycle=
    createInterceptionLifecycle({
      debug,
      contents:window.webContents,

      async handle(){
        throw new Error('Unexpected fixture request');
      },

      onInvalidate(){
        invalidated=true;
      },

      onFatal(reason){
        fatalReason=reason;

        if(window&&!window.isDestroyed())
          window.destroy();
      }
    });

  // Simulate an unexpected external detach while the
  // lifecycle still considers interception active.
  debug.detach();

  const deadline=Date.now()+2000;

  while(!fatalReason&&Date.now()<deadline)
    await new Promise(resolve=>setTimeout(resolve,10));

  assert.equal(fatalReason,'debugger-detached');
  assert.equal(invalidated,true);

  assert.equal(
    detachedLifecycle.snapshot().state,
    'failed'
  );

  assert.equal(window.isDestroyed(),true);

  console.log(
    'Unexpected debugger detachment invalidated the renderer.'
  );

  window=null;

  console.log('=== REAL NETWORK INTERCEPTION PROBE PASSED ===');
  console.log('No custom protocol handler was registered.');
  console.log('No production account session was opened.');
  console.log('No production API or dashboard was contacted.');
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
