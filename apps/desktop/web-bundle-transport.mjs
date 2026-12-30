// SPDX-License-Identifier: AGPL-3.0-only

import {setTimeout as delay} from 'node:timers/promises';

import {
  bundleLimits,
  sha256,
  validBundlePath,
  verifyBundleManifest,
  verifyBundleAsset,
  compatibleBundle
} from './web-bundle.mjs';

import {
  evaluateHostedBundle
} from './web-bundle-selection.mjs';

export const updateOrigin='https://id.xcenter.it';

const updateRoot=updateOrigin+'/desktop-bundles';

export const transportLimits=Object.freeze({
  requestTimeoutMs:20000,
  updateTimeoutMs:120000,
  maxAttempts:3,
  maxRetryDelayMs:2000
});

function validDigest(value){
  return typeof value==='string'&&
    /^[a-f0-9]{64}$/.test(value);
}

function releaseRoot(digest){
  if(!validDigest(digest))
    throw new Error('Invalid release digest');

  return updateRoot+'/releases/'+digest;
}

function assetURL(digest,path){
  if(!validBundlePath(path))
    throw new Error('Invalid release asset path');

  return releaseRoot(digest)+'/web/'+
    path.split('/').map(encodeURIComponent).join('/');
}

function combineSignals(...signals){
  return AbortSignal.any(signals.filter(Boolean));
}

function retryDelay(response,attempt){
  // Retry only explicit temporary admission failures.
  // Never retry invalid signatures, corrupted bytes,
  // authentication failures or unexpected redirects.
  if(![429,503].includes(response.status))
    return null;

  const value=response.headers.get('retry-after');

  if(value===null)
    return 250*2**attempt;

  let milliseconds;

  if(/^\d+$/.test(value)){
    milliseconds=Number(value)*1000;
  }else{
    const date=Date.parse(value);

    if(!Number.isFinite(date))
      return null;

    milliseconds=Math.max(0,date-Date.now());
  }

  if(!Number.isSafeInteger(milliseconds)||
     milliseconds<0||
     milliseconds>transportLimits.maxRetryDelayMs)
    return null;

  return milliseconds;
}

async function retrieveBytes({
  url,
  limit,
  exactSize=null,
  fetchImpl,
  signal
}){
  const target=new URL(url);

  if(target.origin!==updateOrigin||
     target.username||
     target.password||
     target.search||
     target.hash||
     !target.pathname.startsWith('/desktop-bundles/'))
    throw new Error('Untrusted bundle endpoint');

  if(!Number.isSafeInteger(limit)||
     limit<0||
     limit>bundleLimits.fileBytes)
    throw new Error('Invalid download limit');

  const requestSignal=combineSignals(
    signal,
    AbortSignal.timeout(
      transportLimits.requestTimeoutMs
    )
  );

  requestSignal.throwIfAborted();

  let response;

  for(let attempt=0;
      attempt<transportLimits.maxAttempts;
      attempt++){

    requestSignal.throwIfAborted();

    response=await fetchImpl(url,{
      method:'GET',
      redirect:'error',
      credentials:'omit',
      cache:'no-store',
      referrerPolicy:'no-referrer',
      headers:{
        accept:'application/octet-stream',
        'accept-encoding':'identity'
      },
      signal:requestSignal
    });

    // An unexpected response origin is never
    // eligible for retry.
    if(response.redirected||
       response.url!==url||
       attempt+1===transportLimits.maxAttempts)
      break;

    const wait=retryDelay(response,attempt);

    if(wait===null)
      break;

    if(response.body)
      void response.body.cancel().catch(()=>{});

    requestSignal.throwIfAborted();

    // All attempts share the original request timeout
    // and enclosing update cancellation signal.
    await delay(wait,undefined,{
      signal:requestSignal
    });
  }

  let reader;

  try{
    requestSignal.throwIfAborted();

    if(response.redirected||
       response.url!==url)
      throw new Error('Unexpected bundle response origin');

    if(response.status!==200)
      throw new Error(
        'Bundle HTTP status '+response.status
      );

    const encoding=response.headers.get(
      'content-encoding'
    );

    if(encoding&&encoding.toLowerCase()!=='identity')
      throw new Error('Unexpected bundle content encoding');

    const length=response.headers.get(
      'content-length'
    );

    if(length!==null){
      if(!/^(?:0|[1-9]\d*)$/.test(length)||
         !Number.isSafeInteger(Number(length))||
         Number(length)>limit)
        throw new Error('Bundle response exceeds size limit');

      if(exactSize!==null&&Number(length)!==exactSize)
        throw new Error('Unexpected bundle response length');
    }

    if(!response.body){
      if(length!==null&&Number(length)!==0||
         exactSize!==null&&exactSize!==0)
        throw new Error('Missing bundle response body');

      return Buffer.alloc(0);
    }

    reader=response.body.getReader();

    const chunks=[];
    let received=0;

    while(true){
      requestSignal.throwIfAborted();

      const {done,value}=await reader.read();

      requestSignal.throwIfAborted();

      if(done)break;

      if(!(value instanceof Uint8Array))
        throw new Error('Invalid binary response chunk');

      if(received+value.byteLength>limit)
        throw new Error('Bundle response exceeds size limit');

      // Copy the chunk before retaining it.
      chunks.push(Buffer.from(value));
      received+=value.byteLength;
    }

    if(length!==null&&received!==Number(length))
      throw new Error('Incomplete bundle response');

    if(exactSize!==null&&received!==exactSize)
      throw new Error('Unexpected bundle response length');

    return Buffer.concat(chunks,received);
  }catch(error){
    // Cancel oversized, redirected or otherwise invalid
    // responses without waiting for the remote server.
    if(reader)
      void reader.cancel().catch(()=>{});
    else if(response.body)
      void response.body.cancel().catch(()=>{});

    throw error;
  }finally{
    reader?.releaseLock();
  }
}

export function createBundleTransport({
  publicKey,
  runtime,
  fetchImpl=globalThis.fetch
}){
  if(typeof fetchImpl!=='function')
    throw new Error('Missing HTTPS transport');

  // Capture a stable runtime contract for this instance.
  runtime=Object.freeze({
    desktopProtocol:runtime?.desktopProtocol,
    apiProtocol:runtime?.apiProtocol
  });

  async function readManifest(signal){
    const manifestBytes=await retrieveBytes({
      url:updateRoot+'/current/manifest.json',
      limit:bundleLimits.manifestBytes,
      fetchImpl,
      signal
    });

    const digest=sha256(manifestBytes);

    // Fetch the detached signature using the exact
    // manifest digest. A concurrent deployment cannot
    // cause us to mix two different releases.
    const signature=await retrieveBytes({
      url:releaseRoot(digest)+'/manifest.sig',
      limit:64,
      exactSize:64,
      fetchImpl,
      signal
    });

    const manifest=verifyBundleManifest({
      manifestBytes,
      signature,
      publicKey
    });

    return {
      manifestBytes,
      signature,
      candidate:Object.freeze({
        source:'hosted',
        digest,
        manifest
      })
    };
  }

  return Object.freeze({
    async readCompatibility({signal}={}){
      const bytes=await retrieveBytes({
        url:updateRoot+'/compatibility.json',
        limit:4096,
        fetchImpl,
        signal
      });

      let value;

      try{
        value=JSON.parse(bytes.toString('utf8'));
      }catch{
        throw new Error('Invalid backend compatibility response');
      }

      if(!value||
         typeof value!=='object'||
         Array.isArray(value)||
         Object.keys(value).length!==2||
         !Object.hasOwn(value,'format')||
         !Object.hasOwn(value,'apiProtocol')||
         value.format!==1||
         !Number.isSafeInteger(value.apiProtocol)||
         value.apiProtocol<1||
         value.apiProtocol>65535)
        throw new Error('Invalid backend compatibility response');

      return Object.freeze({
        format:1,
        apiProtocol:value.apiProtocol
      });
    },

    async stageUpdate({
      store,
      local=null,
      previewOnly=false,
      expectedDigest=null,
      signal
    }){
      if(!store||
         typeof store.state!=='function'||
         typeof store.stage!=='function')
        throw new Error('Missing managed bundle store');

      if(local&&!compatibleBundle(local.manifest,runtime))
        throw new Error('Local baseline is incompatible');

      const updateSignal=combineSignals(
        signal,
        AbortSignal.timeout(
          transportLimits.updateTimeoutMs
        )
      );

      updateSignal.throwIfAborted();

      const state=await store.state();

      const {
        manifestBytes,
        signature,
        candidate
      }=await readManifest(updateSignal);

      const decision=evaluateHostedBundle({
        hosted:candidate,
        local,
        runtime,
        highWater:state.highWater
      });

      if(decision.action!=='download')
        return Object.freeze({
          ...decision,
          candidate:null
        });

      if(expectedDigest!==null&&candidate.digest!==expectedDigest)
        return Object.freeze({action:'keep-local',reason:'release-changed',candidate:null});

      if(previewOnly){
        const {manifest}=candidate;
        const entry=manifest.files.find(file=>file.path==='assets/xid-update.json');
        let notes=[];
        if(entry){
          if(!entry.size||entry.size>16384)throw new Error('Invalid dashboard release notes size');
          const bytes=await retrieveBytes({
            url:assetURL(candidate.digest,entry.path),limit:entry.size,exactSize:entry.size,
            fetchImpl,signal:updateSignal
          });
          verifyBundleAsset(entry,bytes);
          const details=JSON.parse(bytes.toString('utf8'));
          if(details.version!==manifest.version||!Array.isArray(details.features)||
            !details.features.every(row=>Array.isArray(row)&&row.length===3&&
              row.every(v=>typeof v==='string'&&v.trim()&&v.length<=500)))
            throw new Error('Invalid dashboard release notes');
          notes=details.features.slice(0,3).map(([,title,description])=>({title,description}));
          if(notes.length<3&&typeof details.fixes?.[0]==='string')
            notes.push({title:'Fixes & Improvements',description:details.fixes[0].slice(0,500)});
        }
        return Object.freeze({action:'available',reason:decision.reason,candidate:null,
          digest:candidate.digest,version:manifest.version,notes,
          bytes:manifest.files.reduce((sum,file)=>sum+file.size,0)});
      }

      updateSignal.throwIfAborted();

      const staged=await store.stage({
        manifestBytes,
        signature,

        readAsset:async entry=>{
          updateSignal.throwIfAborted();

          const bytes=await retrieveBytes({
            url:assetURL(
              candidate.digest,
              entry.path
            ),
            limit:entry.size,
            exactSize:entry.size,
            fetchImpl,
            signal:updateSignal
          });

          verifyBundleAsset(entry,bytes);

          return bytes;
        }
      });

      if(staged.digest!==candidate.digest)
        throw new Error('Staged bundle identity mismatch');

      // Deliberately never begin or confirm a trial here.
      // Safe activation belongs to the runtime controller.
      return Object.freeze({
        action:'staged',
        reason:decision.reason,
        candidate:staged
      });
    }
  });
}
