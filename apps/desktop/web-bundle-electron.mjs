// SPDX-License-Identifier: AGPL-3.0-only

import {issuer} from './navigation.mjs';

import {
  createDashboardResponder
} from './web-bundle-serving.mjs';

function normalizeRequest(request){
  const headers=request.headers;

  const mode=headers.get('sec-fetch-mode')||
    request.mode;

  const destination=headers.get('sec-fetch-dest')||
    request.destination;

  const headerReferrer=headers.get('referer');

  const referrer=headerReferrer||
    request.referrer||
    '';

  return {
    url:request.url,
    method:request.method,
    mode,
    destination,
    referrer,
    headers
  };
}

export function forwardElectronRequest(
  accountSession,
  request
){
  // Keep the original request and the same session.
  // Never send account traffic through Node fetch or
  // a newly created unauthenticated Electron session.
  return accountSession.fetch(request,{
    bypassCustomProtocolHandlers:true
  });
}

export async function isolateDashboardCaches(
  accountSession
){
  // Must run before creating a live dashboard window.
  // Do not clear cookies, localStorage or IndexedDB.
  await accountSession.clearStorageData({
    origin:issuer,
    storages:[
      'serviceworkers',
      'cachestorage'
    ]
  });

  await accountSession.clearCache();
}

export function createElectronDashboardHandler({
  accountSession,
  candidate,
  forward=request=>forwardElectronRequest(
    accountSession,request
  )
}){
  const responder=createDashboardResponder({
    candidate
  });

  function localDocumentReferrer(value){
    if(!value)return false;

    const decision=responder.classify({
      url:value,
      method:'GET',
      mode:'navigate',
      destination:'document',
      referrer:'',
      headers:new Headers()
    });

    return decision.kind==='local'&&
      decision.asset==='index.html';
  }

  function localAssetReferrer(value){
    if(!value)return false;

    const decision=responder.classify({
      url:value,
      method:'GET',
      mode:'cors',
      destination:'empty',
      referrer:'',
      headers:new Headers()
    });

    return decision.kind==='local'&&
      decision.asset!=='index.html';
  }

  return async function handle(request){
    const normalized=normalizeRequest(request);

    let url;

    try{
      url=new URL(request.url);
    }catch{
      return forward(request);
    }

    if(url.origin!==issuer)
      return forward(request);

    const decision=responder.classify(normalized);

    if(decision.kind==='network')
      return forward(request);

    // Refuse to treat requests initiated by a foreign
    // renderer origin as local dashboard resources.
    if(request.initiatorOrigin!==undefined&&
       request.initiatorOrigin!==issuer&&
       decision.kind!=='blocked-worker')
      return forward(request);

    // A hosted authentication page must not receive
    // a local asset merely because its filename also
    // happens to exist in the packaged manifest.
    if(decision.kind==='local'&&
       decision.asset!=='index.html'&&
       !localDocumentReferrer(normalized.referrer)&&
       !localAssetReferrer(normalized.referrer))
      return forward(request);

    const response=await responder.respond(
      normalized
    );

    return response??forward(request);
  };
}

export async function installElectronDashboard({
  accountSession,
  candidate,
  forward
}){
  // This method is intended exclusively for trusted
  // main-process startup, before any dashboard exists.
  //
  // Callers must ensure that no live document, upload,
  // editor or existing protocol handler is affected.

  const handler=createElectronDashboardHandler({
    accountSession,
    candidate,
    forward
  });

  await isolateDashboardCaches(
    accountSession
  );

  accountSession.protocol.handle(
    'https',
    handler
  );

  let installed=true;

  return Object.freeze({
    digest:candidate.digest,

    dispose(){
      if(!installed)return;

      accountSession.protocol.unhandle('https');

      installed=false;
    }
  });
}
