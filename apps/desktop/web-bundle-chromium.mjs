// SPDX-License-Identifier: AGPL-3.0-only

import {issuer} from './navigation.mjs';

import {
  createDashboardResponder
} from './web-bundle-serving.mjs';

import {
  createRequestCorrelation
} from './web-bundle-correlation.mjs';

import {
  createDocumentOwnership
} from './web-bundle-document.mjs';

import {
  createInterceptionLifecycle
} from './web-bundle-lifecycle.mjs';

function reservedAssetNamespace(path){
  return path.startsWith('/assets/')||
    path.startsWith('/_expo/')||
    path==='/manifest.webmanifest'||
    path.startsWith('/authnjs-');
}

function needsCorrelation({
  url,
  resourceType,
  frameId,
  origin,
  mainFrameId
}){
  return url.origin===origin&&
    frameId===mainFrameId&&
    (
      resourceType==='Document'||
      reservedAssetNamespace(url.pathname)
    );
}

async function install({
  contents,
  destroy,
  candidate,
  origin,
  normalizeURL,
  diagnostics=false
}){
  if(typeof destroy!=='function')
    throw new Error('Missing renderer destruction callback');

  const responder=createDashboardResponder({
    candidate
  });

  const debug=contents.debugger;

  if(debug.isAttached())
    throw new Error('Existing debugger attachment');

  const correlation=createRequestCorrelation();

  const correlatedRequests=[];
  const paused=[];
  const blockedRequests=[];
  const served=[];
  const ownershipDecisions=[];
  const errors=[];

  function record(collection,value){
    if(diagnostics&&collection.length<512)
      collection.push(value);
  }

  let ownership;
  let lifecycle;
  let mainFrameId;
  let navigationEpoch=0;
  let documentToken=null;

  // Main-process health evidence, independent of
  // optional fixture request trace collection.
  let verifiedScripts=0;
  let blockedResources=0;

  let disposed=false;

  function invalidate(){
    navigationEpoch++;

    documentToken=null;

    ownership?.close();
    correlation.close();

    debug.removeListener('message',onMessage);
  }

  async function handle(event){
    const {
      requestId,
      request,
      resourceType,
      frameId
    }=event;

    const url=new URL(request.url);

    // Non-dashboard traffic is not permitted to
    // consume document-correlation capacity.
    if(!needsCorrelation({
      url,
      resourceType,
      frameId,
      origin,
      mainFrameId
    })){
      await lifecycle.send(
        'Fetch.continueRequest',
        {requestId}
      );

      return;
    }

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

      verifiedScripts=0;
      blockedResources=0;
    }

    const match=await correlation.wait(event);

    if(!match)
      throw new Error(
        'Cannot establish intercepted request ownership'
      );

    record(correlatedRequests,{
      path:url.pathname,
      resourceType,
      networkId:match.networkId,
      loaderId:match.loaderId,
      frameId:match.frameId,
      fetchRequestId:match.fetchRequestId,
      redirected:match.redirected
    });

    record(paused,{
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
      blockedResources++;

      record(blockedRequests,{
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

    async function fulfill(
      response,
      body,
      {allowCanceledImage=false}={}
    ){
      const acknowledged=await lifecycle.send(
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
        },
        {allowCanceledImage}
      );

      if(acknowledged===false)
        return false;

      record(served,{
        path:url.pathname,
        resourceType,
        status:response.status
      });

      return true;
    }

    if(url.origin!==origin||
       frameId!==mainFrameId)
      return proceed();

    // Production preserves the original HTTPS URL.
    // Only the isolated test entry point supplies mapping.
    const normalized={
      url:normalizeURL(request.url),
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

        record(ownershipDecisions,{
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

        record(ownershipDecisions,{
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

    const mode=ownership.resource(match);

    if(mode==='network')
      return proceed();

    if(mode!=='local')
      return block('ambiguous-document-ownership');

    // Do not mix hosted and signed local bytes through
    // an unexpected request type in a reserved namespace.
    if(!staticResource)
      return block('unexpected-local-asset-request-type');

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

    // All ownership, signed inventory and byte
    // integrity checks above must already have passed.
    //
    // The cancellation exception applies exclusively
    // to non-redirected signed Image GET requests.

    const delivered=await fulfill(
      response,
      body,
      {
        allowCanceledImage:
          resourceType==='Image'&&
          request.method==='GET'&&
          match.redirected===false
      }
    );

    if(!delivered)return;

    // Count only successfully fulfilled signed
    // scripts belonging to the current document.
    if(resourceType==='Script'&&
       ownership.isCurrent(token)&&
       ownership.resource(match)==='local')
      verifiedScripts++;
  }



  function onMessage(
    _event,
    method,
    params,
    sessionId
  ){
    // No child debugger sessions are attached by
    // this adapter. Never combine target identities.
    if(sessionId)return;

    if(lifecycle?.snapshot().state!=='active')
      return;

    try{
      if(method==='Network.requestWillBeSent'){
        if(needsCorrelation({
          url:new URL(params.request.url),
          resourceType:params.type,
          frameId:params.frameId,
          origin,
          mainFrameId
        }))
          correlation.record(params);

        if(correlation.snapshot().closed)
          lifecycle.fatal('correlation-capacity-exceeded');

        return;
      }

      if(method==='Network.loadingFinished'||
         method==='Network.loadingFailed'){
        if(method==='Network.loadingFailed')
          lifecycle.noteNetworkFailure(params);

        correlation.finish(params.requestId);

        return;
      }

      if(method==='Page.frameNavigated'){
        const frame=params.frame;

        if(frame.parentId)return;

        // A main-frame replacement or unexpected
        // document commit must not reuse old ownership.
        if(frame.id!==mainFrameId){
          lifecycle.fatal('unexpected-main-frame');
          return;
        }

        const state=ownership.snapshot();

        if(state.loaderId!==frame.loaderId||
           !['local','hosted'].includes(state.mode)){
          lifecycle.fatal('unexpected-document-commit');
        }

        return;
      }

      if(method==='Fetch.requestPaused')
        void lifecycle.dispatch(params);
    }catch{
      lifecycle.fatal('invalid-browser-event');
    }
  }

  let attached=false;

  try{
    debug.attach('1.3');

    attached=true;

    await debug.sendCommand('Page.enable');

    const {frameTree}=await debug.sendCommand(
      'Page.getFrameTree'
    );

    mainFrameId=frameTree.frame.id;

    ownership=createDocumentOwnership({
      mainFrameId
    });

    lifecycle=createInterceptionLifecycle({
      debug,
      contents,
      handle,

      onInvalidate:invalidate,

      onFatal(reason){
        record(errors,reason);

        // Do not disable interception and continue
        // executing an already loaded local document.
        destroy(reason);
      }
    });

    debug.on('message',onMessage);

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
            resourceType:'Document',
            requestStage:'Request'
          },

          ...[
            '/assets/*',
            '/_expo/*',
            '/manifest.webmanifest*',
            '/authnjs-*'
          ].map(path=>({
            urlPattern:origin+path,
            requestStage:'Request'
          }))
        ]
      }
    );

    if(lifecycle.snapshot().state!=='active')
      throw new Error('Interception initialization failed');
  }catch(error){
    if(attached){
      lifecycle?.close();

      invalidate();

      destroy();
    }

    throw error;
  }

  return Object.freeze({
    digest:candidate.digest,

    snapshot(){
      return Object.freeze({
        lifecycle:lifecycle.snapshot(),
        ownership:ownership.snapshot(),
        correlation:correlation.snapshot(),

        health:Object.freeze({
          verifiedScripts,
          blockedResources
        })
      });
    },

    dispose(){
      if(disposed)return;

      disposed=true;

      lifecycle.close();

      // Destroy first. Never leave a local document
      // executing without its verified asset handler.
      destroy();
    },

    ...(diagnostics?{
      diagnostics:{
        served,
        blockedRequests,
        correlatedRequests,
        ownershipDecisions,
        paused,
        errors
      }
    }:{})
  });
}

// Fixed production origin. No caller-supplied URL
// mapping, origin override or diagnostic retention.
export function installChromiumDashboard({
  contents,
  destroy,
  candidate
}){
  return install({
    contents,
    destroy,
    candidate,
    origin:issuer,
    normalizeURL:value=>value
  });
}

// Isolated test entry point. Never imported by the
// production main process.
export function installLoopbackDashboardForTest({
  contents,
  destroy,
  candidate,
  origin
}){
  const url=new URL(origin);

  if(url.protocol!=='http:'||
     url.hostname!=='127.0.0.1'||
     !url.port||
     url.origin!==origin||
     url.username||
     url.password)
    throw new Error('Invalid loopback fixture origin');

  return install({
    contents,
    destroy,
    candidate,
    origin,
    diagnostics:true,

    normalizeURL(value){
      if(!value.startsWith(origin+'/'))
        throw new Error('Invalid fixture request');

      return issuer+value.slice(origin.length);
    }
  });
}
