// SPDX-License-Identifier: AGPL-3.0-only

import {
  mkdir,
  mkdtemp,
  readdir,
  lstat,
  open,
  rename,
  rm
} from 'node:fs/promises';

import {renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

import {
  bundleLimits,
  sha256,
  verifyBundleManifest,
  verifyBundleAsset,
  compatibleBundle,
  compareBundleReleases
} from './web-bundle.mjs';

import {
  evaluateHostedBundle
} from './web-bundle-selection.mjs';

const stateLimit=16384;

export const cacheLimits=Object.freeze({
  bytes:2*1024*1024*1024,
  unreferenced:2,
  treeEntries:100000,
  cacheEntries:4096
});

function retainedDigests(state){
  return new Set([
    state.active,
    state.previous,
    state.trial,
    state.highWater?.digest
  ].filter(Boolean));
}

function liveReferences(state){
  return new Set([
    state.active,
    state.previous,
    state.trial
  ].filter(Boolean));
}

// Count logical file bytes without following symlinks.
// This is a managed-cache budget, not physical disk usage.
async function measureTree(root){
  let bytes=0;
  let entries=0;

  async function visit(path){
    if(++entries>cacheLimits.treeEntries)
      throw new Error('Bundle cache tree exceeds inspection limit');

    const info=await lstat(path);

    if(info.isSymbolicLink()){
      bytes+=info.size;
      return;
    }

    if(info.isDirectory()){
      for(const name of await readdir(path))
        await visit(join(path,name));

      return;
    }

    if(!info.isFile())
      throw new Error('Unexpected bundle cache file type');

    bytes+=info.size;

    if(!Number.isSafeInteger(bytes))
      throw new Error('Invalid bundle cache size');
  }

  await visit(root);

  return bytes;
}

function validDigest(value){
  return typeof value==='string'&&
    /^[a-f0-9]{64}$/.test(value);
}

function emptyState(){
  return {
    format:2,
    active:null,
    previous:null,
    trial:null,
    highWater:null
  };
}

function exactKeys(value,keys){
  return !!value&&
    typeof value==='object'&&
    !Array.isArray(value)&&
    Object.keys(value).length===keys.length&&
    keys.every(key=>Object.hasOwn(value,key));
}

function validateState(value){
  if(!exactKeys(value,[
    'format','active','previous','trial','highWater'
  ])||value.format!==2)
    throw new Error('Invalid bundle activation state');

  for(const key of ['active','previous','trial']){
    if(value[key]!==null&&!validDigest(value[key]))
      throw new Error('Invalid bundle state reference');
  }

  if(value.highWater!==null){
    if(!exactKeys(value.highWater,['version','sequence','digest'])||
       !validDigest(value.highWater.digest))
      throw new Error('Invalid bundle high-water state');

    compareBundleReleases(
      value.highWater,
      value.highWater
    );
  }

  if((value.active||value.previous||value.trial)&&
     !value.highWater)
    throw new Error('Missing bundle high-water state');

  if(value.trial&&value.trial!==value.highWater.digest)
    throw new Error('Inconsistent trial state');

  return value;
}

async function ensureDirectory(path){
  await mkdir(path,{
    mode:0o700
  }).catch(error=>{
    if(error.code!=='EEXIST')throw error;
  });

  await checkDirectory(path);
}

async function checkDirectory(path){
  const info=await lstat(path);

  if(!info.isDirectory()||info.isSymbolicLink())
    throw new Error('Unsafe bundle directory');
}

async function readBounded(path,limit){
  const info=await lstat(path);

  if(!info.isFile()||
     info.isSymbolicLink()||
     info.size>limit)
    throw new Error('Unsafe or oversized bundle file');

  const handle=await open(path,'r');

  try{
    const opened=await handle.stat();

    if(!opened.isFile()||opened.size>limit)
      throw new Error('Unsafe or oversized bundle file');

    const bytes=Buffer.alloc(opened.size+1);
    let offset=0;

    while(offset<bytes.length){
      const {bytesRead}=await handle.read(
        bytes,
        offset,
        bytes.length-offset,
        offset
      );

      if(!bytesRead)break;

      offset+=bytesRead;
    }

    if(offset!==opened.size)
      throw new Error('Bundle file changed during read');

    return bytes.subarray(0,offset);
  }finally{
    await handle.close();
  }
}

async function writeNew(path,bytes){
  const handle=await open(path,'wx',0o600);

  try{
    await handle.writeFile(bytes);
    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function syncDirectory(path){
  // Windows does not provide portable directory fsync
  // through Node. File contents are still flushed.
  if(process.platform==='win32')return;

  const handle=await open(path,'r');

  try{
    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function assetPath(directory,entry,create=false){
  const parts=entry.path.split('/');
  const filename=parts.pop();

  let parent=directory;

  await checkDirectory(parent);

  for(const part of parts){
    parent=join(parent,part);

    if(create)await ensureDirectory(parent);
    else await checkDirectory(parent);
  }

  return join(parent,filename);
}

export function createBundleStore({
  root,
  publicKey,
  runtime,
  maxBytes=cacheLimits.bytes
}){
  if(!Number.isSafeInteger(maxBytes)||
     maxBytes<1||
     maxBytes>cacheLimits.bytes)
    throw new Error('Invalid bundle cache budget');
  root=resolve(root);

  const bundles=join(root,'bundles');
  const statePath=join(root,'state.json');

  // Serialize all operations within this store instance.
  // Runtime integration must retain Electron's existing
  // single-instance lock and use a single store owner.
  let operations=Promise.resolve();

  function exclusive(operation){
    const result=operations.then(operation);
    operations=result.catch(()=>{});
    return result;
  }

  async function initialize(){
    await ensureDirectory(root);
    await ensureDirectory(bundles);
  }

  async function loadState(){
    let bytes;

    try{
      bytes=await readBounded(statePath,stateLimit);
    }catch(error){
      if(error.code==='ENOENT')return emptyState();
      throw error;
    }

    try{
      return validateState(
        JSON.parse(bytes.toString('utf8'))
      );
    }catch{
      throw new Error(
        'Invalid persistent bundle state; refusing automatic reset'
      );
    }
  }

  async function saveState(state,{
    beforeCommit
  }={}){
    validateState(state);

    const temporary=join(
      root,
      '.state-'+randomUUID()
    );

    const bytes=Buffer.from(
      JSON.stringify(state)+'\n'
    );

    try{
      await writeNew(temporary,bytes);

      if(beforeCommit!==undefined){
        // Finish all asynchronous state preparation
        // before checking the live renderer.
        if(typeof beforeCommit!=='function'||
           beforeCommit()!==true)
          throw new Error(
            'Bundle activation guard refused commit'
          );

        // No JavaScript event-loop yield between
        // the final guard and atomic replacement.
        renameSync(temporary,statePath);
      }else{
        await rename(temporary,statePath);
      }

      await syncDirectory(root);
    }finally{
      await rm(temporary,{force:true});
    }
  }

  async function maintainCache(
    state,
    {
      reserveBytes=0,
      reserveSlots=0
    }={}
  ){
    const protectedDigests=retainedDigests(state);

    const entries=[];
    const unknown=[];
    const removed=[];
    let abandoned=0;

    const names=await readdir(bundles);

    if(names.length>cacheLimits.cacheEntries)
      throw new Error('Bundle cache exceeds inspection limit');

    for(const name of names){
      const path=join(bundles,name);

      if(/^[.]staging-[A-Za-z0-9]{6}$/.test(name)){
        // All operations are serialized. No staging
        // directory created by this store is active here.
        await checkDirectory(path);

        await rm(path,{
          recursive:true,
          force:true
        });

        abandoned++;
        continue;
      }

      if(!validDigest(name)){
        // Never delete unrelated or unrecognized paths.
        unknown.push(name);
        continue;
      }

      await checkDirectory(path);

      const info=await lstat(path);

      entries.push({
        digest:name,
        path,
        bytes:await measureTree(path),
        modified:info.mtimeMs,
        protected:protectedDigests.has(name)
      });
    }

    let retainedBytes=entries
      .filter(entry=>entry.protected)
      .reduce((sum,entry)=>sum+entry.bytes,0);

    if(reserveSlots&&
       retainedBytes+reserveBytes>maxBytes)
      throw new Error(
        'Bundle cache quota cannot accommodate update'
      );

    const unreferenced=entries
      .filter(entry=>!entry.protected)
      .sort((a,b)=>
        b.modified-a.modified||
        a.digest.localeCompare(b.digest)
      );

    let retainedUnreferenced=0;

    const availableSlots=Math.max(
      0,
      cacheLimits.unreferenced-reserveSlots
    );

    for(const entry of unreferenced){
      if(retainedUnreferenced<availableSlots&&
         retainedBytes+entry.bytes+reserveBytes<=maxBytes){
        retainedBytes+=entry.bytes;
        retainedUnreferenced++;
        continue;
      }

      await checkDirectory(entry.path);

      await rm(entry.path,{
        recursive:true,
        force:true
      });

      removed.push(entry.digest);
    }

    if(removed.length||abandoned)
      await syncDirectory(bundles);

    return Object.freeze({
      retainedBytes,
      retainedUnreferenced,
      removed:Object.freeze(removed),
      abandoned,
      unknownEntries:unknown.length,
      overBudget:retainedBytes>maxBytes
    });
  }

  function verifiedManifest(manifestBytes,signature){
    return verifyBundleManifest({
      manifestBytes,
      signature,
      publicKey
    });
  }

  async function inspectDirectory(directory,digest){
    await checkDirectory(directory);

    const manifestBytes=await readBounded(
      join(directory,'manifest.json'),
      bundleLimits.manifestBytes
    );

    const signature=await readBounded(
      join(directory,'manifest.sig'),
      64
    );

    if(sha256(manifestBytes)!==digest)
      throw new Error('Bundle directory identity mismatch');

    const manifest=verifiedManifest(
      manifestBytes,
      signature
    );

    const assets=join(directory,'web');

    await checkDirectory(assets);

    for(const entry of manifest.files){
      const path=await assetPath(assets,entry);

      verifyBundleAsset(
        entry,
        await readBounded(path,entry.size)
      );
    }

    return Object.freeze({
      source:'cached',
      digest,
      manifest,
      directory:assets
    });
  }

  async function inspect(digest){
    if(!validDigest(digest))
      throw new Error('Invalid bundle digest');

    return inspectDirectory(
      join(bundles,digest),
      digest
    );
  }

  async function usable(digest){
    if(!digest)return null;

    try{
      const candidate=await inspect(digest);

      return compatibleBundle(
        candidate.manifest,
        runtime
      )?candidate:null;
    }catch{
      return null;
    }
  }

  return Object.freeze({
    diagnosticSnapshot(downloadedDigest=null){
      return exclusive(async()=>{
        // Read-only: do not recover, initialize, prune,
        // activate, repair or rewrite persistent state.

        const state=await loadState();

        async function describe(digest){
          if(!digest)return null;

          try{
            const value=await inspect(digest);

            return {
              digest:value.digest,
              revision:value.manifest.revision,
              version:value.manifest.version,
              sequence:value.manifest.sequence,
              source:value.source,
              verified:true
            };
          }catch{
            return {
              digest,
              verified:false
            };
          }
        }

        return {
          active:await describe(state.active),
          rollback:await describe(state.previous),
          trial:await describe(state.trial),
          downloaded:await describe(
            downloadedDigest??state.highWater?.digest
          ),
          highWater:state.highWater
        };
      });
    },

    state(){
      return exclusive(async()=>{
        await initialize();
        return loadState();
      });
    },

    inspect(digest){
      return exclusive(async()=>{
        await initialize();
        return inspect(digest);
      });
    },

    maintain(){
      return exclusive(async()=>{
        await initialize();

        const state=await loadState();

        return maintainCache(state);
      });
    },

    stage({
      manifestBytes,
      signature,
      readAsset
    }){
      return exclusive(async()=>{
        await initialize();

        // Copy caller-owned buffers before awaiting
        // asset retrieval.
        if(!Buffer.isBuffer(manifestBytes)||
           !Buffer.isBuffer(signature)||
           manifestBytes.length>bundleLimits.manifestBytes||
           signature.length!==64)
          throw new Error('Invalid signed manifest input');

        manifestBytes=Buffer.from(manifestBytes);
        signature=Buffer.from(signature);

        const manifest=verifiedManifest(
          manifestBytes,
          signature
        );

        if(!compatibleBundle(manifest,runtime))
          throw new Error('Incompatible dashboard bundle');

        if(typeof readAsset!=='function')
          throw new Error('Missing bundle asset reader');

        const digest=sha256(manifestBytes);
        const destination=join(bundles,digest);

        const state=await loadState();

        let existing;

        try{
          existing=await lstat(destination);
        }catch(error){
          if(error.code!=='ENOENT')throw error;
        }

        if(existing){
          // Refuse a symlink or unrelated filesystem object
          // at a content-addressed destination.
          await checkDirectory(destination);

          try{
            return await inspect(digest);
          }catch(error){
            if(liveReferences(state).has(digest))
              throw new Error(
                'Referenced corrupt bundle requires recovery first'
              );

            // Do not mistake unrelated I/O or permission
            // failures for confirmed bundle corruption.
            const repairable=
              error.code==='ENOENT'||
              /^(?:Invalid dashboard bundle:|Unsafe or oversized bundle file|Bundle directory identity mismatch|Unsafe bundle directory|Bundle file changed during read)/.test(
                error.message??''
              );

            if(!repairable)throw error;

            // Only an unreferenced corrupt directory with
            // the exact incoming signed identity is removed.
            await checkDirectory(destination);

            await rm(destination,{
              recursive:true,
              force:true
            });

            await syncDirectory(bundles);
          }
        }

        const reserveBytes=
          manifestBytes.length+
          signature.length+
          manifest.files.reduce(
            (sum,entry)=>sum+entry.size,
            0
          );

        // Make room before accepting any incoming assets.
        // Never evict active, previous, trial or high-water
        // bundles merely to satisfy the cache quota.
        await maintainCache(state,{
          reserveBytes,
          reserveSlots:1
        });

        const staging=await mkdtemp(
          join(bundles,'.staging-')
        );

        try{
          const assets=join(staging,'web');

          await ensureDirectory(assets);

          for(const entry of manifest.files){
            const bytes=await readAsset(entry);

            verifyBundleAsset(entry,bytes);

            const path=await assetPath(
              assets,
              entry,
              true
            );

            await writeNew(path,bytes);
            await syncDirectory(
              join(path,'..')
            );
          }

          await writeNew(
            join(staging,'manifest.json'),
            manifestBytes
          );

          await writeNew(
            join(staging,'manifest.sig'),
            signature
          );

          // Validate the actual staged files, not just
          // the original incoming buffers.
          await inspectDirectory(staging,digest);

          await syncDirectory(assets);
          await syncDirectory(staging);

          // Publication is separate from activation.
          await rename(staging,destination);
          await syncDirectory(bundles);

          return inspect(digest);
        }finally{
          await rm(staging,{
            recursive:true,
            force:true
          });
        }
      });
    },

    recoverStartup(){
      return exclusive(async()=>{
        await initialize();

        const state=await loadState();
        const hadTrial=!!state.trial;

        // A trial left over from an earlier process was
        // never confirmed healthy. Keep the known-good
        // installation instead of silently retrying it.
        state.trial=null;

        let selected=await usable(state.active);

        if(!selected){
          selected=await usable(state.previous);
          state.active=selected?.digest??null;
          state.previous=null;
        }else if(
          state.previous&&
          !await usable(state.previous)
        ){
          state.previous=null;
        }

        await saveState(state);

        return {
          selected,
          recoveredTrial:hadTrial,
          highWater:state.highWater
        };
      });
    },

    beginTrial(digest){
      return exclusive(async()=>{
        await initialize();

        const state=await loadState();

        if(state.trial)
          throw new Error('A bundle trial is already pending');

        const candidate=await inspect(digest);
        const local=await usable(state.active);

        const decision=evaluateHostedBundle({
          hosted:{
            ...candidate,
            source:'hosted'
          },
          local:local?{
            ...local,
            source:'active'
          }:null,
          runtime,
          highWater:state.highWater
        });

        if(decision.action!=='download')
          throw new Error(
            'Bundle activation refused: '+decision.reason
          );

        state.trial=digest;

        state.highWater={
          version:candidate.manifest.version,
          sequence:candidate.manifest.sequence,
          digest
        };

        // Keep the previous confirmed active bundle.
        // A trial does not replace it until confirmation.
        await saveState(state);

        return candidate;
      });
    },

    confirmTrial(digest,{
      beforeCommit
    }={}){
      return exclusive(async()=>{
        await initialize();

        const state=await loadState();

        if(!state.trial||state.trial!==digest)
          throw new Error('Bundle trial does not match');

        const candidate=await usable(digest);

        if(!candidate)
          throw new Error('Bundle trial is no longer valid');

        const active=await usable(state.active);
        const previous=await usable(state.previous);

        state.previous=active?.digest??
          previous?.digest??null;

        state.active=digest;
        state.trial=null;

        await saveState(state,{
          beforeCommit
        });

        return candidate;
      });
    },

    rejectTrial(digest){
      return exclusive(async()=>{
        await initialize();

        const state=await loadState();

        if(!state.trial||state.trial!==digest)
          throw new Error('Bundle trial does not match');

        state.trial=null;

        // Keep the high-water mark to prevent a
        // rejected update causing a remote downgrade.
        await saveState(state);

        return usable(state.active);
      });
    }
  });
}
