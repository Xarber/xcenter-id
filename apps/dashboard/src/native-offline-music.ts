import {isDirectoryListing,isEditPath,listingPageChars,readListing,writeListing} from './listing-pages';
import {checkLeases,unchangedCopy} from './offline-leases';
import {markStaleCopies,downloadsUpdated} from './offline-copy-refresh';
import {receiveDownload,requireDownloadSpace} from './offline-download';
import {collectPreview,collectThumbnail,fitsSavedPreview,maxPreviewBytes} from './saved-preview';
import {purgeDirectoryIndex,type OfflineDirectory} from './offline-file-index';
import {requireOptionalNativeModule} from 'expo-modules-core';
import {Directory,File,Paths} from 'expo-file-system';
import {AESEncryptionKey,AESSealedData,aesEncryptAsync,aesDecryptAsync,CryptoDigestAlgorithm,digestStringAsync,getRandomBytesAsync,randomUUID} from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import {getNetworkStateAsync,NetworkStateType} from 'expo-network';
import {isAvailableAsync,shareAsync} from 'expo-sharing';
import {fetch} from 'expo/fetch';
import {catalogQueue,readCatalogKey,downloadId,descriptorLimit,decodeDescriptor,encodeDescriptor,orphanDownload,
  boundTrack,transferCatalog,type CatalogAccess,type CatalogKey,type DeviceOfflineTrack} from './native-download-catalog';
import {accountHost,nativeOffline,nativeRequest} from './native-account';

type Module={
  offlineDirectory?:(owner:string)=>Promise<string>;
  commitOfflineFile?:(owner:string,temporary:string,target:string)=>Promise<void>;
};
const bridge=()=>requireOptionalNativeModule<Module>('XIDFileDrop');
const bindingPrefix='xid.offline-music.';
const uuid=downloadId;
const hash=/^[a-f0-9]{64}$/;
const formats:Record<string,string>={
  'audio/mpeg':'mp3','audio/mp4':'m4a','audio/aac':'aac','audio/ogg':'ogg','audio/flac':'flac','audio/aiff':'aiff',
};
const active=new Map<string,AbortController>();
export type {DeviceOfflineTrack} from './native-download-catalog';
const credentialHash=(token:string)=>digestStringAsync(CryptoDigestAlgorithm.SHA256,token);

async function directory(owner:string){
  const module=bridge();
  if(!uuid.test(owner)||!module?.offlineDirectory||!module.commitOfflineFile){
    throw new Error('Offline music requires a compatible installed dashboard.');
  }
  return new Directory(await module.offlineDirectory(owner));
}

const nativeCacheKey=(token:string,path:string)=>credentialHash('offline:'+token+':'+path)
  .then(hash=>hash.slice(0,36)+'.json');

// The session is a random 256-bit bearer stored in SecureStore. Derive a
// separate key per entry. No token, key or logical path goes into the file.
async function snapshotKey(owner:string,token:string,path:string){
  const key=await credentialHash(JSON.stringify(['xid-dashboard-cache-v1',owner,token,path]));
  return AESEncryptionKey.import(key,'hex');
}

export async function saveNativeDashboardRead(owner:string,token:string,path:string,value:unknown){
  const serialized=JSON.stringify(value);
  if(serialized?.length>listingPageChars&&isDirectoryListing(path)){
    const temporary=new File(await directory(owner),'pending-'+randomUUID());
    const key=await snapshotKey(owner,token,path);
    try{
      temporary.create();
      const writer=temporary.open();
      try{
        await writeListing(writer,serialized,randomUUID(),async (page,additionalData)=>
          (await aesEncryptAsync(page,key,{additionalData})).combined('bytes'));
      }finally{writer.close();}
      await bridge()!.commitOfflineFile!(owner,temporary.name,await nativeCacheKey(token,path));
    }finally{if(temporary.exists)temporary.delete();}
    return;
  }
  const rendition=path.startsWith('preview/')&&!path.startsWith('preview/thumb-');
  const edits=isEditPath(path);
  if(!rendition&&!edits&&(!serialized||serialized.length>1024*1024)){
    if(path.startsWith('outbox/'))throw new Error('Offline draft exceeds storage limit.');
    return;
  }
  const bytes=new TextEncoder().encode(serialized);
  if((rendition||edits)&&(!bytes.length||bytes.length>maxPreviewBytes))throw new Error('Offline rendition exceeds storage limit.');
  const root=await directory(owner);
  const target=await nativeCacheKey(token,path);
  const temporary=new File(root,'pending-'+randomUUID());
  try{
    temporary.create();
    const sealed=await aesEncryptAsync(bytes,await snapshotKey(owner,token,path));
    await temporary.write('xid1:'+await sealed.combined('base64'));
    await bridge()!.commitOfflineFile!(owner,temporary.name,target);
  }finally{if(temporary.exists)temporary.delete();}
}

export async function readNativeDashboardRead(owner:string,token:string,path:string){
  const root=await directory(owner);
  const file=new File(root,await nativeCacheKey(token,path));
  if(!file.exists)return null;
  if(isDirectoryListing(path)&&file.size>listingPageChars){
    const reader=file.open();
    try{
      const key=await snapshotKey(owner,token,path);
      const value=await readListing(reader,reader.size??file.size,(data,additionalData)=>
        aesDecryptAsync(AESSealedData.fromCombined(data),key,{additionalData}));
      if(value!==undefined)return value;
    }finally{reader.close();}
  }
  const raw=await file.text();
  if(raw.startsWith('xid1:')){
    const bytes=await aesDecryptAsync(AESSealedData.fromCombined(raw.slice(5)),await snapshotKey(owner,token,path));
    try{return JSON.parse(new TextDecoder().decode(bytes));}
    finally{bytes.fill(0);}
  }
  // Existing outbox and index entries predate sealed snapshots. They are
  // replaced on the next save, without racing a newer network response.
  if(path===mailIndexKey||path==='support'||path.endsWith('/view')||path.startsWith('preview/'))return null;
  return JSON.parse(raw);
}

import {mailIndexKey,legacyMailboxPath,offlineMailbox,type EditIndex,type MailIndex} from './offline-mail-index';
export async function readNativeMailbox(owner:string,token:string,path:string){
  const index=await readNativeDashboardRead(owner,token,mailIndexKey) as MailIndex|null;
  if(index)return offlineMailbox(index,path);
  return legacyMailboxPath(path)?readNativeDashboardRead(owner,token,path):null;
}
export async function updateNativeMailbox(owner:string,token:string,edit:EditIndex){
  const saved=await readNativeDashboardRead(owner,token,mailIndexKey) as MailIndex|null;
  const next=edit(saved);
  if(next&&next!==saved)await saveNativeDashboardRead(owner,token,mailIndexKey,next);
}

export async function saveNativeFileIndex(owner:string,token:string,listing:OfflineDirectory){
  const {reconcileDirectory}=await import('./offline-file-index');
  const {markChangedCopies}=await import('./offline-copy-refresh');
  const previous=await readNativeFileIndex(owner,token,listing.folder);
  const candidates=new Set([...(previous?.files??[]),...listing.files].map(item=>item.id));
  const kept=candidates.size?await serialize(owner,()=>readTracks(owner,token,candidates)):[];
  if(previous)await reconcileDirectory(previous,listing,
    id=>eraseFolder(owner,token,id),id=>removeNativeTrack(owner,token,id),kept);
  markChangedCopies(owner,listing,kept);
  return saveNativeDashboardRead(owner,token,'files:'+String(listing.folder),listing);
}

export async function readNativeFileIndex(owner:string,token:string,folder:string|null){
  let listing=await readNativeDashboardRead(owner,token,'files:'+String(folder)) as OfflineDirectory|null;
  if(!listing){
    const root=await directory(owner);
    const legacy=new File(root,(await credentialHash('listing:'+token+':'+(folder??'root'))).slice(0,36)+'.json');
    if(legacy.exists)listing=JSON.parse(await legacy.text()) as OfflineDirectory;
  }
  return listing?.folder===folder?listing:null;
}

const serialize=catalogQueue();
const catalogStore={
  stored:async(token:string)=>SecureStore.getItemAsync(bindingPrefix+await credentialHash(token)),
  attach:async(token:string,value:string)=>SecureStore.setItemAsync(bindingPrefix+await credentialHash(token),
    value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
  detach:async(token:string)=>SecureStore.deleteItemAsync(bindingPrefix+await credentialHash(token))
};

export async function activeOfflineOwner(token:string){
  try{
    const encoded=await catalogStore.stored(token);
    if(!encoded)return null;
    if(downloadId.test(encoded))return encoded; // the original owner-only binding
    return readCatalogKey(JSON.parse(encoded)?.owner,encoded).owner;
  }catch{return null;}
}

async function catalogKey(owner:string,token:string,create=false):Promise<CatalogKey|null>{
  const encoded=await catalogStore.stored(token);
  if(!encoded&&!create)return null;
  if(!downloadId.test(owner))throw Error('The saved account does not match.');
  if(encoded&&encoded!==owner)return readCatalogKey(owner,encoded);
  const bytes=await getRandomBytesAsync(32);
  try{
    const value=JSON.stringify({version:1,owner,migrating:encoded===owner,
      secret:Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')});
    await catalogStore.attach(token,value);
    if(await catalogStore.stored(token)!==value)throw Error('Offline storage was cleared.');
    return readCatalogKey(owner,value);
  }finally{bytes.fill(0);}
}

function catalogAccess(key:CatalogKey):CatalogAccess{
  const derive=(id:string)=>snapshotKey(key.owner,key.secret,'download/'+id);
  return {
    seal:async(id,plain)=>(await aesEncryptAsync(plain,await derive(id))).combined('base64'),
    unseal:async(id,encrypted)=>aesDecryptAsync(AESSealedData.fromCombined(encrypted),await derive(id)),
  };
}

async function replaceDescriptor(root:Directory,track:DeviceOfflineTrack,access:CatalogAccess){
  const temp=new File(root,'pending-'+randomUUID());
  try{
    temp.create();
    await temp.write(await encodeDescriptor(track,track.owner,access));
    await bridge()!.commitOfflineFile!(track.owner,temp.name,track.id+'.json');
  }finally{if(temp.exists)temp.delete();}
}

function manifests(root:Directory){
  return root.list().filter((item):item is File=>item instanceof File&&
    item.name.endsWith('.json')&&downloadId.test(item.name.slice(0,-5)));
}

async function readTracks(owner:string,token:string,candidates?:ReadonlySet<string>){
  const key=await catalogKey(owner,token);
  if(!key)return [];
  const root=await directory(owner);
  const entries=candidates&&candidates.size<=40&&!key.migrating
    ?[...candidates].filter(id=>downloadId.test(id)).map(id=>new File(root,id+'.json'))
      .filter(item=>item.exists&&item.size<=descriptorLimit)
    :manifests(root).filter(item=>item.size<=descriptorLimit&&(!candidates||key.migrating||candidates.has(item.name.slice(0,-5))));
  const tracks:DeviceOfflineTrack[]=[];
  const access=catalogAccess(key);
  let interrupted=false;
  for(let offset=0;offset<entries.length;offset+=8){
    const batch=await Promise.all(entries.slice(offset,offset+8).map(async item=>{
      try{
        const {track,legacy}=await decodeDescriptor(await item.text(),owner,item.name.slice(0,-5),access,key.migrating);
        if(legacy)await replaceDescriptor(root,track,access);
        const payload=new File(root,track.file);
        return payload.exists&&payload.size===track.size?boundTrack(key,track):null;
      }catch{interrupted=true;return null;}
    }));
    for(const entry of batch)if(entry)tracks.push(entry);
  }
  if(await activeOfflineOwner(token)!==owner)return [];
  if(key.migrating&&!interrupted){
    await catalogStore.attach(token,JSON.stringify({...key,migrating:false}));
  }
  return candidates&&key.migrating?tracks.filter(track=>candidates.has(track.id)):tracks;
}

// Multiple list and player requests may arrive in the same frame. Coalesce
// live work only. Never cache resolved credentials or records in this map.
const scans=new Map<string,Promise<DeviceOfflineTrack[]>>();
export async function nativeOfflineTracks(owner:string,token:string):Promise<DeviceOfflineTrack[]>{
  const scope=owner+':'+token;
  const started=scans.get(scope);
  if(started)return started;
  const result=serialize(owner,()=>readTracks(owner,token));
  scans.set(scope,result);
  try{return await result;}
  finally{if(scans.get(scope)===result)scans.delete(scope);}
}

// Directory views only need their own file IDs. Share an already running
// full examination, otherwise let readTracks open just the matching manifests.
export async function nativeFolderTracks(owner:string,token:string,ids:ReadonlySet<string>){
  if(!ids.size)return [];
  const pending=scans.get(owner+':'+token);
  if(pending)return (await pending).filter(track=>ids.has(track.id));
  return serialize(owner,()=>readTracks(owner,token,ids));
}

async function applyLeases(owner:string,token:string,decisions:Awaited<ReturnType<typeof checkLeases<DeviceOfflineTrack>>>,
  live:()=>boolean){
  if(!decisions.length||!live())return [];
  const key=await catalogKey(owner,token);
  if(!key)return [];
  const access=catalogAccess(key);
  const root=await directory(owner);
  let changed=false;
  const kept:DeviceOfflineTrack[]=[];
  for(const entry of decisions){
    if(!live())break;
    const {copy,expires,result}=entry;
    const file=new File(root,copy.id+'.json');
    if(!file.exists||file.size>descriptorLimit)continue;
    const {track}=await decodeDescriptor(await file.text(),owner,copy.id,access);
    if(!unchangedCopy(boundTrack(key,track),copy)||!live())continue;
    if(result==='unavailable'){
      await deleteTrack(owner,token,track);
      changed=true;
      continue;
    }
    if(result==='changed')markStaleCopies(owner,[track.id]);
    if(result==='current'&&(expires!==track.leaseExpiresAt||track.leaseEpoch!==key.leaseEpoch)){
      track.leaseEpoch=key.leaseEpoch;
      track.leaseExpiresAt=expires;
      await replaceDescriptor(root,track,access);
      changed=true;
    }
    kept.push(track);
  }
  if(changed)downloadsUpdated(owner);
  return kept;
}

export async function refreshNativeLeases(owner:string,token:string,signal:AbortSignal,live:()=>boolean){
  if(!live())return;
  const copies=await nativeOfflineTracks(owner,token);
  const decisions=await checkLeases(owner,copies,
    (path,data)=>nativeRequest(path,token,data,'POST',signal,true),live);
  await serialize(owner,()=>applyLeases(owner,token,decisions.filter(entry=>
    entry.result==='unavailable'||entry.result==='changed'||entry.result==='current'&&entry.expires!==entry.copy.leaseExpiresAt
  ),live));
}

export async function replaceNativeDownloadSession(previous:{id:string;token:string},next:{id:string;token:string},
  publish:()=>Promise<void>){
  if(previous.id!==next.id||previous.token===next.token||!downloadId.test(next.id))
    throw Error('The saved account does not match.');
  const owner=next.id;
  cancelNativeDownload(owner);
  return serialize(owner,async()=>{
    // Rewrap cached renditions under the replacement session. Never move
    // session state, permissions or remote identity between accounts.
    // Do not put network calls in the sign-in critical path. No inherited
    // file will open until refreshNativeLeases validates its new epoch.
    const tracks=await readTracks(owner,previous.token);
    for(const track of tracks){
      for(const path of ['preview/thumb-'+track.id,...(track.rendered?['preview/'+track.id]:[])]){
        const value=await readNativeDashboardRead(owner,previous.token,path).catch(()=>null);
        if(value?.checksum===track.sha256)await saveNativeDashboardRead(owner,next.token,path,value);
      }
    }
    await transferCatalog(previous,next,catalogStore,publish,randomUUID());
  });
}

function verifyDescriptor(value:any,owner:string,folder:string|null,id:string,storage:'music'|'file'){
  if(value?.owner!==owner||value.id!==id||value.folder!==folder||(value.kind==='music')!==(storage==='music')||
    !uuid.test(id)||folder!==null&&!uuid.test(folder)||typeof value.name!=='string'||value.name.length>200||
    !hash.test(value.sha256??'')||!Number.isSafeInteger(value.size)||value.size<1||
    !Number.isSafeInteger(value.leaseExpiresAt)||value.leaseExpiresAt<=Date.now()||value.leaseExpiresAt>Date.now()+31*24*60*60*1000){
    throw new Error('This file is unavailable for offline storage.');
  }
  return value;
}

// A batch shares one controller. One orphan sweep per batch is sufficient
// because publication is serialized and unfinished downloads are cleaned below.
const swept=new WeakSet<AbortController>();
export async function downloadNativeTrack(owner:string,token:string,folder:string|null,id:string,wifiOnly:boolean,
  onProgress:(received:number,size:number)=>void,favorite=false,storage:'music'|'file'='music',operation=new AbortController()){
  if(active.has(owner))throw new Error('An offline download is already running.');
  const {signal}=operation;
  signal.throwIfAborted();
  active.set(owner,operation);
  let media:File|undefined,descriptor:File|undefined,art:File|undefined;
  try{
    if(wifiOnly&&(await getNetworkStateAsync()).type!==NetworkStateType.WIFI)throw new Error('Connect to Wi-Fi to continue.');
    const root=await directory(owner);
    const query='files/'+id+'?offlineDescriptor=2';
    const expected=verifyDescriptor(await nativeRequest(query,token,undefined,'GET',signal),owner,folder,id,storage);
    const deviceKey=await serialize(owner,async()=>{
      signal.throwIfAborted();
      const kg=await catalogKey(owner,token,true);
      if(!kg)throw Error('Offline storage was cleared.');
      return kg;
    });
    if(!swept.has(operation)){
      const entries=root.list();
      const published=new Set(entries.filter(item=>item instanceof File&&item.name.endsWith('.json'))
        .map(item=>item.name.slice(0,-5)));
      for(const entry of entries){
        if(entry instanceof File&&orphanDownload(entry.name,published,entry.modificationTime))entry.delete();
      }
      swept.add(operation);
    }
    signal.throwIfAborted();
    if(await activeOfflineOwner(token)!==owner)throw new Error('Offline storage was cleared.');
    requireDownloadSpace(expected.size,Paths.availableDiskSpace);

    const response=await fetch(accountHost+'/account/files/'+id+(storage==='music'?'?media=1':''),{
      method:'GET',credentials:'omit',signal,redirect:'error',
      headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'},
    });
    const suffix=storage==='file'?'bin':formats[response.headers.get('Content-Type')?.split(';')[0]??''];
    if(!response.ok||!response.body||!suffix||response.url&&!response.url.startsWith(accountHost+'/account/files/')){
      throw new Error('Could not download this file.');
    }
    media=new File(root,'pending-'+randomUUID());
    media.create();
    const writer=media.open();
    let received:number,checksum:string;
    try{
      const result=await receiveDownload(response.body.getReader(),expected,signal,
        async chunk=>{await writer.writeBytes(chunk);},onProgress);
      received=result.received;
      checksum=result.digest;
    }finally{
      writer.close();
    }
    if(media.size!==received)throw new Error('The file download is incomplete.');
    const file=id+'-'+checksum+'.'+suffix;
    const track:DeviceOfflineTrack={id,owner,folder,name:expected.name,size:received,sha256:checksum,
      leaseExpiresAt:expected.leaseExpiresAt,leaseEpoch:deviceKey.leaseEpoch,file,favorite,...(storage==='file'?{storage}:{})};
    const audio=storage==='music'?await nativeRequest('files/'+id+'?audioMetadata=1',token,undefined,'GET',signal).catch(()=>null):null;
    const label=(value:unknown)=>typeof value==='string'?value.slice(0,200):undefined;
    track.title=label(audio?.title);
    track.artist=label(audio?.artist);
    track.album=label(audio?.album);
    if(typeof audio?.artwork==='string'&&audio.artwork.length<=352000&&/^[A-Za-z0-9+/]+={0,2}$/.test(audio.artwork)){
      const content=Uint8Array.from(atob(audio.artwork),char=>char.charCodeAt(0));
      if(content[0]===0xff&&content[1]===0xd8&&content.at(-2)===0xff&&content.at(-1)===0xd9){
        art=new File(root,'pending-'+randomUUID());
        art.create();
        await art.write(content);
        track.artwork=id+'-'+checksum+'.jpg';
      }
    }
    const textual=storage==='music'?await nativeRequest('files/'+id+'?lyrics=1',token,undefined,'GET',signal).catch(()=>null):null;
    if(textual?.lyrics&&JSON.stringify(textual.lyrics).length<=24*1024)track.lyrics=textual.lyrics;
    const rendered=storage==='file'?await collectPreview(expected.previewKind,expected.name,
      part=>nativeRequest('files/'+id+'?'+part,token,undefined,'GET',signal)):undefined;
    const jpeg=folder?await collectThumbnail(expected.previewKind,
      part=>nativeRequest('files/'+id+'?'+part,token,undefined,'GET',signal)):undefined;
    const latest=verifyDescriptor(await nativeRequest(query,token,undefined,'GET',signal),owner,folder,id,storage);
    if(latest.sha256!==checksum||latest.size!==received)throw new Error('The file changed during download.');
    track.name=latest.name;
    track.leaseExpiresAt=latest.leaseExpiresAt;
    if(jpeg){
      signal.throwIfAborted();
      await saveNativeDashboardRead(owner,token,'preview/thumb-'+id,{checksum,jpeg,expires:latest.leaseExpiresAt}).catch(()=>{});
    }
    // Only rendered documents require the owner-wide preview budget. For
    // photos and other raw files, look up the previous descriptor directly.
    const tracks=rendered?await nativeOfflineTracks(owner,token):
      await nativeFolderTracks(owner,token,new Set([id]));
    const previous=tracks.find(item=>item.id===id);
    if(rendered){
      signal.throwIfAborted();
      const previewBytes=new TextEncoder().encode(JSON.stringify(rendered)).byteLength;
      if(fitsSavedPreview(tracks,id,previewBytes)){
        await saveNativeDashboardRead(owner,token,'preview/'+id,{checksum,rendered})
          .then(()=>{track.rendered=true;track.previewBytes=previewBytes;}).catch(()=>{});
      }
    }
    descriptor=new File(root,'pending-'+randomUUID());
    descriptor.create();
    await descriptor.write(await encodeDescriptor(track,owner,catalogAccess(deviceKey)));
    const commit=bridge()?.commitOfflineFile;
    if(!commit)throw new Error('Offline music requires a compatible installed dashboard.');
    await serialize(owner,async()=>{
      signal.throwIfAborted();
      const current=await catalogKey(owner,token);
      if(!current||current.secret!==deviceKey.secret||current.leaseEpoch!==deviceKey.leaseEpoch||
        latest.leaseExpiresAt<=Date.now())throw Error('Offline storage was cleared.');
      signal.throwIfAborted();
      // Publish all payloads and then the pointer under the same queue.
      // A concurrent lease removal cannot delete a newly committed payload.
      await commit(owner,media!.name,file);
      if(art&&track.artwork)await commit(owner,art.name,track.artwork);
      await commit(owner,descriptor!.name,id+'.json');
    });
    if(previous?.rendered&&!track.rendered){
      const stale=new File(root,await nativeCacheKey(token,'preview/'+id));
      if(stale.exists)stale.delete();
    }
    if(previous&&previous.file!==file){
      const old=new File(root,previous.file);
      if(old.exists)old.delete();
      const oldArt=new File(root,previous.id+'-'+previous.sha256+'.jpg');
      if(oldArt.exists)oldArt.delete();
    }
    return track;
  }finally{
    try{if(media?.exists)media.delete();}catch{}
    try{if(descriptor?.exists)descriptor.delete();}catch{}
    try{if(art?.exists)art.delete();}catch{}
    if(active.get(owner)===operation)active.delete(owner);
  }
}

export function cancelNativeDownload(owner:string){active.get(owner)?.abort();}
export const nativeDownloadRunning=(owner:string)=>active.has(owner);

export async function allowedDownload(track:DeviceOfflineTrack,token:string){
  if(track.leaseExpiresAt<=Date.now()||!downloadId.test(track.id))return false;
  const [current]=await serialize(track.owner,()=>readTracks(track.owner,token,new Set([track.id])));
  return !!current&&current.id===track.id&&current.sha256===track.sha256&&current.folder===track.folder&&
    current.file===track.file&&current.leaseExpiresAt>Date.now()&&track.leaseExpiresAt>Date.now();
}

export async function getNativeOfflineSource(track:DeviceOfflineTrack,token:string,kind:'music'|'recordings'='music'){
  if(kind==='recordings'?track.storage!=='file':!!track.storage)return null;
  if(!await allowedDownload(track,token))return null;
  const file=new File(await directory(track.owner),track.file);
  return file.exists&&file.size===track.size?file.uri:null;
}

export async function exportNativeOfflineFile(track:DeviceOfflineTrack,token:string,signal:AbortSignal){
  if(!await allowedDownload(track,token))
    throw new Error('Refresh this download while connected.');
  if(!await isAvailableAsync())throw new Error('Saving a copy is unavailable.');
  const network=await getNetworkStateAsync().catch(()=>null);
  if(!nativeOffline()&&network?.isConnected!==false&&network?.isInternetReachable!==false){
    const current=verifyDescriptor(await nativeRequest('files/'+track.id+'?offlineDescriptor=2',
      token,undefined,'GET',signal),track.owner,track.folder,track.id,track.storage==='file'?'file':'music');
    if(current.sha256!==track.sha256)throw new Error('Refresh this download while connected.');
  }
  const file=new File(await directory(track.owner),track.file);
  if(!file.exists||file.size!==track.size||!await allowedDownload(track,token))
    throw new Error('Refresh this download while connected.');
  signal.throwIfAborted();
  const output=new Directory(Paths.cache,'xid-offline-export-'+randomUUID());
  output.create();
  try{
    const name=track.name.replace(/[\\/:\u0000-\u001f]/g,'_');
    const copy=new File(output,!name||name==='.'||name==='..'?'download':name);
    file.copy(copy);
    signal.throwIfAborted();
    await shareAsync(copy.uri);
  }finally{if(output.exists)output.delete();}
}

export async function getNativeOfflineArtwork(track:DeviceOfflineTrack,token:string){
  const filename=track.id+'-'+track.sha256+'.jpg';
  if(track.artwork!==filename||!await allowedDownload(track,token))return null;
  const file=new File(await directory(track.owner),filename);
  return file.exists&&file.size>0&&file.size<=264000?file.uri:null;
}

export async function readNativeAudioDetails(track:DeviceOfflineTrack,token:string){
  const uri=await getNativeOfflineArtwork(track,token);
  const artwork=uri?await new File(uri).base64().catch(()=>undefined):undefined;
  if(!await allowedDownload(track,token))return null;
  return {title:track.title,artist:track.artist,album:track.album,artwork};
}

export async function removeNativeTrack(owner:string,token:string,id:string){
  await serialize(owner,async()=>{
    const [track]=await readTracks(owner,token,new Set([id]));
    if(track&&track.id===id)await deleteTrack(owner,token,track);
  });
}

async function deleteTrack(owner:string,token:string,track:DeviceOfflineTrack){
  const root=await directory(owner);
  const id=track.id;
  const manifest=new File(root,id+'.json'),file=new File(root,track.file);
  const preview=new File(root,await nativeCacheKey(token,'preview/'+id));
  if(preview.exists)preview.delete();
  const thumb=new File(root,await nativeCacheKey(token,'preview/thumb-'+id));
  if(thumb.exists)thumb.delete();
  if(manifest.exists)manifest.delete();
  if(file.exists)file.delete();
  const art=new File(root,track.id+'-'+track.sha256+'.jpg');
  if(art.exists)art.delete();
}

export async function clearNativeDownloads(owner:string,token:string){
  cancelNativeDownload(owner);
  await serialize(owner,async()=>{
    if(await activeOfflineOwner(token)===owner)await catalogStore.detach(token);
    const root=await directory(owner);
    if(root.exists)root.delete();
  });
}

export function hasNativeOfflineStore(){
  const module=bridge();
  return !!(module?.offlineDirectory&&module.commitOfflineFile);
}

export function nativeUploadStore(owner:string,token:string){
  return {
    id:()=>randomUUID(),
    get:(id:string)=>readNativeDashboardRead(owner,token,'outbox/'+id),
    put:(id:string,value:unknown)=>saveNativeDashboardRead(owner,token,'outbox/'+id,value),
    async remove(id:string){
      const file=new File(await directory(owner),await nativeCacheKey(token,'outbox/'+id));
      if(file.exists)file.delete();
    }
  };
}

export function forgetProtectedNativeFolder(owner:string,token:string,folder:string){
  return purgeDirectoryIndex(()=>eraseFolder(owner,token,folder));
}
async function eraseFolder(owner:string,token:string,folder:string){
  const {forgetProtectedTree}=await import('./offline-file-index');
  const root=await directory(owner);
  await forgetProtectedTree(folder,id=>readNativeFileIndex(owner,token,id),async id=>{
    const names=[await nativeCacheKey(token,'files:'+id),
      (await credentialHash('listing:'+token+':'+id)).slice(0,36)+'.json'];
    for(const name of names){
      const file=new File(root,name);
      if(file.exists)file.delete();
    }
  },await nativeOfflineTracks(owner,token),id=>removeNativeTrack(owner,token,id));
}

export async function localPreviewFile(track:DeviceOfflineTrack,token:string){
  if(!nativeOffline()||!await allowedDownload(track,token))
    throw new Error('Refresh this download while connected.');
  return new File(await directory(track.owner),track.file);
}

export async function forgetNativeMessages(owner:string,token:string,paths:string[]){
  const root=await directory(owner);
  for(const path of paths){
    const file=new File(root,await nativeCacheKey(token,path));
    if(file.exists)file.delete();
  }
}
