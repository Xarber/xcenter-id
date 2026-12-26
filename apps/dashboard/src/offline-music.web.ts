import {collectThumbnail,collectPreview,fitsSavedPreview,type SavedPreview} from './saved-preview';
import {purgeDirectoryIndex,type OfflineDirectory} from './offline-file-index';
import {api,webOffline} from './web-account';

export type OfflineTrack={
  id:string;owner:string;folder:string|null;name:string;size:number;sha256:string;leaseExpiresAt:number;mime:string;
  storage?:'file';rendered?:boolean;previewBytes?:number;
};
const maximumFile=32*1024*1024;
const maximumAccount=256*1024*1024;
const maximumTracks=128;
const databaseName='xcenter-i-d-offline-music';
type StoreKey={key:CryptoKey;epoch:string};
type Vault={epoch:string;salt:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;check:ArrayBuffer};
type StoredKey=StoreKey|Vault;
const openVaults=new Map<string,StoreKey>();
const activeVaultKey='xid.offline.active-vault';
const offlineExpiryKey='xid.offline.session-expiry';
let selection=0;
let selectedOwner:string|undefined;
type Cipher={id:string;preview?:{iv:Uint8Array<ArrayBuffer>;encrypted:ArrayBuffer};encrypted:ArrayBuffer;iv:Uint8Array<ArrayBuffer>};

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
    const req=indexedDB.open(databaseName,2);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('keys')){
        db.createObjectStore('keys');
        db.createObjectStore('tracks').createIndex('owner','owner');
        db.createObjectStore('files');
      }
      if(!db.objectStoreNames.contains('listings'))db.createObjectStore('listings').createIndex('owner','owner');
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

async function storedKey(owner:string):Promise<StoredKey|undefined>{
  const db=await open();
  return result(db.transaction('keys').objectStore('keys').get(owner));
}

function usableKey(owner:string,stored:StoredKey|undefined){
  if(!stored||'key' in stored)return stored;
  const unlocked=openVaults.get(owner);
  return unlocked?.epoch===stored.epoch?unlocked:undefined;
}

async function keyFor(owner:string,create=false){
  const stored=await storedKey(owner);
  const key=usableKey(owner,stored);
  if(stored&&!key)throw new Error('Unlock your previous downloads once in Settings to migrate them.');
  if(key||!create)return key;
  const db=await open();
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

async function deriveVaultKey(passphrase:string,salt:Uint8Array<ArrayBuffer>){
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600_000,hash:'SHA-256'},material,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

const vaultAAD=(owner:string,epoch:string)=>new TextEncoder().encode(JSON.stringify(['xid.offline.vault.v1',owner,epoch]));

async function unlockOfflineVault(owner:string,passphrase:string){
  if(!validId(owner)||passphrase.length<12||passphrase.length>256)throw new Error('Could not unlock offline downloads.');
  const generation=selection;
  const stored=await storedKey(owner);
  if(!stored||'key' in stored)throw new Error('No previous offline passphrase is needed.');
  const key=await deriveVaultKey(passphrase,stored.salt);
  try{await crypto.subtle.decrypt({name:'AES-GCM',iv:stored.iv,additionalData:vaultAAD(owner,stored.epoch)},key,stored.check);}
  catch{throw new Error('The offline passphrase is incorrect.');}
  if((await storedKey(owner))?.epoch!==stored.epoch||generation!==selection)throw new Error('Offline downloads have been reset.');
  openVaults.set(owner,{epoch:stored.epoch,key});
}

export function offlineVaultOwner(){
  try{const id=localStorage.getItem(activeVaultKey);return validId(id)?id:null;}
  catch{return null;}
}

export function offlineSessionExpiry(owner:string){
  try{
    if(offlineVaultOwner()!==owner)return 0;
    const value=Number(localStorage.getItem(offlineExpiryKey));
    return Number.isSafeInteger(value)&&value>Date.now()?value:0;
  }catch{return 0;}
}

export function selectOfflineVaultOwner(owner?:string,expires?:number){
  if(selectedOwner!==owner){selection++;selectedOwner=owner;}
  const previous=offlineVaultOwner();
  if(previous&&previous!==owner)openVaults.delete(previous);
  try{
    if(owner&&validId(owner)){
      localStorage.setItem(activeVaultKey,owner);
      if(expires&&Number.isSafeInteger(expires))localStorage.setItem(offlineExpiryKey,String(expires));
      else if(previous!==owner)localStorage.removeItem(offlineExpiryKey);
    }else{
      localStorage.removeItem(activeVaultKey);
      localStorage.removeItem(offlineExpiryKey);
    }
  }catch{}
}

export async function migrateOfflineVault(owner:string,passphrase:string){
  if(selectedOwner!==owner||!offlineSessionExpiry(owner))throw new Error('Reconnect to migrate your downloads.');
  await unlockOfflineVault(owner,passphrase);
  const key=openVaults.get(owner);
  if(!key||selectedOwner!==owner)throw new Error('The active account changed.');
  const db=await open();
  if(selectedOwner!==owner)throw new Error('The active account changed.');
  const tx=db.transaction('keys','readwrite');
  const done=finished(tx);
  const store=tx.objectStore('keys');
  const read=store.get(owner);
  read.onsuccess=()=>{
    if(read.result?.epoch===key.epoch&&selectedOwner===owner)store.put(key,owner);
    else tx.abort();
  };
  await done;
  lockOfflineVault(owner);
}

const listingKey=(owner:string,folder:string|null)=>owner+'/'+(folder??'root');
const listingAAD=(key:string)=>new TextEncoder().encode('xid-file-index-v1:'+key);

import {mailIndexKey,legacyMailboxPath,offlineMailbox,type EditIndex,type MailIndex} from './offline-mail-index';
export async function readWebMailbox(owner:string,path:string){
  const index=await readWebDashboardRead(owner,owner+'/screen/'+mailIndexKey) as MailIndex|null;
  if(index)return offlineMailbox(index,path);
  return legacyMailboxPath(path)?readWebDashboardRead(owner,owner+'/screen/'+path):null;
}
export async function updateWebMailbox(owner:string,edit:EditIndex){
  const key=owner+'/screen/'+mailIndexKey;
  // A second tab may have received a fresher page during encryption.
  for(let attempt=0;attempt<3&&owner===selectedOwner&&offlineSessionExpiry(owner);attempt++){
    let version:string|undefined;
    const saved=await readWebDashboardRead(owner,key,value=>{version=value;}) as MailIndex|null;
    if(version===undefined)return;
    const next=edit(saved);
    if(!next||next===saved)return;
    try{await saveWebDashboardRead(owner,key,next,version);return;}
    catch(error){if(!(error instanceof CacheVersionConflict)||attempt===2)throw error;}
  }
}
class CacheVersionConflict extends Error {}

export async function saveWebFileIndex(owner:string,listing:OfflineDirectory){
  const {reconcileDirectory}=await import('./offline-file-index');
  const {markChangedCopies}=await import('./offline-copy-refresh');
  const previous=await readWebFileIndex(owner,listing.folder);
  const kept=await listOfflineTracks(owner);
  if(previous)await reconcileDirectory(previous,listing,
    id=>eraseFolder(owner,id),id=>removeOfflineTrack(owner,id),kept);
  markChangedCopies(owner,listing,kept);
  return saveWebDashboardRead(owner,listingKey(owner,listing.folder),listing);
}

export async function saveWebDashboardRead(owner:string,id:string,value:unknown,expected?:string){
  if(selectedOwner!==owner||!offlineSessionExpiry(owner))return;
  const serialized=JSON.stringify(value);
  const edits=id===owner+'/outbox/pending-edits-v1';
  if(!serialized||!edits&&serialized.length>1024*1024)return;
  const bytes=new TextEncoder().encode(serialized);
  if(edits&&bytes.byteLength>8*1024*1024)throw Error('Offline draft storage is full.');
  const key=await keyFor(owner,true);
  if(!key)return;
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:listingAAD(id)},
    key.key,bytes);
  const db=await open();
  if(selectedOwner!==owner||!offlineSessionExpiry(owner))return;
  const tx=db.transaction('listings','readwrite');
  const done=finished(tx);
  const table=tx.objectStore('listings');
  // Compare inside the same transaction, including in browsers without Web Locks.
  if(expected!==undefined){
    const current=await result(table.get(id));
    if(expected!==listingVersion(current)){
      await done;
      throw new CacheVersionConflict('Another window changed the offline draft. Reopen the file before saving.');
    }
  }
  table.put({owner,encrypted,iv,epoch:key.epoch},id);
  await done;
}

export async function readWebFileIndex(owner:string,folder:string|null){
  const listing=await readWebDashboardRead(owner,listingKey(owner,folder)) as OfflineDirectory|null;
  return listing?.folder===folder?listing:null;
}

function listingVersion(record?:{epoch:string;iv:Uint8Array}){
  return record?record.epoch+':'+record.iv.join('.'):'';
}
export async function readWebDashboardRead(owner:string,id:string,observe?:(version:string)=>void){
  if(!offlineSessionExpiry(owner))return null;
  const db=await open();
  const [record,stored]=await Promise.all([
    result(db.transaction('listings').objectStore('listings').get(id)),storedKey(owner)
  ]);
  const key=usableKey(owner,stored);
  if(!record){observe?.('');return null;}
  if(!key||record.epoch!==key.epoch){
    if(observe)throw Error('Offline drafts are locked.');
    return null;
  }
  observe?.(listingVersion(record));
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:listingAAD(id)},key.key,record.encrypted);
  if(!offlineSessionExpiry(owner))return null;
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

export function lockOfflineVault(owner:string){openVaults.delete(owner);}
export async function offlineVaultStatus(owner:string){
  const key=await storedKey(owner);
  return {enabled:!!key&&!('key' in key),unlocked:!!key&&!('key' in key)&&!!usableKey(owner,key),
    downloads:(await listOfflineTracks(owner)).length};
}

export async function listOfflineTracks(owner:string):Promise<OfflineTrack[]>{
  const db=await open();
  return result(db.transaction('tracks').objectStore('tracks').index('owner').getAll(owner));
}

export async function removeOfflineTrack(owner:string,id:string){
  const db=await open();
  const tx=db.transaction(['tracks','files','listings'],'readwrite');
  const done=finished(tx);
  tx.objectStore('listings').delete(owner+'/thumbnail/'+id);
  tx.objectStore('tracks').delete(index(owner,id));
  tx.objectStore('files').delete(index(owner,id));
  await done;
}

export async function clearOfflineTracks(owner:string){
  lockOfflineVault(owner);
  if(offlineVaultOwner()===owner){
    try{localStorage.removeItem(activeVaultKey);}catch{}
  }
  const db=await open();
  const tx=db.transaction(['tracks','files','keys','listings'],'readwrite');
  const done=finished(tx);
  tx.objectStore('keys').delete(owner);
  const listings=tx.objectStore('listings').index('owner').openCursor(owner);
  listings.onsuccess=()=>{const entry=listings.result;if(entry){entry.delete();entry.continue();}};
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
    !Number.isSafeInteger(value.leaseExpiresAt)||value.leaseExpiresAt<=Date.now()||value.leaseExpiresAt>Date.now()+31*24*60*60*1000){
    throw new Error('This file is unavailable for offline storage or exceeds 32 MB.');
  }
  return value;
}

export async function downloadOfflineTrack(owner:string,folder:string|null,id:string,signal:AbortSignal,
  progress:(received:number,size:number)=>void,storage:'music'|'file'='music'){
  const descriptor=safeDescriptor(await api('files/'+id+'?offlineDescriptor=2',undefined,'GET',signal),owner,folder,id,storage);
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
  const rendered=await collectPreview(descriptor.previewKind,descriptor.name,
    query=>api('files/'+id+'?'+query,undefined,'GET',signal));
  const jpeg=folder?await collectThumbnail(descriptor.previewKind,
    query=>api('files/'+id+'?'+query,undefined,'GET',signal)):undefined;
  const fresh=safeDescriptor(await api('files/'+id+'?offlineDescriptor=2',undefined,'GET',signal),owner,folder,id,storage);
  if(fresh.sha256!==digest)throw new Error('The file changed during the download.');
  const track:OfflineTrack={id,owner,folder,name:fresh.name,sha256:digest,size:received,leaseExpiresAt:fresh.leaseExpiresAt,mime,
    ...(storage==='file'?{storage}:{}),rendered:!!rendered};
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(track)},key.key,bytes);
  signal.throwIfAborted();

  const previewIv=crypto.getRandomValues(new Uint8Array(12));
  const previewData=rendered?new TextEncoder().encode(JSON.stringify(rendered)):undefined;
  let preview=previewData?{iv:previewIv,encrypted:await crypto.subtle.encrypt({
    name:'AES-GCM',iv:previewIv,additionalData:listingAAD(owner+'/preview/'+id+'/'+digest)
  },key.key,previewData)}:undefined;
  const db=await open();
  const thumbnailId=owner+'/thumbnail/'+id;
  const thumbnailIv=crypto.getRandomValues(new Uint8Array(12));
  const thumbnail=jpeg?{owner,epoch:key.epoch,iv:thumbnailIv,encrypted:await crypto.subtle.encrypt({
    name:'AES-GCM',iv:thumbnailIv,additionalData:listingAAD(thumbnailId)
  },key.key,new TextEncoder().encode(JSON.stringify({jpeg,checksum:digest,expires:track.leaseExpiresAt})))}:undefined;
  const tx=db.transaction(['tracks','files','keys','listings'],'readwrite');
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
      if(previewData&&fitsSavedPreview(tracks,id,previewData.byteLength))track.previewBytes=previewData.byteLength;
      else{preview=undefined;track.rendered=false;}
      if(thumbnail)tx.objectStore('listings').put(thumbnail,thumbnailId);
      else tx.objectStore('listings').delete(thumbnailId);
      records.put(track,index(owner,id));
      tx.objectStore('files').put({id,iv,encrypted,preview},index(owner,id));
    };
  };
  try{await done;}catch(error){throw new Error(rejection||(error instanceof Error?error.message:'Could not save this download.'));}
  return track;
}

async function offlineSource(owner:string,folder:string|null,id:string,storage:'music'|'file'){
  const db=await open();
  const tx=db.transaction(['tracks','files','keys']);
  const [track,file,stored]=await Promise.all([
    result(tx.objectStore('tracks').get(index(owner,id))) as Promise<OfflineTrack|undefined>,
    result(tx.objectStore('files').get(index(owner,id))) as Promise<Cipher|undefined>,
    result(tx.objectStore('keys').get(owner)) as Promise<StoredKey|undefined>,
  ]);
  const key=usableKey(owner,stored);
  if(!key||!track||track.owner!==owner||track.folder!==folder||(track.storage??'music')!==storage||
    track.leaseExpiresAt<=Date.now()||!file)return null;
  const connected=!webOffline();
  const expiry=connected?track.leaseExpiresAt:offlineSessionExpiry(owner);
  if(!expiry)return null;
  if(connected){
    const fresh=safeDescriptor(await api('files/'+id+'?offlineDescriptor=2'),owner,folder,id,storage);
    if(fresh.sha256!==track.sha256)return null;
  }
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:file.iv,additionalData:aad(track)},key.key,file.encrypted);
  if(bytes.byteLength!==track.size||Math.min(expiry,track.leaseExpiresAt)<=Date.now()||(await keyFor(owner))?.epoch!==key.epoch)return null;
  const preview:SavedPreview|undefined=file.preview?JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({
    name:'AES-GCM',iv:file.preview.iv,additionalData:listingAAD(owner+'/preview/'+id+'/'+track.sha256)
  },key.key,file.preview.encrypted))):undefined;
  if(offlineVaultOwner()!==owner||!offlineSessionExpiry(owner))return null;
  const blob=new Blob([bytes],{type:track.mime});
  const url=URL.createObjectURL(blob);
  return {url,blob,preview,expires:Math.min(expiry,track.leaseExpiresAt),sha256:track.sha256,dispose:()=>URL.revokeObjectURL(url)};
}

export const offlineMusicSource=(owner:string,folder:string,id:string)=>offlineSource(owner,folder,id,'music');
export const offlineFileSource=(owner:string,folder:string|null,id:string)=>offlineSource(owner,folder,id,'file');

export async function offlineMusicQueue(owner:string,folder:string,kind:'music'|'recordings'='music'){
  return (await listOfflineTracks(owner)).filter(item=>item.folder===folder&&(kind==='music'?!item.storage:item.storage==='file')&&item.leaseExpiresAt>Date.now());
}

export function webUploadStore(owner:string){
  const key=(id:string)=>owner+'/outbox/'+id;
  let revision:string|undefined;
  const edits='pending-edits-v1';
  return {
    id:()=>crypto.randomUUID(),
    get:(id:string)=>readWebDashboardRead(owner,key(id),id===edits?v=>{revision=v;}:undefined),
    put:(id:string,value:unknown)=>{
      if(id===edits&&revision===undefined)throw Error('Open the offline drafts first.');
      return saveWebDashboardRead(owner,key(id),value,id===edits?revision:undefined);
    },
    async remove(id:string){
      const db=await open();
      const tx=db.transaction('listings','readwrite');
      const done=finished(tx);
      tx.objectStore('listings').delete(key(id));
      await done;
    }
  };
}

export function forgetProtectedWebFolder(owner:string,folder:string){
  return purgeDirectoryIndex(()=>eraseFolder(owner,folder));
}
async function eraseFolder(owner:string,folder:string){
  const {forgetProtectedTree}=await import('./offline-file-index');
  await forgetProtectedTree(folder,id=>readWebFileIndex(owner,id),async id=>{
    const db=await open();
    const tx=db.transaction('listings','readwrite');
    const done=finished(tx);
    tx.objectStore('listings').delete(listingKey(owner,id));
    await done;
  },await listOfflineTracks(owner),id=>removeOfflineTrack(owner,id));
}

export async function forgetWebMessages(owner:string,paths:string[]){
  const db=await open();
  const tx=db.transaction('listings','readwrite');
  const done=finished(tx);
  for(const path of paths)tx.objectStore('listings').delete(owner+'/screen/'+path);
  await done;
}
