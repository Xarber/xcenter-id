// SPDX-License-Identifier: AGPL-3.0-only

import {dirname} from 'node:path';

import {
  compatibleBundle
} from './web-bundle.mjs';

import {
  selectLocalBundle
} from './web-bundle-selection.mjs';

import {
  createBundleStore
} from './web-bundle-store.mjs';

import {
  createBundleTransport
} from './web-bundle-transport.mjs';

import {
  desktopDashboardProtocol,
  inspectPackagedDashboard
} from './web-bundle-packaged.mjs';

// This controller belongs exclusively to the trusted
// Electron main process. It must not be exposed as an
// unrestricted renderer IPC interface.

export function createDashboardRuntime({
  root,
  packagedRoot,
  expectedVersion,
  publicKey,
  fetchImpl=globalThis.fetch
}){
  let started=false;
  let store=null;
  let transport=null;
  let runtime=null;
  let baseline=null;
  let selected=null;
  let trial=null;
  let lastDownloaded=null;
  let lastReason='Not initialized';

  let operations=Promise.resolve();

  function exclusive(operation){
    const result=operations.then(operation);
    operations=result.catch(()=>{});

    return result;
  }

  async function inspectCached(candidate,source='active'){
    if(!candidate)return null;

    const verified=await inspectPackagedDashboard({
      root:dirname(candidate.directory),
      publicKey,
      runtime,
      expectedDigest:candidate.digest
    });

    return Object.freeze({
      ...verified,
      source
    });
  }

  async function packaged(){
    if(!packagedRoot)return null;

    return inspectPackagedDashboard({
      root:packagedRoot,
      expectedVersion,
      publicKey
    });
  }

  function result(mode,reason,candidate=null,extra={}){
    lastReason=reason;

    return Object.freeze({
      mode,
      reason,
      candidate,
      ...extra
    });
  }

  async function verifyBackend(signal){
    const compatibility=await transport.readCompatibility({
      signal
    });

    if(compatibility.apiProtocol!==runtime.apiProtocol)
      throw new Error('Backend compatibility changed');
  }

  return Object.freeze({
    diagnostics(){
      return exclusive(async()=>{
        let embedded=null;

        try{
          const candidate=await packaged();

          if(candidate){
            embedded={
              digest:candidate.digest,
              revision:candidate.manifest.revision,
              version:candidate.manifest.version,
              sequence:candidate.manifest.sequence,
              source:candidate.source,
              verified:true
            };
          }
        }catch{}

        // A hosted fallback can still have a local
        // cache worth inspecting. This store instance
        // only performs the read-only diagnostic call.

        const diagnosticStore=store??createBundleStore({
          root,
          publicKey,
          runtime:null
        });

        let cached=null;
        let cacheUnavailable=false;

        try{
          cached=await diagnosticStore.diagnosticSnapshot(
            lastDownloaded
          );
        }catch{
          cacheUnavailable=true;
        }

        return {
          embedded,
          cached,
          cacheUnavailable,
          lastReason
        };
      });
    },

    // A check while the app is running may stage a signed bundle. It may
    // never replace the active renderer, confirm a trial or change rollback.
    checkForUpdate({signal,download=false,expectedDigest=null}={}){
      return exclusive(async()=>{
        signal?.throwIfAborted();
        if(!started||!selected||!transport||!store||trial||
          lastReason==='local-release-conflict'||lastReason==='cache-maintenance-failed')
          return {action:'unavailable'};
        if(download&&!/^[a-f0-9]{64}$/.test(expectedDigest??''))
          throw new Error('Choose a verified dashboard update first');
        await verifyBackend(signal);
        const update=await transport.stageUpdate({
          store,local:selected,signal,previewOnly:!download,expectedDigest
        });
        const state=await store.state();
        const digest=update.digest??update.candidate?.digest;
        if(digest&&state.highWater?.digest===digest&&state.active!==digest)
          return {action:'keep-local',reason:'previously-attempted-release'};
        if(update.action!=='staged')return update;
        const reader=await inspectCached(update.candidate,'cached');
        await verifyBackend(signal);
        signal?.throwIfAborted();
        lastDownloaded=reader.digest;
        return {action:'staged',version:reader.manifest.version,digest:reader.digest};
      });
    },

    prepareStartup({
      signal,
      checkUpdates=true,
      expectedDigest=null
    }={}){
      return exclusive(async()=>{
        if(started)
          throw new Error('Dashboard startup already prepared');

        started=true;

        signal?.throwIfAborted();

        let initial=null;

        try{
          initial=await packaged();
        }catch{
          // Corrupt or untrusted packaged assets
          // never become a usable local candidate.
        }

        const probe=createBundleTransport({
          publicKey,
          runtime:{
            desktopProtocol:desktopDashboardProtocol
          },
          fetchImpl
        });

        let compatibility;

        try{
          // A connected interface does not guarantee a route to the issuer.
          // Bound only discovery. Asset downloads retain their own budget.
          const deadline=AbortSignal.timeout(5000);
          compatibility=await probe.readCompatibility({
            signal:signal?AbortSignal.any([signal,deadline]):deadline
          });
        }catch{
          signal?.throwIfAborted();

          // An unavailable endpoint is not proof of
          // offline status or backend compatibility.
          //
          // The caller may enter strictly offline rendering. It must
          // never attach live API access to this candidate.
          // Do not activate it against the live API.
          return result(
            'hosted',
            'compatibility-unavailable',
            null,
            {
              offlineCandidate:initial,
              backendVerified:false
            }
          );
        }

        runtime=Object.freeze({
          desktopProtocol:desktopDashboardProtocol,
          apiProtocol:compatibility.apiProtocol
        });

        store=createBundleStore({
          root,
          publicKey,
          runtime
        });

        transport=createBundleTransport({
          publicKey,
          runtime,
          fetchImpl
        });

        let recovery;

        try{
          recovery=await store.recoverStartup();
        }catch{
          // Do not discard malformed persistent state
          // or bypass its downgrade protection.
          return result(
            'hosted',
            'persistent-state-unavailable',
            null,
            {backendVerified:true}
          );
        }

        let active=null;

        try{
          active=await inspectCached(
            recovery.selected
          );
        }catch{
          // The cached candidate must pass the same
          // per-read verification used by packaged assets.
        }

        const candidates=[initial,active]
          .filter(Boolean);

        const selection=selectLocalBundle(
          candidates,
          runtime
        );

        baseline=selection.selected;
        selected=baseline;

        function fallback(reason){
          return result(
            selected?'local':'hosted',
            reason,
            selected,
            {
              backendVerified:true,
              trial:false,
              recoveredTrial:recovery.recoveredTrial
            }
          );
        }

        // Do not resolve ambiguous equal identities by
        // downloading or automatically switching bundles.
        if(selection.conflict)
          return fallback('local-release-conflict');

        try{
          await store.maintain();
        }catch{
          return fallback('cache-maintenance-failed');
        }

        if(!checkUpdates)
          return fallback('updates-disabled');

        let update;

        try{
          update=await transport.stageUpdate({
            store,
            local:baseline,
            expectedDigest,
            signal
          });
        }catch{
          signal?.throwIfAborted();

          return fallback('update-unavailable');
        }

        if(update.action!=='staged')
          return fallback(update.reason);

        const incoming=update.candidate;
        lastDownloaded=incoming.digest;

        const state=await store.state();

        // Avoid automatically retrying the same
        // unsuccessful or abandoned trial forever.
        //
        // A later signed release identity can proceed.
        // Explicit repair/retry is a separate operation.
        if(state.highWater?.digest===incoming.digest&&
           state.active!==incoming.digest)
          return fallback('previously-attempted-release');

        try{
          const candidate=await inspectCached(
            incoming,
            'cached'
          );

          // The backend may have changed while the
          // bundle was being downloaded.
          try{
            await verifyBackend(signal);
          }catch{
            signal?.throwIfAborted();

            selected=null;
            baseline=null;

            return result(
              'hosted',
              'compatibility-changed',
              null,
              {
                backendVerified:false,
                trial:false
              }
            );
          }

          signal?.throwIfAborted();

          await store.beginTrial(candidate.digest);

          trial=candidate;
          selected=candidate;

          return result(
            'local',
            'update-trial',
            candidate,
            {
              backendVerified:true,
              trial:true,
              recoveredTrial:recovery.recoveredTrial
            }
          );
        }catch{
          signal?.throwIfAborted();

          return fallback('trial-unavailable');
        }
      });
    },

    // Call only after a genuine main-process health
    // assessment. A renderer-provided boolean alone
    // is not sufficient proof of successful startup.
    confirmTrial(digest,{
      signal,
      assertHealthy
    }={}){
      return exclusive(async()=>{
        if(!trial||trial.digest!==digest)
          throw new Error('Runtime trial identity mismatch');

        await verifyBackend(signal);

        signal?.throwIfAborted();

        // Backend revalidation is asynchronous.
        // Recheck the live document after it completes.
        if(assertHealthy!==undefined){
          if(typeof assertHealthy!=='function'||
             assertHealthy()!==true)
            throw new Error(
              'Dashboard trial health is no longer current'
            );
        }

        signal?.throwIfAborted();

        const candidate=await store.confirmTrial(
          digest,
          {
            beforeCommit(){
              signal?.throwIfAborted();

              if(assertHealthy!==undefined&&
                 assertHealthy()!==true)
                return false;

              return true;
            }
          }
        );

        // Preserve the reader bound to the exact
        // previously inspected signed release.
        selected=Object.freeze({
          ...trial,
          source:'active'
        });

        if(candidate.digest!==selected.digest)
          throw new Error('Confirmed release identity mismatch');

        baseline=selected;
        trial=null;

        return result(
          'local',
          'trial-confirmed',
          selected,
          {
            backendVerified:true,
            trial:false
          }
        );
      });
    },

    rejectTrial(digest){
      return exclusive(async()=>{
        if(!trial||trial.digest!==digest)
          throw new Error('Runtime trial identity mismatch');

        await store.rejectTrial(digest);

        trial=null;

        // Verify the actual fallback again before
        // returning it to the runtime caller.
        let fallback=null;

        if(baseline){
          try{
            fallback=await inspectPackagedDashboard({
              root:dirname(baseline.directory),
              publicKey,
              runtime,
              expectedDigest:baseline.digest
            });

            fallback=Object.freeze({
              ...fallback,
              source:baseline.source
            });
          }catch{
            fallback=null;
          }
        }

        let backendVerified=false;

        try{
          await verifyBackend();
          backendVerified=true;
        }catch{
          // A fallback compatible with the earlier
          // API is not necessarily compatible now.
        }

        selected=backendVerified?fallback:null;
        baseline=selected;

        return result(
          selected?'local':'hosted',
          'trial-rejected',
          selected,
          {
            backendVerified,
            trial:false
          }
        );
      });
    }
  });
}
