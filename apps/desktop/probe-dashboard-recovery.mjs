// SPDX-License-Identifier: AGPL-3.0-only

import {
  app,
  BrowserWindow,
  session
} from 'electron';

import assert from 'node:assert/strict';

import {createServer} from 'node:http';
import {generateKeyPairSync} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  inspectPackagedDashboard
} from './web-bundle-packaged.mjs';

import {
  installLoopbackDashboardForTest
} from './web-bundle-chromium.mjs';

import {
  startPreparedDashboardWindow
} from './web-bundle-window.mjs';

import {
  waitForLoopbackHealthForTest
} from './web-bundle-health.mjs';

const root=process.env.XID_SMOKE_USER_DATA;
const exported=process.env.XID_EXPO_DIST;

if(!root||!exported)
  throw new Error('Missing isolated acceptance paths');

app.setPath('userData',resolve(root));

const windows=[];
const requests=[];
const recoveryEvents=[];

let server;
let current=null;
let adapter;
let quitting=false;

app.on('window-all-closed',()=>{});

const watchdog=setTimeout(()=>{
  console.error('Recovery acceptance watchdog expired');

  app.exit(1);
},60000);

async function eventually(fn,message){
  const deadline=Date.now()+10000;

  do{
    try{
      const value=await fn();

      if(value)return value;
    }catch{}

    await new Promise(
      resolve=>setTimeout(resolve,100)
    );
  }while(Date.now()<deadline);

  throw new Error(message);
}

async function run(){
  await app.whenReady();

  const isolated=session.fromPartition(
    'persist:xid-recovery-acceptance'
  );

  assert.ok(isolated.storagePath);

  isolated.setPermissionCheckHandler(
    ()=>false
  );

  isolated.setPermissionRequestHandler(
    (_contents,_permission,finish)=>
      finish(false)
  );

  server=createServer((req,res)=>{
    requests.push({
      method:req.method,
      path:req.url,
      fixtureCookie:
        req.headers.cookie?.includes(
          'xid-recovery=preserve'
        )??false
    });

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

    res.writeHead(404);
    res.end();
  });

  await new Promise(
    resolve=>server.listen(
      0,
      '127.0.0.1',
      resolve
    )
  );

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
          cancel:network&&target.origin!==origin
        });
      }catch{
        finish({cancel:true});
      }
    }
  );

  await isolated.cookies.set({
    url:origin,
    name:'xid-recovery',
    value:'preserve',
    httpOnly:true,
    path:'/'
  });

  const keys=generateKeyPairSync(
    'ed25519'
  );

  const publication=join(
    root,
    'publication'
  );

  await mkdir(publication);

  const release=await publishWebBundle({
    root:publication,
    exportRoot:resolve(exported),
    version:'1.9.12',
    revision:'0'.repeat(40),

    compatibility:{
      desktopProtocol:1,
      apiProtocol:1
    },

    privateKey:keys.privateKey,
    publicKey:keys.publicKey
  });

  const candidate=await inspectPackagedDashboard({
    root:release.directory,
    publicKey:keys.publicKey,
    expectedDigest:release.digest,
    expectedVersion:'1.9.12'
  });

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
        ' XCenterIDDesktop/1.9.12'
    );

    contents.setWindowOpenHandler(
      ()=>({action:'deny'})
    );

    contents.on('will-navigate',event=>{
      if(new URL(event.url).origin!==origin)
        event.preventDefault();
    });

    contents.on('will-redirect',event=>{
      if(new URL(event.url).origin!==origin)
        event.preventDefault();
    });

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

    if(!hidden)
      target.once('ready-to-show',()=>{
        if(!target.isDestroyed())
          target.show();
      });

    if(!deferLoad)
      void target.loadURL(url).catch(()=>{});

    return target;
  }

  console.log(
    'Starting shared production recovery controller'
  );

  const first=await startPreparedDashboardWindow({
    candidate,
    hidden:true,
    url,
    createWindow,

    async install({
      contents,
      candidate,
      destroy
    }){
      adapter=await installLoopbackDashboardForTest({
        contents,
        candidate,
        origin,
        destroy
      });
    },

    isQuitting:()=>quitting,

    canReplace:target=>
      !current||current===target,

    onRecoveryState:active=>{
      recoveryEvents.push(active);

      console.log(
        'Recovery transition:',
        active
      );
    },

    onDiagnostic(event){
      console.log(
        'Startup diagnostic:',
        JSON.stringify(event)
      );
    }
  });

  assert.ok(first);
  assert.equal(current,first);

  const local=await eventually(
    async()=>{
      const state=
        await first.webContents.executeJavaScript(`
          (()=>{
            const root=document.getElementById('root');

            return {
              title:document.title,
              text:root?.innerText?.length??0,
              interactive:
                document.querySelectorAll(
                  'a,button,[role="button"]'
                ).length,
              nodeAvailable:typeof require!=='undefined'
            };
          })()
        `);

      return state.text>=30&&
        state.interactive>0
        ?state
        :null;
    },
    'Signed Expo renderer did not mount'
  );

  assert.equal(local.title,'X-Center ID');
  assert.equal(local.nodeAvailable,false);

  assert.equal(
    adapter.snapshot().ownership.mode,
    'local'
  );

  assert.equal(
    requests.filter(
      entry=>entry.path==='/docs'
    ).length,
    0
  );

  await first.webContents.executeJavaScript(`
    localStorage.setItem(
      'xid-recovery-preference',
      'preserve'
    )
  `);

  console.log(
    'Verified local application:',
    JSON.stringify(local)
  );

  console.log(
    'Evaluating verified dashboard health'
  );

  const healthy=await waitForLoopbackHealthForTest({
    origin,
    contents:first.webContents,
    adapter,
    digest:candidate.digest
  });

  assert.ok(
    healthy,
    'Real signed Expo health assessment failed'
  );

  assert.equal(
    healthy.digest,
    candidate.digest
  );

  assert.equal(
    healthy.stableSamples,
    3
  );

  console.log(
    'Verified health evidence:',
    JSON.stringify(healthy)
  );

  console.log(
    'Main-process resource health:',
    JSON.stringify(
      adapter.snapshot().health
    )
  );

  const wrongDigest=await waitForLoopbackHealthForTest({
    origin,
    contents:first.webContents,
    adapter,
    digest:'f'.repeat(64)
  });

  assert.equal(
    wrongDigest,
    null
  );

  console.log(
    'Intentionally detaching interception debugger'
  );

  first.webContents.debugger.detach();

  const replacement=await eventually(
    ()=>{
      if(current&&
         current!==first&&
         !current.isDestroyed())
        return current;

      return null;
    },
    'Hosted replacement was not created'
  );

  const hosted=await eventually(
    async()=>{
      const state=
        await replacement.webContents.executeJavaScript(`
          ({
            title:document.title,
            origin:location.origin,
            preference:localStorage.getItem(
              'xid-recovery-preference'
            ),
            nodeAvailable:
              typeof require!=='undefined'
          })
        `);

      return state.title==='Hosted recovery'
        ?state
        :null;
    },
    'Hosted replacement did not load'
  );

  assert.equal(first.isDestroyed(),true);
  assert.equal(windows.length,2);
  assert.equal(replacement.isDestroyed(),false);
  assert.equal(replacement.isVisible(),false);

  assert.equal(
    replacement.webContents.debugger.isAttached(),
    false
  );

  assert.equal(hosted.origin,origin);
  assert.equal(hosted.preference,'preserve');
  assert.equal(hosted.nodeAvailable,false);

  const hostedHealth=
    await waitForLoopbackHealthForTest({
      origin,
      contents:replacement.webContents,
      adapter,
      digest:candidate.digest
    });

  assert.equal(hostedHealth,null);

  console.log(
    'Hosted replacement cannot confirm a signed local trial.'
  );

  assert.deepEqual(
    recoveryEvents,
    [true,false]
  );

  assert.equal(
    adapter.snapshot().lifecycle.state,
    'failed'
  );

  assert.equal(
    adapter.snapshot().ownership.closed,
    true
  );

  const hostedRequests=requests.filter(
    entry=>entry.path==='/docs'
  );

  assert.equal(hostedRequests.length,1);

  assert.equal(
    hostedRequests[0].fixtureCookie,
    true
  );

  console.log(
    'Hosted replacement:',
    JSON.stringify(hosted)
  );

  console.log(
    'Recovery state transitions:',
    JSON.stringify(recoveryEvents)
  );

  console.log(
    'Old local renderer destroyed:',
    first.isDestroyed()
  );

  console.log(
    'Replacement window count:',
    windows.length-1
  );

  console.log(
    'Persistent HttpOnly cookie preserved:',
    hostedRequests[0].fixtureCookie
  );

  console.log(
    '=== SHARED WINDOW RECOVERY ACCEPTANCE PASSED ==='
  );
}

void run().then(()=>{
  quitting=true;

  for(const window of windows){
    if(!window.isDestroyed())
      window.destroy();
  }

  clearTimeout(watchdog);

  server?.close();

  app.exit(0);
}).catch(error=>{
  console.error(error);

  quitting=true;

  for(const window of windows){
    if(!window.isDestroyed())
      window.destroy();
  }

  clearTimeout(watchdog);

  server?.close();

  app.exit(1);
});
