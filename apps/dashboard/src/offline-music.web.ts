import {api} from './web-account';

export type OfflineTrack={
  id:string;owner:string;folder:string|null;name:string;size:number;sha256:string;leaseExpiresAt:number;mime:string;
  storage?:'file';
};
const maximumFile=32*1024*1024;
const maximumAccount=256*1024*1024;
const maximumTracks=128;
const databaseName='xcenter-i-d-offline-music';
type StoredKey={key:CryptoKey;epoch:string};
type Cipher={id:string;encrypted:ArrayBuffer;iv:Uint8Array<ArrayBuffer>};

const result=<T>(request:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});
const finished=(tx:IDBTransaction)=>new Promise<void>((resolve,reject)=>{
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(tx.error??new Error('Offline storage was interrupted.'));
});

let dbTask:Promise<IDBDatabase>|undefined;
function open(){
  if(!dbTask){
    const req=indexedDB.open(databaseName,1);
    req.onupgradeneeded=()=>{
      const db=req.result;
      db.createObjectStore('keys');
      db.createObjectStore('tracks').createIndex('owner','owner');
      db.createObjectStore('files');
    };
    dbTask=result(req).catch(error=>{dbTask=undefined;throw error;});
  }
  return dbTask;
}
const index=(owner:string,id:string)=>owner+'/'+id;
const aad=(entry:OfflineTrack)=>new TextEncoder().encode(JSON.stringify([
  entry.owner,entry.folder,entry.id,entry.sha256,entry.size,entry.leaseExpiresAt,entry.mime,
  ...(entry.storage==='file'?['file']:[])
]));
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);

async function keyFor(owner:string,create=false){
  const db=await open();
  const key:StoredKey|undefined=await result(db.transaction('keys').objectStore('keys').get(owner));
  if(key||!create)return key;
  const fresh={key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),
    epoch:crypto.randomUUID()};
  try{
    const tx=db.transaction('keys','readwrite');
    const done=finished(tx);
    tx.objectStore('keys').add(fresh,owner);
    await done;
    return fresh;
  }catch{
    return keyFor(owner);
  }
}

export async function listOfflineTracks(owner:string):Promise<OfflineTrack[]>{
  const db=await open();
  return result(db.transaction('tracks').objectStore('tracks').index('owner').getAll(owner));
}

export async function removeOfflineTrack(owner:string,id:string){
  const db=await open();
  const tx=db.transaction(['tracks','files'],'readwrite');
  const done=finished(tx);
  tx.objectStore('tracks').delete(index(owner,id));
  tx.objectStore('files').delete(index(owner,id));
  await done;
}

export async function clearOfflineTracks(owner:string){
  const db=await open();
  const tx=db.transaction(['tracks','files','keys'],'readwrite');
  const done=finished(tx);
  tx.objectStore('keys').delete(owner);
  const records=tx.objectStore('tracks');
  const blobs=tx.objectStore('files');
  const cursor=records.index('owner').openCursor(owner);
  cursor.onsuccess=()=>{
    const entry=cursor.result;
    if(!entry)return;
    blobs.delete(entry.primaryKey);
    entry.delete();
    entry.continue();
  };
  await done;
}

function safeDescriptor(value:any,owner:string,folder:string|null,id:string,storage:'music'|'file'){
  if(value?.owner!==owner||value.id!==id||value.folder!==folder||(value.kind==='music')!==(storage==='music')||
    !validId(id)||folder!==null&&!validId(folder)||typeof value.name!=='string'||value.name.length>200||
    !/^[a-f0-9]{64}$/.test(value.sha256??'')||!Number.isSafeInteger(value.size)||value.size<1||value.size>maximumFile||
    !Number.isSafeInteger(value.leaseExpiresAt)||value.leaseExpiresAt<=Date.now()||value.leaseExpiresAt>Date.now()+86460_000){
    throw new Error('This file is unavailable for offline storage or exceeds 32 MB.');
  }
  return value;
}

export async function downloadOfflineTrack(owner:string,folder:string|null,id:string,signal:AbortSignal,
  progress:(received:number,size:number)=>void,storage:'music'|'file'='music'){
  const descriptor=safeDescriptor(await api('files/'+id+'?offlineDescriptor=1',undefined,'GET',signal),owner,folder,id,storage);
  const key=await keyFor(owner,true);
  if(!key)throw new Error('Could not open private offline storage.');
  const response=await fetch('/account/files/'+id+(storage==='music'?'?media=1':''),{cache:'no-store',signal,redirect:'error'});
  const mime=storage==='file'?'application/octet-stream':response.headers.get('Content-Type')?.split(';')[0];
  if(!response.ok||!response.body||!mime||storage==='music'&&!mime.startsWith('audio/'))throw new Error('Could not download this file.');
  const bytes=new Uint8Array(descriptor.size);
  const reader=response.body.getReader();
  let received=0;
  try{
    while(true){
      const chunk=await reader.read();
      if(chunk.done)break;
      if(received+chunk.value.length>bytes.length)throw new Error('The file changed during the download.');
      bytes.set(chunk.value,received);
      received+=chunk.value.length;
      progress(received,bytes.length);
    }
  }finally{await reader.cancel().catch(()=>{});}
  if(received!==bytes.length)throw new Error('The file download is incomplete.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    byte=>byte.toString(16).padStart(2,'0')).join('');
  if(digest!==descriptor.sha256)throw new Error('The downloaded bytes did not match the file.');
  const fresh=safeDescriptor(await api('files/'+id+'?offlineDescriptor=1',undefined,'GET',signal),owner,folder,id,storage);
  if(fresh.sha256!==digest)throw new Error('The file changed during the download.');
  const track:OfflineTrack={id,owner,folder,name:fresh.name,sha256:digest,size:received,leaseExpiresAt:fresh.leaseExpiresAt,mime,
    ...(storage==='file'?{storage}:{})};
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(track)},key.key,bytes);
  signal.throwIfAborted();

  const db=await open();
  const tx=db.transaction(['tracks','files','keys'],'readwrite');
  const done=finished(tx);
  const records=tx.objectStore('tracks');
  const lookup=tx.objectStore('keys').get(owner);
  let rejection='';
  lookup.onsuccess=()=>{
    if(lookup.result?.epoch!==key.epoch){rejection='Offline storage was cleared.';tx.abort();return;}
    const list=records.index('owner').getAll(owner);
    list.onsuccess=()=>{
      const tracks=(list.result as OfflineTrack[]).filter(item=>item.id!==id);
      const usage=tracks.reduce((sum,item)=>sum+item.size,0);
      if(tracks.length>=maximumTracks){rejection='Remove downloads to stay within the 128-file offline limit.';tx.abort();return;}
      if(usage+received>maximumAccount){rejection='Remove downloads to stay within the 256 MB offline limit.';tx.abort();return;}
      if(signal.aborted){tx.abort();return;}
      records.put(track,index(owner,id));
      tx.objectStore('files').put({id,iv,encrypted},index(owner,id));
    };
  };
  try{await done;}catch(error){throw new Error(rejection||(error instanceof Error?error.message:'Could not save this download.'));}
  return track;
}

async function offlineSource(owner:string,folder:string|null,id:string,storage:'music'|'file'){
  const db=await open();
  const tx=db.transaction(['tracks','files','keys']);
  const [track,file,key]=await Promise.all([
    result(tx.objectStore('tracks').get(index(owner,id))) as Promise<OfflineTrack|undefined>,
    result(tx.objectStore('files').get(index(owner,id))) as Promise<Cipher|undefined>,
    result(tx.objectStore('keys').get(owner)) as Promise<StoredKey|undefined>,
  ]);
  if(!key||!track||track.owner!==owner||track.folder!==folder||(track.storage??'music')!==storage||
    track.leaseExpiresAt<=Date.now()||!file)return null;
  if(navigator.onLine){
    const fresh=safeDescriptor(await api('files/'+id+'?offlineDescriptor=1'),owner,folder,id,storage);
    if(fresh.sha256!==track.sha256)return null;
  }
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:file.iv,additionalData:aad(track)},key.key,file.encrypted);
  if(bytes.byteLength!==track.size||track.leaseExpiresAt<=Date.now()||(await keyFor(owner))?.epoch!==key.epoch)return null;
  const url=URL.createObjectURL(new Blob([bytes],{type:track.mime}));
  return {url,expires:track.leaseExpiresAt,sha256:track.sha256,dispose:()=>URL.revokeObjectURL(url)};
}

export const offlineMusicSource=(owner:string,folder:string,id:string)=>offlineSource(owner,folder,id,'music');
export const offlineFileSource=(owner:string,folder:string|null,id:string)=>offlineSource(owner,folder,id,'file');

export async function offlineMusicQueue(owner:string,folder:string){
  return (await listOfflineTracks(owner)).filter(item=>item.folder===folder&&!item.storage&&item.leaseExpiresAt>Date.now());
}
