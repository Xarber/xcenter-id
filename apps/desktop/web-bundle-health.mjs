// SPDX-License-Identifier: AGPL-3.0-only

import {issuer} from './navigation.mjs';

const observationScript=`
  (()=>{
    const root=document.getElementById('root');

    return {
      origin:location.origin,
      readyState:document.readyState,
      secureContext:isSecureContext,
      nodeAvailable:typeof require!=='undefined',

      mounted:!!root&&root.children.length>0,

      textLength:(
        root?.innerText??''
      ).trim().length,

      interactive:root?.querySelectorAll(
        'a,button,input,[role="button"]'
      ).length??0
    };
  })()
`;

function evidence(adapter,digest){
  if(adapter.digest!==digest)
    return null;

  const state=adapter.snapshot();

  if(state.lifecycle.state!=='active'||
     state.lifecycle.pending!==0||
     state.ownership.closed||
     state.ownership.mode!=='local'||
     !state.ownership.loaderId||
     state.correlation.closed||
     state.correlation.pending!==0||
     state.health.verifiedScripts<1||
     state.health.blockedResources!==0)
    return null;

  return Object.freeze({
    generation:state.ownership.generation,
    frameId:state.ownership.frameId,
    loaderId:state.ownership.loaderId
  });
}

function sameDocument(a,b){
  return !!a&&!!b&&
    a.generation===b.generation&&
    a.frameId===b.frameId&&
    a.loaderId===b.loaderId;
}

function safeURL(value,origin){
  try{
    const url=new URL(value);

    return url.origin===origin&&
      !url.username&&
      !url.password;
  }catch{
    return false;
  }
}

async function observe({
  contents,
  adapter,
  digest,
  origin
}){
  if(contents.isDestroyed()||
     !contents.debugger.isAttached())
    return null;

  const before=evidence(
    adapter,
    digest
  );

  if(!before)
    return null;

  const url=contents.getURL();

  if(!safeURL(url,origin))
    return null;

  // Inspect the document from an isolated world,
  // not through renderer-provided IPC assertions.
  const observed=
    await contents.executeJavaScriptInIsolatedWorld(
      1001,
      [{code:observationScript}]
    );

  if(contents.isDestroyed()||
     !contents.debugger.isAttached()||
     contents.getURL()!==url)
    return null;

  const after=evidence(
    adapter,
    digest
  );

  if(!sameDocument(before,after))
    return null;

  if(observed?.origin!==origin||
     observed.readyState!=='complete'||
     observed.secureContext!==true||
     observed.nodeAvailable!==false||
     observed.mounted!==true||
     !Number.isSafeInteger(observed.textLength)||
     observed.textLength<30||
     !Number.isSafeInteger(observed.interactive)||
     observed.interactive<1)
    return null;

  return {
    ...after,
    digest,
    url
  };
}

async function bounded(operation,ms){
  let timer;

  try{
    return await Promise.race([
      Promise.resolve().then(operation),

      new Promise(resolve=>{
        timer=setTimeout(
          ()=>resolve(null),
          ms
        );
      })
    ]);
  }finally{
    clearTimeout(timer);
  }
}

async function waitForHealth({
  contents,
  adapter,
  digest,
  origin,
  timeoutMs=10000,
  intervalMs=200,
  stableSamples=3,
  signal
}){
  if(typeof digest!=='string'||
     !/^[a-f0-9]{64}$/.test(digest)||
     !Number.isSafeInteger(timeoutMs)||
     timeoutMs<1||
     timeoutMs>30000||
     !Number.isSafeInteger(intervalMs)||
     intervalMs<1||
     !Number.isSafeInteger(stableSamples)||
     stableSamples<2||
     stableSamples>10)
    throw new Error('Invalid dashboard health configuration');

  if(adapter.digest!==digest)
    return null;

  const deadline=Date.now()+timeoutMs;

  let previous=null;
  let consecutive=0;

  while(Date.now()<deadline){
    signal?.throwIfAborted();

    if(contents.isDestroyed()||
       !contents.debugger.isAttached())
      return null;

    let sample=null;

    try{
      sample=await bounded(
        ()=>observe({
          contents,
          adapter,
          digest,
          origin
        }),

        Math.max(
          1,
          Math.min(
            2000,
            deadline-Date.now()
          )
        )
      );
    }catch{
      return null;
    }

    signal?.throwIfAborted();

    if(Date.now()>=deadline)
      return null;

    if(sample){
      if(sameDocument(previous,sample)&&
         previous.url===sample.url)
        consecutive++;
      else
        consecutive=1;

      previous=sample;

      if(consecutive>=stableSamples){
        if(contents.isDestroyed()||
           !contents.debugger.isAttached()||
           contents.getURL()!==sample.url||
           !sameDocument(
             sample,
             evidence(adapter,digest)
           ))
          return null;

        return Object.freeze({
          ...sample,
          stableSamples:consecutive
        });
      }
    }else{
      previous=null;
      consecutive=0;
    }

    await new Promise(resolve=>
      setTimeout(
        resolve,
        Math.min(
          intervalMs,
          Math.max(
            1,
            deadline-Date.now()
          )
        )
      )
    );
  }

  return null;
}

// Production cannot specify an alternate origin.
export function waitForDashboardHealth(options){
  return waitForHealth({
    ...options,
    origin:issuer
  });
}

// Restricted acceptance-only entry point.
export function waitForLoopbackHealthForTest({
  origin,
  ...options
}){
  const url=new URL(origin);

  if(url.protocol!=='http:'||
     url.hostname!=='127.0.0.1'||
     !url.port||
     url.origin!==origin||
     url.username||
     url.password)
    throw new Error(
      'Invalid loopback health fixture origin'
    );

  return waitForHealth({
    ...options,
    origin
  });
}

// Revalidate previously obtained evidence immediately
// before requesting persistent trial confirmation.
function healthCurrent({
  contents,
  adapter,
  health,
  digest,
  origin
}){
  if(!health||
     health.digest!==digest||
     contents.isDestroyed()||
     !contents.debugger.isAttached())
    return false;

  if(contents.getURL()!==health.url||
     !safeURL(health.url,origin))
    return false;

  return sameDocument(
    health,
    evidence(adapter,digest)
  );
}


export function isDashboardHealthCurrent(options){
  return healthCurrent({
    ...options,
    origin:issuer
  });
}

export function isLoopbackHealthCurrentForTest({
  origin,
  ...options
}){
  const url=new URL(origin);

  if(url.protocol!=='http:'||
     url.hostname!=='127.0.0.1'||
     !url.port||
     url.origin!==origin||
     url.username||
     url.password)
    throw new Error('Invalid loopback health fixture origin');

  return healthCurrent({
    ...options,
    origin
  });
}
