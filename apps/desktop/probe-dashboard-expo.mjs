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
  const externalBlocked=[];
  const rendererExceptions=[];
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
  lifecycle.close();

  window.destroy();
  window=null;

  assert.equal(lifecycle.snapshot().state,'closed');
  assert.equal(correlation.snapshot().closed,true);
  assert.equal(ownership.snapshot().closed,true);

  console.log('=== ACTUAL EXPO DASHBOARD ACCEPTANCE PASSED ===');
  console.log('No production account session was opened.');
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
