// SPDX-License-Identifier: AGPL-3.0-only

import {issuer} from './navigation.mjs';

async function prepare(accountSession,origin){
  // Never clear account cookies, localStorage,
  // IndexedDB or other persistent account data.
  await accountSession.clearStorageData({
    origin,
    storages:[
      'serviceworkers',
      'cachestorage'
    ]
  });

  // Electron's HTTP cache clearing is session-wide.
  await accountSession.clearCache();
}

function blocksWorker(value,origin){
  if(typeof value!=='string')
    return false;

  try{
    const url=new URL(value);

    return url.origin===origin&&
      url.pathname==='/service-worker.js';
  }catch{
    return false;
  }
}

function validateLoopback(origin){
  const url=new URL(origin);

  if(url.protocol!=='http:'||
     url.hostname!=='127.0.0.1'||
     !url.port||
     url.origin!==origin||
     url.username||
     url.password)
    throw new Error('Invalid loopback fixture origin');

  return origin;
}

// Production entry points have a fixed origin.

export function prepareDashboardSession(accountSession){
  return prepare(accountSession,issuer);
}

export function shouldBlockDashboardWorker(url){
  return blocksWorker(url,issuer);
}

// Compose the worker decision into the existing
// account-session request policy. Do not register
// an independent competing webRequest listener.

export function prepareLoopbackSessionForTest(
  accountSession,
  origin
){
  return prepare(
    accountSession,
    validateLoopback(origin)
  );
}

export function shouldBlockLoopbackWorkerForTest(
  value,
  origin
){
  return blocksWorker(
    value,
    validateLoopback(origin)
  );
}
