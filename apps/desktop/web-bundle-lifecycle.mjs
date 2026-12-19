// SPDX-License-Identifier: AGPL-3.0-only

const terminalCommands=new Set([
  'Fetch.continueRequest',
  'Fetch.fulfillRequest',
  'Fetch.failRequest'
]);

export function createInterceptionLifecycle({
  debug,
  contents,
  handle,
  onInvalidate,
  onFatal,
  timeoutMs=15000,
  maxPending=128
}){
  if(typeof handle!=='function'||
     typeof onInvalidate!=='function'||
     typeof onFatal!=='function'||
     !Number.isSafeInteger(timeoutMs)||
     timeoutMs<1||
     !Number.isSafeInteger(maxPending)||
     maxPending<1)
    throw new Error('Invalid interception lifecycle');

  let state='active';
  let reason=null;

  const pending=new Map();

  let canceledImageFulfillments=0;

  function removeListeners(){
    debug.removeListener('detach',detached);

    contents.removeListener(
      'render-process-gone',
      crashed
    );

    contents.removeListener(
      'destroyed',
      destroyed
    );
  }

  function invalidate(){
    for(const entry of pending.values())
      clearTimeout(entry.timer);

    pending.clear();

    removeListeners();

    onInvalidate();
  }

  function fatal(value){
    if(state!=='active')return;

    state='failed';
    reason=value;

    try{
      invalidate();
    }finally{
      onFatal(reason);
    }
  }

  function detached(){
    fatal('debugger-detached');
  }

  function crashed(){
    fatal('renderer-process-gone');
  }

  function destroyed(){
    fatal('renderer-destroyed');
  }

  debug.on('detach',detached);

  contents.on(
    'render-process-gone',
    crashed
  );

  contents.on(
    'destroyed',
    destroyed
  );

  // A cancellation must be reported independently
  // by Chromium's Network domain, and must identify
  // exactly one currently pending Image request.
  //
  // URL equality is never sufficient evidence.

  function noteNetworkFailure(event){
    if(state!=='active'||
       event?.canceled!==true||
       event.errorText!=='net::ERR_ABORTED'||
       event.type!=='Image'||
       typeof event.requestId!=='string'||
       !event.requestId||
       event.blockedReason||
       event.corsErrorStatus)
      return false;

    const matches=[...pending.values()].filter(
      entry=>entry.networkId===event.requestId
    );

    if(matches.length!==1)
      return false;

    const entry=matches[0];

    if(entry.resourceType!=='Image'||
       entry.method!=='GET'||
       entry.redirected)
      return false;

    entry.browserCanceled=true;

    return true;
  }

  async function send(
    command,
    parameters,
    {allowCanceledImage=false}={}
  ){
    if(!terminalCommands.has(command))
      throw new Error('Unsupported interception command');

    const entry=pending.get(
      parameters?.requestId
    );

    if(state!=='active'||
       !entry||
       entry.responded)
      throw new Error('Inactive or already settled request');

    // Never attempt another terminal command after
    // sending one, even if its acknowledgement fails.
    entry.responded=true;

    try{
      return await debug.sendCommand(
        command,
        parameters
      );
    }catch(error){

      // A verified, locally fulfilled image may have
      // been canceled by Chromium while its signed
      // bytes were being read.
      //
      // Only accept the exact stale interception
      // acknowledgement with independent cancellation
      // evidence for this pending request.
      //
      // Do not retry the command, continue the request,
      // serve hosted bytes, or claim successful delivery.

      const message=String(error?.message??'');

      if(state==='active'&&
         pending.get(parameters.requestId)===entry&&
         command==='Fetch.fulfillRequest'&&
         allowCanceledImage===true&&
         entry.browserCanceled===true&&
         entry.resourceType==='Image'&&
         entry.method==='GET'&&
         !entry.redirected&&
         parameters.responseCode===200&&
         (message==='Invalid InterceptionId'||
          message==='Invalid InterceptionId.')){

        canceledImageFulfillments++;

        return false;
      }

      throw error;
    }
  }

  async function dispatch(event){
    if(state!=='active')return false;

    const id=event?.requestId;

    if(typeof id!=='string'||
       !id||
       id.length>256||
       pending.has(id)){
      fatal('invalid-or-duplicate-request');

      return false;
    }

    if(pending.size>=maxPending){
      fatal('interception-capacity-exceeded');

      return false;
    }

    const entry={
      responded:false,
      browserCanceled:false,

      networkId:
        typeof event.networkId==='string'&&
        event.networkId
          ?event.networkId
          :null,

      resourceType:event.resourceType,

      method:event.request?.method,

      redirected:!!event.redirectedRequestId,

      timer:setTimeout(()=>{
        fatal('interception-timeout');
      },timeoutMs)
    };

    pending.set(id,entry);

    try{
      await handle(event);

      if(state!=='active')
        return false;

      if(!entry.responded){
        fatal('request-not-settled');

        return false;
      }

      return true;
    }catch{
      fatal('interception-handler-failed');

      return false;
    }finally{
      clearTimeout(entry.timer);

      if(pending.get(id)===entry)
        pending.delete(id);
    }
  }

  return Object.freeze({
    dispatch,
    send,
    fatal,
    noteNetworkFailure,

    snapshot(){
      return Object.freeze({
        state,
        reason,
        pending:pending.size,
        canceledImageFulfillments
      });
    },

    close(){
      if(state!=='active')return;

      if(pending.size!==0){
        fatal('shutdown-with-pending-requests');

        return;
      }

      state='closed';

      invalidate();
    }
  });
}
