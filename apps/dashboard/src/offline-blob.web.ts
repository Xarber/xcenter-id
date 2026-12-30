// SPDX-License-Identifier: AGPL-3.0-only
import {blockSize} from './offline-download.ts';

const nonce=12,tag=16,frame=nonce+tag;
// Keep the fallback small even if a corrupt record declares a larger size.
const binaryLimit=8*blockSize;
const probes=new WeakMap<IDBDatabase,Promise<boolean>>();

// Never time out the transfer itself. Only bound interactions with the local
// store, which can disappear or stop dispatching events in temporary sessions.
export async function awaitDownloadStore<T>(task:Promise<T>,signal:AbortSignal,timeoutMs:number,tx?:IDBTransaction){
  let timer:ReturnType<typeof setTimeout>|undefined;
  let cancel:()=>void=()=>{};
  const stop=new Promise<never>((_,reject)=>{
    const fail=(reason:unknown)=>{
      try{tx?.abort();}catch{}
      reject(reason);
    };
    cancel=()=>fail(signal.reason);
    if(signal.aborted){cancel();return;}
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>fail(Error('Offline storage did not respond. Please try again.')),timeoutMs);
  });
  try{return await Promise.race([task,stop]);}
  finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
}

function probeBlobStorage(db:IDBDatabase){
  return new Promise<boolean>((resolve,reject)=>{
    const tx=db.transaction('files','readwrite');
    let failed:unknown;
    const timer=setTimeout(()=>{
      try{tx.abort();}catch{}
      reject(Error('Offline storage did not respond. Please try again.'));
    },5000);
    const finish=(error?:unknown)=>{
      clearTimeout(timer);
      if(!error)return resolve(true);
      if(error instanceof DOMException&&['UnknownError','DataCloneError','NotSupportedError'].includes(error.name))
        return resolve(false);
      reject(error);
    };
    tx.oncomplete=()=>finish(failed);
    tx.onabort=()=>finish(failed??tx.error??Error('Offline storage was interrupted.'));
    // Nonpersistent WebKit can reject Blob serialization asynchronously.
    // The test key is outside account namespaces and never commits.
    try{
      const store=tx.objectStore('files');
      const key='@blob-probe';
      const request=store.put({blocks:new Blob([Uint8Array.of(1)])},key);
      request.onerror=()=>{failed=request.error;};
      request.onsuccess=()=>store.delete(key);
    }catch(error){
      failed=error;
      tx.abort();
    }
  });
}

export async function downloadStorage(db:IDBDatabase,size:number){
  let probe=probes.get(db);
  if(!probe){
    probe=probeBlobStorage(db).catch(error=>{probes.delete(db);throw error;});
    probes.set(db,probe);
  }
  if(await probe)return 'blob';
  if(size>binaryLimit)throw Error('Use a regular browser window to keep files larger than 8 MB.');
  return 'binary';
}
type Identity={owner:string;folder:string|null;id:string;sha256:string;size:number;mime:string;storage?:'file'};

const binding=(track:Identity,part:number)=>new TextEncoder().encode(JSON.stringify([
  'xid-offline-block-v1',track.owner,track.folder,track.id,track.sha256,track.size,
  track.mime,track.storage??'music',part
]));

// Blob-backed blocks keep the JS heap bounded while IndexedDB commits the
// complete replacement as a single transaction. No staging files survive a crash.
export async function sealBlock(key:CryptoKey,track:Identity,part:number,data:Uint8Array<ArrayBuffer>){
  const iv=crypto.getRandomValues(new Uint8Array(nonce));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:binding(track,part)},key,data);
  return new Blob([iv,encrypted]);
}

export async function openBlocks(key:CryptoKey,track:Identity,stored:Blob|ArrayBuffer,canRead:()=>boolean){
  if(stored instanceof ArrayBuffer&&
    (track.size>binaryLimit||stored.byteLength>binaryLimit+Math.ceil(binaryLimit/blockSize)*frame))
    throw Error('The file download is incomplete.');
  const source=stored instanceof ArrayBuffer?new Blob([stored]):stored;
  if(!(source instanceof Blob)||!Number.isSafeInteger(track.size)||track.size<1||
      source.size!==track.size+Math.ceil(track.size/blockSize)*frame)throw Error('The file download is incomplete.');
  const pieces:Blob[]=[];
  for(let offset=0;offset<source.size;offset+=blockSize+frame){
    if(!canRead())throw Error('Refresh this download while connected.');
    const bytes=await source.slice(offset,offset+blockSize+frame).arrayBuffer();
    const block=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(bytes,0,nonce),
      additionalData:binding(track,pieces.length)},key,new Uint8Array(bytes,nonce));
    try{pieces.push(new Blob([block]));}finally{new Uint8Array(block).fill(0);}
  }
  if(!canRead())throw Error('Refresh this download while connected.');
  return new Blob(pieces,{type:track.mime});
}
