// SPDX-License-Identifier: AGPL-3.0-only
// Only the credential binding lives in SecureStore. One encrypted descriptor
// per file keeps replacement atomic and avoids rewriting an entire library.
import type {LyricDocument} from './lyrics-player';

export type DeviceOfflineTrack={id:string;owner:string;folder:string|null;name:string;size:number;sha256:string;
  leaseExpiresAt:number;leaseEpoch?:string;file:string;storage?:'file';rendered?:boolean;previewBytes?:number;favorite?:boolean;title?:string;artist?:string;album?:string;
  lyrics?:LyricDocument;artwork?:string};
export type CatalogKey={version:1;owner:string;secret:string;migrating:boolean;leaseEpoch?:string};
export const downloadId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=/^[a-f0-9]{64}$/;
export const descriptorLimit=160*1024;
const prefix='xidd1:';

export function readCatalogKey(owner:string,encoded:string):CatalogKey{
  const value=JSON.parse(encoded);
  if(!downloadId.test(owner)||value?.version!==1||value.owner!==owner||
    typeof value.secret!=='string'||!digest.test(value.secret)||typeof value.migrating!=='boolean'||
    value.leaseEpoch!==undefined&&(typeof value.leaseEpoch!=='string'||!downloadId.test(value.leaseEpoch)))
    throw Error('Offline storage was cleared.');
  return value;
}

function descriptor(value:unknown,owner:string,id:string):DeviceOfflineTrack{
  const track=value as DeviceOfflineTrack;
  if(!downloadId.test(owner)||!downloadId.test(id)||track?.owner!==owner||track.id!==id||
    track.folder!==null&&(typeof track.folder!=='string'||!downloadId.test(track.folder))||
    typeof track.sha256!=='string'||!digest.test(track.sha256)||
    typeof track.name!=='string'||!track.name||track.name.length>200||
    !Number.isSafeInteger(track.size)||track.size<1||!Number.isSafeInteger(track.leaseExpiresAt)||
    track.leaseExpiresAt<=0||track.leaseEpoch!==undefined&&!downloadId.test(track.leaseEpoch)||
    track.storage!==undefined&&track.storage!=='file'||
    track.artwork!==undefined&&track.artwork!==id+'-'+track.sha256+'.jpg'||
    !['mp3','m4a','aac','ogg','flac','aiff','bin'].some(ext=>
      (ext==='bin')===(track.storage==='file')&&track.file===id+'-'+track.sha256+'.'+ext))
    throw Error('The saved file is invalid.');
  return track;
}

// A fresh passkey sign-in creates a new lease epoch. The catalog key may
// survive, but the prior session's access cannot. Copy bytes stay in place
// for revalidation even if the device disconnects half way through sign-in.
export function boundTrack(key:CatalogKey,track:DeviceOfflineTrack):DeviceOfflineTrack{
  if(track.owner!==key.owner)throw Error('The saved account does not match.');
  return track.leaseEpoch===key.leaseEpoch?track:{...track,leaseExpiresAt:0};
}

export type CatalogAccess={
  seal:(id:string,bytes:Uint8Array)=>Promise<string>;
  unseal:(id:string,ciphertext:string)=>Promise<Uint8Array>;
};
export async function encodeDescriptor(track:DeviceOfflineTrack,owner:string,access:CatalogAccess){
  const bytes=new TextEncoder().encode(JSON.stringify(descriptor(track,owner,track.id)));
  try{
    const encoded=prefix+await access.seal(track.id,bytes);
    if(encoded.length>descriptorLimit)throw Error('The saved file is invalid.');
    return encoded;
  }finally{bytes.fill(0);}
}
export async function decodeDescriptor(raw:string,owner:string,id:string,access:CatalogAccess,migrating=false){
  if(raw.length>descriptorLimit)throw Error('The saved file is invalid.');
  if(raw.startsWith(prefix)){
    const bytes=await access.unseal(id,raw.slice(prefix.length));
    try{return {track:descriptor(JSON.parse(new TextDecoder().decode(bytes)),owner,id),legacy:false};}
    finally{bytes.fill(0);}
  }
  if(!migrating)throw Error('The saved file is invalid.');
  return {track:descriptor(JSON.parse(raw),owner,id),legacy:true};
}

// Preserve the published media for *every* existing manifest, even one
// that could not be decrypted. Only reap orphaned payloads and abandoned
// temporary files. An interrupted read must never trigger deletion.
export function orphanDownload(name:string,manifests:ReadonlySet<string>,modified:number|null,now=Date.now()){
  if(/^pending-[a-f0-9-]{36}$/.test(name))return !!modified&&now-modified>86400000;
  const match=/^([a-f0-9-]{36})-[a-f0-9]{64}\.(?:mp3|m4a|aac|ogg|flac|aiff|jpg|bin)$/.exec(name);
  return !!match&&downloadId.test(match[1])&&!manifests.has(match[1]);
}

export function catalogQueue(){
  const pending=new Map<string,Promise<void>>();
  return async function serialize<T>(owner:string,run:()=>Promise<T>):Promise<T>{
    const previous=pending.get(owner)??Promise.resolve();
    const result=previous.then(run);
    const settled=result.then(()=>{},()=>{});
    pending.set(owner,settled);
    try{return await result;}
    finally{if(pending.get(owner)===settled)pending.delete(owner);}
  };
}

// A verified replacement may inherit the same account's device-local key.
// If session persistence fails, the old binding and its copies still work.
type Binding={id:string;token:string};
export async function transferCatalog(previous:Binding,next:Binding,store:{
  stored:(token:string)=>Promise<string|null>;
  attach:(token:string,key:string)=>Promise<void>;
  detach:(token:string)=>Promise<void>;
},publish:()=>Promise<void>,newEpoch:string){
  if(!previous.token||!next.token||previous.id!==next.id||!downloadId.test(next.id))
    throw Error('The saved account does not match.');
  if(previous.token===next.token)return publish();
  const old=await store.stored(previous.token);
  if(!old)return publish();
  const key=readCatalogKey(next.id,old);
  if(!downloadId.test(newEpoch)||key.leaseEpoch===newEpoch)throw Error('The saved session does not match.');
  const replacement=JSON.stringify({...key,leaseEpoch:newEpoch});
  const active=await store.stored(next.token);
  if(active&&readCatalogKey(next.id,active).secret!==key.secret)throw Error('Offline storage was cleared.');
  try{
    await store.attach(next.token,replacement);
    if(await store.stored(next.token)!==replacement)throw Error('Offline storage was cleared.');
    await publish();
  }catch(error){
    if(!active)await store.detach(next.token).catch(()=>{});
    else await store.attach(next.token,active).catch(()=>{});
    throw error;
  }
  await store.detach(previous.token).catch(()=>{});
}
