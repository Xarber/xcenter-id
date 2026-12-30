// SPDX-License-Identifier: AGPL-3.0-only

import {createPublicKey} from 'node:crypto';

import {
  createDashboardRuntime
} from './web-bundle-runtime.mjs';

import {
  prepareDashboardSession
} from './web-bundle-session.mjs';

export async function prepareDesktopDashboard({
  packaged,
  trust,
  root,
  packagedRoot,
  expectedVersion,
  accountSession,
  signal,
  onRuntime=()=>{},
  onCompatibilityUnavailable=()=>{},
  automaticDownload=true,
  requestedUpdate=null,
  createRuntime=createDashboardRuntime,
  prepareSession=prepareDashboardSession
}){
  // Development builds and builds without explicit
  // trust configuration retain existing hosted behavior.
  if(packaged!==true||
     trust?.enabled!==true||
     typeof trust.publicKey!=='string'||
     !trust.publicKey)
    return null;

  let runtime;
  let pendingTrial=null;

  try{
    signal?.throwIfAborted();

    const publicKey=createPublicKey(
      trust.publicKey
    );

    if(publicKey.asymmetricKeyType!=='ed25519')
      return null;

    runtime=createRuntime({
      root,
      packagedRoot,
      expectedVersion,
      publicKey
    });

    onRuntime(runtime);

    const updatesEnabled=
      trust.updatesEnabled===true;

    const result=await runtime.prepareStartup({
      signal,
      checkUpdates:updatesEnabled&&(automaticDownload||Boolean(requestedUpdate)),
      expectedDigest:requestedUpdate
    });

    if(result.trial===true&&result.candidate)
      pendingTrial=result.candidate.digest;

    signal?.throwIfAborted();

    if(result.mode==='hosted'&&result.reason==='compatibility-unavailable'&&
       result.backendVerified===false&&!result.trial){
      onCompatibilityUnavailable();
      return null;
    }

    if(result.mode!=='local'||
       result.backendVerified!==true||
       ![true,false].includes(result.trial)||
       (result.trial&&!updatesEnabled)||
       !result.candidate)
      throw new Error(
        'No eligible verified local dashboard'
      );

    // No browser renderer has been created yet.
    await prepareSession(accountSession);

    signal?.throwIfAborted();

    return Object.freeze({
      candidate:result.candidate,
      trial:result.trial,
      runtime
    });
  }catch{
    if(runtime&&pendingTrial){
      try{
        await runtime.rejectTrial(pendingTrial);
      }catch{
        // Persistent startup recovery will discard
        // any unconfirmed trial on the next launch.
      }
    }

    // Do not disable browser security or accept
    // unverifiable local content to improve startup.
    return null;
  }
}
