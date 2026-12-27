import {isEditJournal,isEditPath,maxListingBytes,webListing} from './listing-pages';
import {collectThumbnail,collectPreview,fitsSavedPreview,type SavedPreview} from './saved-preview';
import {purgeDirectoryIndex,type OfflineDirectory} from './offline-file-index';
import {api,webOffline} from './web-account';

export type OfflineTrack={
  id:string;owner:string;folder:string|null;name:string;size:number;sha256:string;leaseExpiresAt:number;mime:string;bodyExpiry?:number;
  storage?:'file';rendered?:boolean;previewBytes?:number;
};
import {checkLeases} from './offline-leases';
import {markStaleCopies,downloadsUpdated} from './offline-copy-refresh';
import {receiveDownload,requireDownloadSpace} from './offline-download';
import {awaitDownloadStore,downloadStorage,openBlocks,sealBlock} from './offline-blob.web';
const databaseName='xcenter-i-d-offline-music';
type StoreKey={key:CryptoKey;epoch:string};
type Vault={epoch:string;salt:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;check:ArrayBuffer};
type StoredKey=StoreKey|Vault;
const openVaults=new Map<string,StoreKey>();
const activeVaultKey='xid.offline.active-vault';
const offlineExpiryKey='xid.offline.session-expiry';
let selection=0;
let selectedOwner:string|undefined;
type Packet={iv:Uint8Array<ArrayBuffer>;encrypted:ArrayBuffer};
type Cipher={id:string;preview?:Packet}&(Packet|{blocks:Blob|ArrayBuffer});
type PrivateTrack=Pick<OfflineTrack,'id'|'owner'|'folder'|'previewBytes'|'rendered'>&{sealed:Packet;leaseExpiresAt:0};
type StoredTrack=OfflineTrack|PrivateTrack;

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
    const task=result(req).then(db=>{
      const release=()=>{if(dbTask===task)dbTask=undefined;};
      db.onversionchange=()=>{release();db.close();};
      db.onclose=release;
      return db;
    }).catch(error=>{if(dbTask===task)dbTask=undefined;throw error;});
    dbTask=task;
  }
  return dbTask;
}
const index=(owner:string,id:string)=>owner+'/'+id;
const aad=(entry:OfflineTrack)=>new TextEncoder().encode(JSON.stringify([
  entry.owner,entry.folder,entry.id,entry.sha256,entry.size,entry.bodyExpiry??entry.leaseExpiresAt,entry.mime,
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

// Collapse a burst of first writes into a single lookup/create. This is never
// a long-lived key cache. Reads and final commits still check the stored epoch.
let openingKey:{owner:string;generation:number;task:Promise<StoreKey|undefined>}|undefined;
async function keyFor(owner:string,create=false):Promise<StoreKey|undefined>{
  if(!create)return readOrCreateKey(owner);
  const generation=selection;
  if(openingKey?.owner===owner&&openingKey.generation===generation)return openingKey.task;
  const task=readOrCreateKey(owner,generation);
  openingKey={owner,generation,task};
  try{return await task;}
  finally{if(openingKey?.task===task)openingKey=undefined;}
}
async function readOrCreateKey(owner:string,generation?:number):Promise<StoreKey|undefined>{
  const stored=await storedKey(owner);
  const key=usableKey(owner,stored);
  if(stored&&!key)throw new Error('Unlock your previous downloads once in Settings to migrate them.');
  if(key||generation===undefined)return key;
  const current=()=>generation===selection&&owner===selectedOwner&&!!offlineSessionExpiry(owner);
  if(!current())return;
  const db=await open();
  const fresh={key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),
    epoch:crypto.randomUUID()};
  if(!current())return;
  try{
    const tx=db.transaction('keys','readwrite');
    const done=finished(tx);
    tx.objectStore('keys').add(fresh,owner);
    await done;
    return current()?fresh:undefined;
  }catch{
    // Another tab may have created it first. Never substitute an exportable
    // key or overwrite a key that another window has already started using.
    if(!current())return;
    const existing=await keyFor(owner);
    if(!existing)throw Error('This browser could not save the key for private offline storage.');
    return existing;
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
  const kept=await listOfflineTracks(owner,listing.folder);
  if(previous)await reconcileDirectory(previous,listing,
    id=>eraseFolder(owner,id),id=>removeOfflineTrack(owner,id),kept);
  markChangedCopies(owner,listing,kept);
  return saveWebDashboardRead(owner,listingKey(owner,listing.folder),listing);
}

export async function saveWebDashboardRead(owner:string,id:string,value:unknown,expected?:string){
  const generation=selection;
  const current=()=>selection===generation&&selectedOwner===owner&&!!offlineSessionExpiry(owner);
  if(!current()||!id.startsWith(owner+'/'))return;
  const serialized=JSON.stringify(value);
  const edits=isEditPath(id.slice(owner.length+1));
  const listing=webListing(owner,id);
  if(!serialized||!edits&&serialized.length>(listing?maxListingBytes:1024*1024))return;
  const bytes=new TextEncoder().encode(serialized);
  if(listing&&bytes.length>maxListingBytes)throw Error('Offline listing is too large.');
  if(edits&&bytes.byteLength>8*1024*1024)throw Error('Offline draft storage is full.');
  const key=await keyFor(owner,true);
  if(!key||!current())return;
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:listingAAD(id)},
    key.key,bytes);
  const db=await open();
  if(!current())return;
  const tx=db.transaction(['keys','listings'],'readwrite');
  const done=finished(tx);
  const table=tx.objectStore('listings');
  // Compare inside the same transaction, including in browsers without Web
  // Locks. A concurrent clear must not resurrect stale encrypted records.
  const lookup=tx.objectStore('keys').get(owner);
  const before=expected===undefined?undefined:table.get(id);
  let conflict=false,reset=false;
  (before??lookup).onsuccess=()=>{
    if(!current()||lookup.result?.epoch!==key.epoch){reset=true;return;}
    if(before&&expected!==listingVersion(before.result)){conflict=true;return;}
    table.put({owner,encrypted,iv,epoch:key.epoch},id);
  };
  await done;
  if(reset)throw Error('Offline storage was cleared.');
  if(conflict)throw new CacheVersionConflict('Another window changed the offline draft. Reopen the file before saving.');
}

export async function readWebFileIndex(owner:string,folder:string|null){
  const listing=await readWebDashboardRead(owner,listingKey(owner,folder)) as OfflineDirectory|null;
  return listing?.folder===folder?listing:null;
}

function listingVersion(record?:{epoch:string;iv:Uint8Array}){
  return record?record.epoch+':'+record.iv.join('.'):'';
}
export async function readWebDashboardRead(owner:string,id:string,observe?:(version:string)=>void){
  const generation=selection;
  if(!offlineSessionExpiry(owner)||!id.startsWith(owner+'/'))return null;
  const db=await open();
  const tx=db.transaction(['listings','keys']);
  const [record,stored]=await Promise.all([
    result(tx.objectStore('listings').get(id)),result(tx.objectStore('keys').get(owner))
  ]);
  const key=usableKey(owner,stored);
  if(selection!==generation||!offlineSessionExpiry(owner))return null;
  if(!record){observe?.('');return null;}
  if(record.owner!==owner)return null;
  if(!key||record.epoch!==key.epoch){
    if(observe)throw Error('Offline drafts are locked.');
    return null;
  }
  observe?.(listingVersion(record));
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:listingAAD(id)},key.key,record.encrypted);
  if(selection!==generation||!offlineSessionExpiry(owner))return null;
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

export function lockOfflineVault(owner:string){openVaults.delete(owner);}
export async function offlineVaultStatus(owner:string){
  const key=await storedKey(owner);
  return {enabled:!!key&&!('key' in key),unlocked:!!key&&!('key' in key)&&!!usableKey(owner,key),
    downloads:(await listOfflineTracks(owner)).length};
}

const metadataAAD=(owner:string,id:string)=>listingAAD(owner+'/kept-file-v2/'+id);
async function readTrack(owner:string,key:StoreKey,record:StoredTrack){
  if(record.owner!==owner||!validId(record.id))return null;
  if(!('sealed' in record))return {...record,bodyExpiry:undefined};
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.sealed.iv,
    additionalData:metadataAAD(owner,record.id)},key.key,record.sealed.encrypted);
  try{
    const track=JSON.parse(new TextDecoder().decode(bytes)) as OfflineTrack;
    if(track.id!==record.id||track.owner!==owner||track.folder!==record.folder)return null;
    return {...track,rendered:record.rendered,previewBytes:record.previewBytes};
  }finally{new Uint8Array(bytes).fill(0);}
}

// Thumbnail reads must obey the same renewed access as the media. Loading
// one descriptor avoids decrypting the payload or scanning a whole library.
export async function allowedThumbnail(owner:string,id:string,checksum:string,folder:string|null){
  if(!offlineSessionExpiry(owner)||!validId(id))return false;
  const db=await open();
  const key=await keyFor(owner);
  if(!key)return false;
  const row:StoredTrack|undefined=await result(db.transaction('tracks').objectStore('tracks').get(index(owner,id)));
  if(!row||row.id!==id)return false;
  const track=await readTrack(owner,key,row).catch(()=>null);
  return !!track&&track.folder===folder&&track.sha256===checksum&&track.leaseExpiresAt>Date.now()&&!!offlineSessionExpiry(owner);
}

export async function listOfflineTracks(owner:string,folder?:string|null):Promise<OfflineTrack[]>{
  if(!offlineSessionExpiry(owner))return [];
  const db=await open();
  const key=usableKey(owner,await storedKey(owner));
  if(!key)return [];
  const rows:StoredTrack[]=await result(db.transaction('tracks').objectStore('tracks').index('owner').getAll(owner));
  const candidates=folder===undefined?rows:rows.filter(row=>row.folder===folder);
  const items:OfflineTrack[]=[];
  for(let offset=0;offset<candidates.length;offset+=16){
    const group=await Promise.all(candidates.slice(offset,offset+16).map(row=>readTrack(owner,key,row).catch(()=>null)));
    if(!offlineSessionExpiry(owner))return [];
    for(const entry of group)if(entry)items.push(entry);
  }
  return items;
}

// Check the version read before the network call once more inside the
// write transaction. A different tab may already have removed the download,
// stored a newer copy, switched accounts or rotated its encryption key.
function sameRecord(a:StoredTrack,b:StoredTrack|undefined){
  if(!b||a.id!==b.id||a.owner!==b.owner||a.folder!==b.folder)return false;
  if('sealed' in a){
    if(!('sealed' in b))return false;
    return a.sealed.iv.length===b.sealed.iv.length && a.sealed.iv.every((n,i)=>n===b.sealed.iv[i]);
  }
  return !('sealed' in b)&&a.sha256===b.sha256&&a.size===b.size&&a.leaseExpiresAt===b.leaseExpiresAt;
}

export async function refreshWebLeases(owner:string,signal:AbortSignal,live:()=>boolean){
  const generation=selection;
  const active=()=>live()&&!signal.aborted&&selection===generation&&selectedOwner===owner&&!!offlineSessionExpiry(owner);
  if(!active())return;
  const db=await open();
  const key=await keyFor(owner);
  if(!key)return;
  const rows:StoredTrack[]=await result(db.transaction('tracks').objectStore('tracks').index('owner').getAll(owner));
  const before=new Map(rows.map(row=>[row.id,row]));
  const copies:OfflineTrack[]=[];
  for(let offset=0;offset<rows.length;offset+=16){
    if(!active())return;
    const batch=await Promise.all(rows.slice(offset,offset+16).map(row=>readTrack(owner,key,row).catch(()=>null)));
    for(const entry of batch)if(entry)copies.push(entry);
  }
  const decisions=await checkLeases(owner,copies,(path,data)=>api(path,data,'POST',signal),active);
  const changes:{record:StoredTrack;next?:PrivateTrack}[]=[];
  for(const decision of decisions){
    if(!active())return;
    const {copy,expires,result:status}=decision;
    const record=before.get(copy.id);
    if(!record)continue;
    if(status==='changed')markStaleCopies(owner,[copy.id]);
    if(status==='unavailable')changes.push({record});
    if(status!=='current'||copy.leaseExpiresAt===expires)continue;
    // Format v1 authenticated the old expiry with the body. Preserve that
    // input while storing the effective deadline in the sealed descriptor.
    const updated={...copy,bodyExpiry:'sealed' in record?copy.bodyExpiry:copy.leaseExpiresAt,leaseExpiresAt:expires};
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=new TextEncoder().encode(JSON.stringify(updated));
    try{
      const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:metadataAAD(owner,copy.id)},key.key,bytes);
      changes.push({record,next:{owner,id:copy.id,folder:copy.folder,leaseExpiresAt:0,
        sealed:{iv,encrypted},previewBytes:copy.previewBytes,rendered:copy.rendered}});
    }finally{bytes.fill(0);}
  }
  if(!active()||!changes.length)return;
  const tx=db.transaction(['tracks','keys','files','listings'],'readwrite');
  const done=finished(tx);
  const store=tx.objectStore('tracks');
  const lookup=tx.objectStore('keys').get(owner);
  let changed=false;
  lookup.onsuccess=()=>{
    if(!active()||lookup.result?.epoch!==key.epoch){tx.abort();return;}
    for(const {record,next} of changes){
      const id=index(owner,record.id);
      const read=store.get(id);
      read.onsuccess=()=>{
        if(!active()){tx.abort();return;}
        if(!sameRecord(record,read.result))return;
        if(next)store.put(next,id);
        else{
          store.delete(id);
          tx.objectStore('files').delete(id);
          tx.objectStore('listings').delete(owner+'/thumbnail/'+record.id);
        }
        changed=true;
      };
    }
  };
  await done;
  if(changed&&active())downloadsUpdated(owner);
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
  if(selectedOwner===owner)selection++;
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
    !/^[a-f0-9]{64}$/.test(value.sha256??'')||!Number.isSafeInteger(value.size)||value.size<1||
    !Number.isSafeInteger(value.leaseExpiresAt)||value.leaseExpiresAt<=Date.now()||value.leaseExpiresAt>Date.now()+31*24*60*60*1000){
    throw new Error('This file is unavailable for offline storage.');
  }
  return value;
}

export async function downloadOfflineTrack(owner:string,folder:string|null,id:string,signal:AbortSignal,
  progress:(received:number,size:number)=>void,storage:'music'|'file'='music'){
  const descriptor=safeDescriptor(await api('files/'+id+'?offlineDescriptor=2',undefined,'GET',signal),owner,folder,id,storage);
  if(!offlineSessionExpiry(owner))throw Error('Refresh this download while connected.');
  const available=await awaitDownloadStore(Promise.resolve(navigator.storage?.estimate?.()).catch(()=>undefined),signal,10000);
  requireDownloadSpace(descriptor.size,available?.quota===undefined?undefined:available.quota-(available.usage??0));
  const db=await awaitDownloadStore(open(),signal,10000);
  const format=await awaitDownloadStore(downloadStorage(db,descriptor.size),signal,10000);
  const key=await awaitDownloadStore(keyFor(owner,true),signal,15000);
  if(!key)throw new Error('Could not open private offline storage.');
  signal.throwIfAborted();
  if(!offlineSessionExpiry(owner)||descriptor.leaseExpiresAt<=Date.now())throw Error('Refresh this download while connected.');
  const response=await fetch('/account/files/'+id+(storage==='music'?'?media=1':''),{cache:'no-store',signal,redirect:'error'});
  const mime=storage==='file'?'application/octet-stream':response.headers.get('Content-Type')?.split(';')[0];
  if(!response.ok||!response.body||!mime||storage==='music'&&!mime.startsWith('audio/'))throw new Error('Could not download this file.');
  const pieces:Blob[]=[];
  const shape={...descriptor,mime,...(storage==='file'?{storage}:{})};
  const {received,digest}=await receiveDownload(response.body.getReader(),descriptor,signal,async (chunk,part)=>{
    if(!offlineSessionExpiry(owner)||descriptor.leaseExpiresAt<=Date.now())throw Error('Refresh this download while connected.');
    pieces.push(await sealBlock(key.key,shape,part,chunk));
  },progress);
  const sealed=new Blob(pieces);
  const blocks=format==='binary'?await sealed.arrayBuffer():sealed;
  const rendered=await collectPreview(descriptor.previewKind,descriptor.name,
    query=>api('files/'+id+'?'+query,undefined,'GET',signal));
  const jpeg=folder?await collectThumbnail(descriptor.previewKind,
    query=>api('files/'+id+'?'+query,undefined,'GET',signal)):undefined;
  const fresh=safeDescriptor(await api('files/'+id+'?offlineDescriptor=2',undefined,'GET',signal),owner,folder,id,storage);
  if(fresh.sha256!==digest||fresh.size!==received)throw new Error('The file changed during the download.');
  const track:OfflineTrack={id,owner,folder,name:fresh.name,sha256:digest,size:received,leaseExpiresAt:fresh.leaseExpiresAt,mime,
    ...(storage==='file'?{storage}:{}),rendered:!!rendered};
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:metadataAAD(owner,id)},
    key.key,new TextEncoder().encode(JSON.stringify(track)));
  signal.throwIfAborted();

  const previewIv=crypto.getRandomValues(new Uint8Array(12));
  const previewData=rendered?new TextEncoder().encode(JSON.stringify(rendered)):undefined;
  let preview=previewData?{iv:previewIv,encrypted:await crypto.subtle.encrypt({
    name:'AES-GCM',iv:previewIv,additionalData:listingAAD(owner+'/preview/'+id+'/'+digest)
  },key.key,previewData)}:undefined;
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
    const save=(tracks:StoredTrack[])=>{
      if(signal.aborted||!offlineSessionExpiry(owner)||track.leaseExpiresAt<=Date.now()){tx.abort();return;}
      if(previewData&&fitsSavedPreview(tracks,id,previewData.byteLength))track.previewBytes=previewData.byteLength;
      else{preview=undefined;track.rendered=false;}
      if(thumbnail)tx.objectStore('listings').put(thumbnail,thumbnailId);
      else tx.objectStore('listings').delete(thumbnailId);
      // Older dashboards treat the new format as expired, never as plaintext.
      const record:PrivateTrack={id,owner,folder,leaseExpiresAt:0,sealed:{iv,encrypted},
        previewBytes:track.previewBytes,rendered:track.rendered};
      try{
        records.put(record,index(owner,id));
        tx.objectStore('files').put({id,blocks,preview},index(owner,id));
      }catch{
        rejection='Could not save this download.';
        tx.abort();
      }
    };
    // Photos and raw files have no rendered preview budget to total.
    if(!previewData){save([]);return;}
    const list=records.index('owner').getAll(owner);
    list.onsuccess=()=>save(list.result);
  };
  try{await awaitDownloadStore(done,signal,120000,tx);}catch(error){
    signal.throwIfAborted();
    throw new Error(rejection||(error instanceof Error?error.message:'Could not save this download.'));
  }
  return track;
}

async function offlineSource(owner:string,folder:string|null,id:string,storage:'music'|'file'){
  const db=await open();
  const tx=db.transaction(['tracks','files','keys']);
  const [record,file,stored]=await Promise.all([
    result(tx.objectStore('tracks').get(index(owner,id))) as Promise<StoredTrack|undefined>,
    result(tx.objectStore('files').get(index(owner,id))) as Promise<Cipher|undefined>,
    result(tx.objectStore('keys').get(owner)) as Promise<StoredKey|undefined>,
  ]);
  const key=usableKey(owner,stored);
  if(!key||!record||record.id!==id||!file||file.id!==id||!offlineSessionExpiry(owner))return null;
  const track=await readTrack(owner,key,record);
  if(('blocks' in file)!==('sealed' in record&&track?.bodyExpiry===undefined))return null;
  if(!track||track.folder!==folder||(track.storage??'music')!==storage||track.leaseExpiresAt<=Date.now())return null;
  const connected=!webOffline();
  const expiry=connected?track.leaseExpiresAt:offlineSessionExpiry(owner);
  if(!expiry)return null;
  if(connected){
    const fresh=safeDescriptor(await api('files/'+id+'?offlineDescriptor=2'),owner,folder,id,storage);
    if(fresh.sha256!==track.sha256)return null;
  }
  const valid=()=>!!offlineSessionExpiry(owner)&&Date.now()<Math.min(expiry,track.leaseExpiresAt);
  const blob='blocks' in file
    ?await openBlocks(key.key,track,file.blocks,valid)
    :new Blob([await crypto.subtle.decrypt({name:'AES-GCM',iv:file.iv,additionalData:aad(track)},key.key,file.encrypted)],{type:track.mime});
  if(blob.size!==track.size||!valid()||(await keyFor(owner))?.epoch!==key.epoch)return null;
  const preview:SavedPreview|undefined=file.preview?JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({
    name:'AES-GCM',iv:file.preview.iv,additionalData:listingAAD(owner+'/preview/'+id+'/'+track.sha256)
  },key.key,file.preview.encrypted))):undefined;
  if(!valid()||(await keyFor(owner))?.epoch!==key.epoch)return null;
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
  const revisions=new Map<string,string>();
  return {
    id:()=>crypto.randomUUID(),
    get:(id:string)=>readWebDashboardRead(owner,key(id),isEditJournal(id)?v=>{revisions.set(id,v);}:undefined),
    put:(id:string,value:unknown)=>{
      const revision=revisions.get(id);
      if(isEditJournal(id)&&revision===undefined)throw Error('Open the offline drafts first.');
      return saveWebDashboardRead(owner,key(id),value,revision);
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
