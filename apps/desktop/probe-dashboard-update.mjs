// SPDX-License-Identifier: AGPL-3.0-only

import {app,BrowserWindow,session} from 'electron';

import assert from 'node:assert/strict';

import {createServer} from 'node:http';
import {generateKeyPairSync} from 'node:crypto';

import {
  mkdir,
  writeFile,
  readFile
} from 'node:fs/promises';

import {join,resolve} from 'node:path';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  preparePackagedDashboard
} from './prepare-packaged-dashboard.mjs';

import {
  createDashboardRuntime
} from './web-bundle-runtime.mjs';

import {
  createBundleStore
} from './web-bundle-store.mjs';

import {
  updateOrigin
} from './web-bundle-transport.mjs';

import {
  installLoopbackDashboardForTest
} from './web-bundle-chromium.mjs';

import {
  startDashboardWithTrial
} from './web-bundle-trial.mjs';

import {
  waitForLoopbackHealthForTest,
  isLoopbackHealthCurrentForTest
} from './web-bundle-health.mjs';

import {
  createDesktopBundleRoutes
} from '../../services/api/desktop-bundle-routes.mjs';

const root=process.env.XID_SMOKE_USER_DATA;
const exported=process.env.XID_EXPO_DIST;

if(!root||!exported)
  throw new Error('Missing isolated acceptance paths');

app.setPath('userData',resolve(root));

const windows=[];
const updateRequests=[];
const hostedRequests=[];
const recoveryEvents=[];

let server;
let current=null;
let adapter;
let quitting=false;

app.on('window-all-closed',()=>{});

const watchdog=setTimeout(()=>{
  console.error('Update acceptance watchdog expired');

  app.exit(1);
},120000);

async function eventually(fn,message){
  const deadline=Date.now()+10000;

  do{
    const value=await fn();

    if(value)return value;

    await new Promise(
      resolve=>setTimeout(resolve,100)
    );
  }while(Date.now()<deadline);

  throw new Error(message);
}

async function run(){
  await app.whenReady();

  const packageConfiguration=JSON.parse(
    await readFile(
      new URL('./package.json',import.meta.url),
      'utf8'
    )
  );

  const version=packageConfiguration.version;

  const isolated=session.fromPartition(
    'persist:xid-update-acceptance'
  );

  assert.ok(isolated.storagePath);

  isolated.setPermissionCheckHandler(
    ()=>false
  );

  isolated.setPermissionRequestHandler(
    (_contents,_permission,finish)=>
      finish(false)
  );

  const publication=join(root,'publication');
  const packagedRoot=join(root,'packaged');
  const cacheRoot=join(root,'cache');

  await mkdir(publication);

  const updateRoutes=createDesktopBundleRoutes({
    root:publication
  });

  server=createServer((req,res)=>{
    if(req.url.startsWith('/desktop-bundles/')){
      updateRequests.push({
        path:req.url,
        cookie:!!req.headers.cookie,
        authorization:!!req.headers.authorization
      });

      void updateRoutes(req,res).catch(()=>{
        if(!res.headersSent)
          res.writeHead(500);

        res.end();
      });

      return;
    }

    hostedRequests.push({
      method:req.method,
      path:req.url,
      fixtureCookie:
        req.headers.cookie?.includes(
          'xid-update=preserve'
        )??false
    });

    // Isolated fixture only. No production mutation.
    if(req.url==='/account/xid-update-probe'&&
       req.method==='POST'){

      const chunks=[];

      req.on('data',chunk=>{
        chunks.push(chunk);
      });

      req.on('end',()=>{
        res.writeHead(200,{
          'Content-Type':'application/json',
          'Cache-Control':'no-store'
        });

        res.end(JSON.stringify({
          body:Buffer.concat(chunks).toString('utf8'),
          cookie:
            req.headers.cookie?.includes(
              'xid-update=preserve'
            )??false
        }));
      });

      return;
    }

    res.setHeader(
      'Cache-Control',
      'no-store'
    );

    if(req.url==='/docs'){
      res.setHeader(
        'Content-Type',
        'text/html; charset=utf-8'
      );

      return res.end(
        '<html><head><title>Hosted recovery</title></head>'+
        '<body>Hosted replacement renderer</body></html>'
      );
    }

    if(req.url.startsWith('/account/')||
       req.url.startsWith('/v1/')){
      res.writeHead(401,{
        'Content-Type':'application/json'
      });

      return res.end(
        JSON.stringify({
          error:'Unauthenticated fixture'
        })
      );
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve,reject)=>{
    server.once('error',reject);

    server.listen(
      0,
      '127.0.0.1',
      resolve
    );
  });

  const origin=
    'http://127.0.0.1:'+
    server.address().port;

  const url=origin+'/docs';

  isolated.webRequest.onBeforeRequest(
    {urls:['<all_urls>']},
    (details,finish)=>{
      try{
        const target=new URL(details.url);

        const network=[
          'http:',
          'https:',
          'ws:',
          'wss:',
          'ftp:'
        ].includes(target.protocol);

        finish({
          cancel:
            (network&&target.origin!==origin)||
            (
              target.origin===origin&&
              target.pathname==='/service-worker.js'
            )
        });
      }catch{
        finish({cancel:true});
      }
    }
  );

  await isolated.cookies.set({
    url:origin,
    name:'xid-update',
    value:'preserve',
    httpOnly:true,
    path:'/'
  });

  const keys=generateKeyPairSync('ed25519');

  const compatibility={
    desktopProtocol:1,
    apiProtocol:1
  };

  function publish(exportRoot,revision){
    return publishWebBundle({
      root:publication,
      exportRoot,
      version,
      revision,
      compatibility,
      privateKey:keys.privateKey,
      publicKey:keys.publicKey
    });
  }

  console.log(
    'Preparing initial canonical packaged release.'
  );

  const initial=await publish(
    resolve(exported),
    'a'.repeat(40)
  );

  await preparePackagedDashboard({
    releaseDirectory:initial.directory,
    destination:packagedRoot,
    digest:initial.digest,
    expectedVersion:version,
    publicKey:keys.publicKey
  });

  const updated=await publish(
    resolve(exported),
    'b'.repeat(40)
  );

  assert.notEqual(updated.digest,initial.digest);

  assert.equal(
    updated.manifest.sequence,
    initial.manifest.sequence+1
  );

  console.log(
    'Packaged release:',
    initial.digest
  );

  console.log(
    'Newer signed release:',
    updated.digest
  );

  async function fixtureFetch(value,options){
    const requested=new URL(value);

    // Keep production transport restrictions intact.
    // Only this disposable fixture redirects its
    // own requests to the local HTTP test server.
    assert.equal(requested.origin,updateOrigin);

    assert.ok(
      requested.pathname.startsWith(
        '/desktop-bundles/'
      )
    );

    assert.equal(requested.search,'');
    assert.equal(requested.hash,'');
    assert.equal(options.credentials,'omit');

    const fixtureURL=
      origin+requested.pathname;

    const response=await fetch(
      fixtureURL,
      {
        ...options,
        redirect:'error'
      }
    );

    assert.equal(response.url,fixtureURL);
    assert.equal(response.redirected,false);

    // Adapt URL metadata only. The response body,
    // status and headers are from actual HTTP.
    Object.defineProperty(response,'url',{
      value:String(value)
    });

    return response;
  }

  function controller(){
    return createDashboardRuntime({
      root:cacheRoot,
      packagedRoot,
      expectedVersion:version,
      publicKey:keys.publicKey,
      fetchImpl:fixtureFetch
    });
  }

  function persistentState(){
    return createBundleStore({
      root:cacheRoot,
      publicKey:keys.publicKey,
      runtime:compatibility
    }).state();
  }

  function createWindow({
    hidden=true,
    deferLoad=false,
    onLocalFailure,
    onExpectedClose
  }={}){
    const target=new BrowserWindow({
      width:1100,
      height:800,
      show:false,

      webPreferences:{
        session:isolated,
        sandbox:true,
        contextIsolation:true,
        nodeIntegration:false
      }
    });

    windows.push(target);
    current=target;

    const contents=target.webContents;

    contents.setUserAgent(
      contents.getUserAgent()+
        ' XCenterIDDesktop/'+version
    );

    contents.setWindowOpenHandler(
      ()=>({action:'deny'})
    );

    function restrictNavigation(event){
      try{
        const destination=new URL(event.url);

        if(destination.origin!==origin)
          event.preventDefault();
      }catch{
        event.preventDefault();
      }
    }

    contents.on(
      'will-navigate',
      restrictNavigation
    );

    contents.on(
      'will-redirect',
      restrictNavigation
    );

    contents.on(
      'did-fail-load',
      (_event,code,_description,_url,mainFrame)=>{
        if(mainFrame&&code!==-3)
          onLocalFailure?.();
      }
    );

    target.on('close',()=>{
      onExpectedClose?.();
    });

    target.on('closed',()=>{
      if(current===target)
        current=null;
    });

    if(!deferLoad){
      if(!hidden)
        target.once('ready-to-show',()=>{
          if(!target.isDestroyed())
            target.show();
        });

      void target.loadURL(url).catch(()=>{});
    }

    return target;
  }

  async function startTrial(runtime,selection){
    const installed=[];

    const target=await startDashboardWithTrial({
      prepared:{
        candidate:selection.candidate,
        trial:selection.trial,
        runtime
      },

      hidden:true,
      url,
      createWindow,

      async install({
        contents,
        candidate,
        destroy
      }){
        installed.push(candidate.digest);

        console.log(
          'Installing verified candidate:',
          candidate.digest
        );

        adapter=await installLoopbackDashboardForTest({
          contents,
          candidate,
          origin,
          destroy
        });

        return adapter;
      },

      isQuitting:()=>quitting,

      canReplace:target=>
        !current||current===target,

      onRecoveryState(active){
        recoveryEvents.push(active);

        console.log(
          'Recovery state:',
          active
        );
      },

      async waitForHealth(options){
        console.log(
          'Assessing trial health:',
          options.digest
        );

        const health=
          await waitForLoopbackHealthForTest({
            ...options,
            origin,
            timeoutMs:5000
          });

        console.log(
          'Trial health accepted:',
          !!health
        );

        return health;
      },

      healthIsCurrent(options){
        return isLoopbackHealthCurrentForTest({
          ...options,
          origin
        });
      }
    });

    return {
      target,
      installed
    };
  }

  async function closeCurrent(){
    assert.ok(current);

    const target=current;

    target.close();

    await eventually(
      ()=>target.isDestroyed(),
      'Expected window did not close'
    );

    assert.equal(current,null);
  }

  console.log(
    '=== SCENARIO 1: DOWNLOAD HEALTHY UPDATE ==='
  );

  const firstRuntime=controller();

  const firstSelection=
    await firstRuntime.prepareStartup();

  console.log(
    'Startup selection:',
    firstSelection.reason
  );

  assert.equal(firstSelection.mode,'local');
  assert.equal(firstSelection.trial,true);

  assert.equal(
    firstSelection.candidate.digest,
    updated.digest
  );

  const pending=await persistentState();

  assert.equal(pending.active,null);
  assert.equal(pending.trial,updated.digest);

  assert.equal(
    pending.highWater.digest,
    updated.digest
  );

  const downloadedAssets=updateRequests.filter(
    entry=>entry.path.startsWith(
      '/desktop-bundles/releases/'+
      updated.digest+'/web/'
    )
  );

  assert.equal(
    downloadedAssets.length,
    updated.manifest.files.length
  );

  console.log(
    'Downloaded verified assets:',
    downloadedAssets.length
  );

  const good=await startTrial(
    firstRuntime,
    firstSelection
  );

  assert.ok(
    good.target,
    'Healthy update did not produce a renderer'
  );

  assert.equal(good.target.isDestroyed(),false);
  assert.equal(good.target.isVisible(),false);

  assert.deepEqual(
    good.installed,
    [updated.digest]
  );

  const committed=await persistentState();

  assert.equal(committed.active,updated.digest);
  assert.equal(committed.trial,null);

  assert.equal(
    adapter.snapshot().ownership.mode,
    'local'
  );

  assert.equal(
    adapter.snapshot().health.blockedResources,
    0
  );

  assert.equal(
    good.target.webContents.getTitle(),
    'X-Center ID'
  );

  await good.target.webContents.executeJavaScript(
    "localStorage.setItem('xid-update-test','preserve')"
  );

  console.log(
    'Healthy update committed:',
    committed.active
  );

  console.log(
    '=== SCENARIO 1B: ORDINARY API TRAFFIC ISOLATION ==='
  );

  const burst=await good.target.webContents.executeJavaScript(`
    Promise.all(
      Array.from(
        {length:160},
        (_,index)=>fetch(
          '/account/xid-update-burst?index='+index,
          {
            credentials:'same-origin',
            cache:'no-store'
          }
        ).then(response=>response.status)
      )
    )
  `);

  assert.equal(burst.length,160);

  assert.ok(
    burst.every(status=>status===401)
  );

  const mutation=await good.target.webContents.executeJavaScript(`
    fetch('/account/xid-update-probe',{
      method:'POST',
      credentials:'same-origin',
      headers:{
        'Content-Type':'application/json'
      },
      body:JSON.stringify({
        fixture:'unchanged'
      })
    }).then(response=>response.json())
  `);

  assert.deepEqual(
    JSON.parse(mutation.body),
    {fixture:'unchanged'}
  );

  assert.equal(mutation.cookie,true);

  const fixtureRequests=hostedRequests.filter(
    entry=>entry.path.startsWith(
      '/account/xid-update-burst?'
    )
  );

  assert.equal(fixtureRequests.length,160);

  assert.ok(
    fixtureRequests.every(
      entry=>entry.fixtureCookie
    )
  );

  assert.equal(
    adapter.diagnostics.paused.filter(
      entry=>entry.path.startsWith('/account/')
    ).length,
    0
  );

  assert.equal(
    adapter.snapshot().lifecycle.state,
    'active'
  );

  assert.equal(
    adapter.snapshot().ownership.mode,
    'local'
  );

  assert.equal(
    adapter.snapshot().health.blockedResources,
    0
  );

  console.log(
    '160 ordinary API requests reached the server.'
  );

  console.log(
    'POST body and account cookie preserved.'
  );

  console.log(
    'Intercepted account API requests: 0'
  );

  console.log(
    'Local dashboard remained healthy.'
  );

  await closeCurrent();

  console.log(
    '=== SCENARIO 2: REOPEN CONFIRMED RELEASE ==='
  );

  const restarted=controller();

  const reopened=await restarted.prepareStartup({
    checkUpdates:false
  });

  assert.equal(reopened.mode,'local');
  assert.equal(reopened.trial,false);

  assert.equal(
    reopened.candidate.digest,
    updated.digest
  );

  console.log(
    'Confirmed release survived controller restart.'
  );

  console.log(
    '=== SCENARIO 3: DOWNLOAD SIGNED BUT BROKEN UPDATE ==='
  );

  const brokenExport=join(root,'broken-export');

  await mkdir(brokenExport);

  await writeFile(
    join(brokenExport,'index.html'),
    '<html><head><title>Broken signed release</title></head>'+
    '<body><div id="root"></div></body></html>'
  );

  const broken=await publish(
    brokenExport,
    'c'.repeat(40)
  );

  const brokenRuntime=controller();

  const brokenSelection=
    await brokenRuntime.prepareStartup();

  console.log(
    'Broken update selection:',
    brokenSelection.reason
  );

  assert.equal(brokenSelection.trial,true);

  assert.equal(
    brokenSelection.candidate.digest,
    broken.digest
  );

  const brokenPending=await persistentState();

  assert.equal(
    brokenPending.active,
    updated.digest
  );

  assert.equal(
    brokenPending.trial,
    broken.digest
  );

  const countBefore=windows.length;

  const recovered=await startTrial(
    brokenRuntime,
    brokenSelection
  );

  assert.ok(
    recovered.target,
    'Known-good renderer was not recovered'
  );

  assert.deepEqual(
    recovered.installed,
    [
      broken.digest,
      updated.digest
    ]
  );

  assert.equal(
    windows.length,
    countBefore+2
  );

  assert.equal(
    windows[countBefore].isDestroyed(),
    true
  );

  assert.equal(
    adapter.digest,
    updated.digest
  );

  const rolledBack=await persistentState();

  assert.equal(
    rolledBack.active,
    updated.digest
  );

  assert.equal(rolledBack.trial,null);

  assert.equal(
    rolledBack.highWater.digest,
    broken.digest
  );

  const preference=
    await recovered.target.webContents.executeJavaScript(
      "localStorage.getItem('xid-update-test')"
    );

  assert.equal(preference,'preserve');

  const cookies=await isolated.cookies.get({
    url:origin,
    name:'xid-update'
  });

  assert.equal(cookies.length,1);
  assert.equal(cookies[0].value,'preserve');
  assert.equal(cookies[0].httpOnly,true);

  console.log(
    'Broken signed update rejected:',
    broken.digest
  );

  console.log(
    'Previous verified release recovered:',
    rolledBack.active
  );

  await closeCurrent();

  console.log(
    '=== SCENARIO 4: REFUSE FAILED RELEASE REPEAT ==='
  );

  const next=controller();

  const afterFailure=
    await next.prepareStartup();

  assert.equal(afterFailure.mode,'local');
  assert.equal(afterFailure.trial,false);

  assert.equal(
    afterFailure.candidate.digest,
    updated.digest
  );

  const finalState=await persistentState();

  assert.equal(finalState.trial,null);

  assert.equal(
    finalState.highWater.digest,
    broken.digest
  );

  assert.ok(updateRequests.length>0);

  assert.ok(
    updateRequests.every(entry=>
      !entry.cookie&&!entry.authorization
    )
  );

  assert.equal(
    hostedRequests.filter(
      entry=>entry.path==='/docs'
    ).length,
    0,
    'Unexpected hosted document fallback'
  );

  console.log(
    'Failed release is not automatically retried.'
  );

  console.log(
    'Account cookies and localStorage preserved.'
  );

  console.log(
    'Update downloads carried no account credentials.'
  );

  console.log(
    'Final recovery transitions:',
    JSON.stringify(recoveryEvents)
  );

  console.log(
    '=== END-TO-END DOWNLOADED UPDATE ACCEPTANCE PASSED ==='
  );
}

function finish(code){
  quitting=true;

  for(const window of windows){
    if(!window.isDestroyed())
      window.destroy();
  }

  clearTimeout(watchdog);

  server?.close();

  app.exit(code);
}

void run().then(
  ()=>finish(0),
  error=>{
    console.error(error);

    finish(1);
  }
);
