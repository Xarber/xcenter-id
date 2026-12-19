// SPDX-License-Identifier: AGPL-3.0-only

import {
  startPreparedDashboardWindow
} from './web-bundle-window.mjs';

import {
  waitForDashboardHealth,
  isDashboardHealthCurrent
} from './web-bundle-health.mjs';

export async function startDashboardWithTrial({
  prepared,
  hidden=false,
  url,
  createWindow,
  install,
  isQuitting,
  canReplace,
  onRecoveryState,
  onDiagnostic=()=>{},

  // Test dependencies belong exclusively to the
  // main process, never to renderer IPC.
  startWindow=startPreparedDashboardWindow,
  waitForHealth=waitForDashboardHealth,
  healthIsCurrent=isDashboardHealthCurrent
}){
  const windowOptions={
    hidden,
    url,
    createWindow,
    install,
    isQuitting,
    canReplace,
    onRecoveryState,
    onDiagnostic
  };

  if(prepared.trial!==true)
    return startWindow({
      ...windowOptions,
      candidate:prepared.candidate
    });

  const {runtime,candidate}=prepared;

  const digest=candidate.digest;

  let confirmed=false;
  let deferredRecovery=null;
  let holdingRecovery=true;

  // Keep the application alive while rejecting a
  // trial and selecting the verified fallback.
  onRecoveryState(true);

  function trialWindowFactory(options){
    if(!options.deferLoad&&!confirmed){
      // A failed trial must first be rejected.
      // The window controller has already destroyed
      // its affected renderer before reaching here.
      deferredRecovery={
        hidden:options.hidden
      };

      return null;
    }

    return createWindow(options);
  }

  try{
    const target=await startWindow({
      ...windowOptions,

      candidate,

      createWindow:trialWindowFactory,

      onRecoveryState(active){
        if(!holdingRecovery)
          onRecoveryState(active);
      },

      async beforeShow({
        target,
        adapter,
        isCurrent
      }){
        if(!adapter||!isCurrent())
          throw new Error('Trial renderer unavailable');

        const contents=target.webContents;

        const health=await waitForHealth({
          contents,
          adapter,
          digest,
          signal:AbortSignal.timeout(12000)
        });

        const assertHealthy=()=>
          !isQuitting()&&
          isCurrent()&&
          healthIsCurrent({
            contents,
            adapter,
            digest,
            health
          });

        if(!health||!assertHealthy()){
          const snapshot=adapter.snapshot();

          // Only structural health information.
          // No URLs, document content, or account data.

          onDiagnostic({
            stage:'validate-dashboard',
            event:'health-refused',
            evidence:{
              lifecycle:snapshot.lifecycle.state,
              lifecyclePending:snapshot.lifecycle.pending,
              ownership:snapshot.ownership.mode,
              hasLoader:!!snapshot.ownership.loaderId,
              ownershipClosed:snapshot.ownership.closed,
              correlationPending:snapshot.correlation.pending,
              correlationClosed:snapshot.correlation.closed,
              verifiedScripts:snapshot.health.verifiedScripts,
              blockedResources:snapshot.health.blockedResources,
              healthySample:!!health
            }
          });

          throw new Error('Dashboard trial unhealthy');
        }

        const result=await runtime.confirmTrial(
          digest,
          {
            signal:AbortSignal.timeout(8000),
            assertHealthy
          }
        );

        if(result.mode!=='local'||
           result.trial!==false||
           result.backendVerified!==true||
           result.candidate?.digest!==digest)
          throw new Error(
            'Unexpected trial confirmation result'
          );

        confirmed=true;

        if(!isCurrent()||isQuitting())
          throw new Error(
            'Renderer lost after trial confirmation'
          );
      }
    });

    if(confirmed&&target)
      return target;

    let fallback=null;

    if(!confirmed){
      try{
        fallback=await runtime.rejectTrial(digest);
      }catch{
        // A failed rejection is not permission
        // to use an unverified local fallback.
      }
    }

    // No replacement after intentional closure,
    // application shutdown or stale-window failure.
    if(!deferredRecovery||isQuitting())
      return null;

    // Release the interception recovery hold.
    // The fallback controller will manage its own
    // window replacement from this point onward.
    const options={
      ...windowOptions,
      hidden:deferredRecovery.hidden
    };

    if(!confirmed&&
       fallback?.mode==='local'&&
       fallback.backendVerified===true&&
       fallback.trial===false&&
       fallback.candidate&&
       fallback.candidate.digest!==digest){

      return await startWindow({
        ...options,
        candidate:fallback.candidate,

        // Keep the outer recovery hold until
        // fallback startup has completed.
        onRecoveryState(active){
          if(!holdingRecovery)
            onRecoveryState(active);
        }
      });
    }

    // No compatible known-good candidate exists.
    createWindow({
      hidden:deferredRecovery.hidden
    });

    return null;
  }finally{
    holdingRecovery=false;

    onRecoveryState(false);
  }
}
