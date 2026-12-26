import {collectPreview,collectThumbnail,fitsSavedPreview,maxPreviewBytes} from './saved-preview';
import {purgeDirectoryIndex,type OfflineDirectory} from './offline-file-index';
import {requireOptionalNativeModule} from 'expo-modules-core';
import {Directory,File,Paths} from 'expo-file-system';
import {AESEncryptionKey,AESSealedData,aesEncryptAsync,aesDecryptAsync,CryptoDigestAlgorithm,digest,digestStringAsync,randomUUID} from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import {getNetworkStateAsync,NetworkStateType} from 'expo-network';
import {isAvailableAsync,shareAsync} from 'expo-sharing';
import {fetch} from 'expo/fetch';
import type {LyricDocument} from './lyrics-player';
import {accountHost,nativeOffline,nativeRequest} from './native-account';

type Module={
  offlineDirectory?:(owner:string)=>Promise<string>;
  commitOfflineFile?:(owner:string,temporary:string,target:string)=>Promise<void>;
};
const bridge=()=>requireOptionalNativeModule<Module>('XIDFileDrop');
const bindingPrefix='xid.offline-music.';
const maximumFile=32*1024*1024;
const maximumAccount=256*1024*1024;
const maximumTracks=128;
const uuid=/^[a-f0-9-]{36}$/;
const hash=/^[a-f0-9]{64}$/;
const formats:Record<string,string>={
  'audio/mpeg':'mp3','audio/mp4':'m4a','audio/aac':'aac','audio/ogg':'ogg','audio/flac':'flac','audio/aiff':'aiff',
};
const active=new Map<string,AbortController>();
export type DeviceOfflineTrack={id:string;owner:string;folder:string|null;name:string;size:number;sha256:string;
  leaseExpiresAt:number;file:string;storage?:'file';rendered?:boolean;previewBytes?:number;favorite?:boolean;title?:string;artist?:string;album?:string;
  lyrics?:LyricDocument;artwork?:string};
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
  const rendition=path.startsWith('preview/')&&!path.startsWith('preview/thumb-');
  const edits=path==='outbox/pending-edits-v1';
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
  const kept=await nativeOfflineTracks(owner,token);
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

export async function activeOfflineOwner(token:string){
  try{
    const owner=await SecureStore.getItemAsync(bindingPrefix+await credentialHash(token));
    return owner&&uuid.test(owner)?owner:null;
  }catch{return null;}
}

export async function nativeOfflineTracks(owner:string,token:string):Promise<DeviceOfflineTrack[]>{
  if(await activeOfflineOwner(token)!==owner)return [];
  const root=await directory(owner);
  return (await Promise.all(root.list().flatMap(item=>{
    if(!(item instanceof File)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/.test(item.name)||item.size>64*1024)return [];
    return [(async()=>{
      try{
        const track=JSON.parse(await item.text()) as DeviceOfflineTrack;
        const extensions=track.storage==='file'?['bin']:Object.values(formats);
        if(track.owner!==owner||!uuid.test(track.id)||track.folder!==null&&!uuid.test(track.folder)||!hash.test(track.sha256)||
          item.name!==track.id+'.json'||!extensions.some(ext=>track.file===track.id+'-'+track.sha256+'.'+ext)||
          !Number.isSafeInteger(track.size)||track.size<1||track.size>maximumFile||
          !Number.isFinite(track.leaseExpiresAt)||typeof track.name!=='string')return null;
        const payload=new File(root,track.file);
        return payload.exists&&payload.size===track.size?track:null;
      }catch{return null;}
    })()];
  }))).flatMap(track=>track?[track]:[]);
}

function verifyDescriptor(value:any,owner:string,folder:string|null,id:string,storage:'music'|'file'){
  if(value?.owner!==owner||value.id!==id||value.folder!==folder||(value.kind==='music')!==(storage==='music')||
    !uuid.test(id)||folder!==null&&!uuid.test(folder)||typeof value.name!=='string'||value.name.length>200||
    !hash.test(value.sha256??'')||!Number.isSafeInteger(value.size)||value.size<1||value.size>maximumFile||
    !Number.isSafeInteger(value.leaseExpiresAt)||value.leaseExpiresAt<=Date.now()||value.leaseExpiresAt>Date.now()+31*24*60*60*1000){
    throw new Error('This file is unavailable for offline storage or exceeds 32 MB.');
  }
  return value;
}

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
    const key=bindingPrefix+await credentialHash(token);
    signal.throwIfAborted();
    await SecureStore.setItemAsync(key,owner,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    const tracks=await nativeOfflineTracks(owner,token);
    const previous=tracks.find(item=>item.id===id);
    if(!previous&&tracks.length>=maximumTracks)throw new Error('Remove downloads to stay within the 128-file offline limit.');
    const retained=new Set(tracks.flatMap(track=>[track.file,track.artwork]));
    for(const entry of root.list()){
      if(entry instanceof File&&!retained.has(entry.name)&&
        (!entry.name.startsWith('pending-')||!!entry.modificationTime&&Date.now()-entry.modificationTime>86400000)&&
        /^(?:pending-[a-f0-9-]{36}|[a-f0-9-]{36}-[a-f0-9]{64}\.(?:mp3|m4a|aac|ogg|flac|aiff|jpg|bin))$/.test(entry.name)){
        entry.delete();
      }
    }
    const total=tracks.reduce((sum,item)=>sum+(item.id===id?0:item.size),0);
    if(total+expected.size>maximumAccount)throw new Error('Remove downloads to stay within the 256 MB offline limit.');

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
    const reader=response.body.getReader();
    let received=0;
    try{
      while(true){
        const chunk=await reader.read();
        if(chunk.done)break;
        received+=chunk.value.byteLength;
        if(received>expected.size)throw new Error('The file changed during download.');
        await writer.writeBytes(chunk.value);
        onProgress(received,expected.size);
      }
    }finally{
      writer.close();
      await reader.cancel().catch(()=>{});
    }
    if(received!==expected.size)throw new Error('The file download is incomplete.');
    const checksum=Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256,await media.bytes())),
      value=>value.toString(16).padStart(2,'0')).join('');
    if(checksum!==expected.sha256)throw new Error('The downloaded bytes did not match the file.');
    const file=id+'-'+checksum+'.'+suffix;
    const track:DeviceOfflineTrack={id,owner,folder,name:expected.name,size:received,sha256:checksum,
      leaseExpiresAt:expected.leaseExpiresAt,file,favorite,...(storage==='file'?{storage}:{})};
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
    if(latest.sha256!==checksum)throw new Error('The file changed during download.');
    track.name=latest.name;
    track.leaseExpiresAt=latest.leaseExpiresAt;
    if(jpeg){
      signal.throwIfAborted();
      await saveNativeDashboardRead(owner,token,'preview/thumb-'+id,{checksum,jpeg,expires:latest.leaseExpiresAt}).catch(()=>{});
    }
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
    await descriptor.write(JSON.stringify(track));
    const commit=bridge()?.commitOfflineFile;
    if(!commit)throw new Error('Offline music requires a compatible installed dashboard.');
    signal.throwIfAborted();
    if(await activeOfflineOwner(token)!==owner)throw new Error('Offline storage was cleared.');
    signal.throwIfAborted();
    await commit(owner,media.name,file);
    if(art&&track.artwork)await commit(owner,art.name,track.artwork);
    signal.throwIfAborted();
    await commit(owner,descriptor.name,id+'.json');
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

export async function getNativeOfflineSource(track:DeviceOfflineTrack,token:string,kind:'music'|'recordings'='music'){
  if(kind==='recordings'?track.storage!=='file':!!track.storage)return null;
  if(track.leaseExpiresAt<=Date.now()||await activeOfflineOwner(token)!==track.owner)return null;
  const file=new File(await directory(track.owner),track.file);
  return file.exists&&file.size===track.size?file.uri:null;
}

export async function exportNativeOfflineFile(track:DeviceOfflineTrack,token:string,signal:AbortSignal){
  if(track.leaseExpiresAt<=Date.now()||await activeOfflineOwner(token)!==track.owner)
    throw new Error('Refresh this download while connected.');
  if(!await isAvailableAsync())throw new Error('Saving a copy is unavailable.');
  const network=await getNetworkStateAsync().catch(()=>null);
  if(!nativeOffline()&&network?.isConnected!==false&&network?.isInternetReachable!==false){
    const current=verifyDescriptor(await nativeRequest('files/'+track.id+'?offlineDescriptor=2',
      token,undefined,'GET',signal),track.owner,track.folder,track.id,track.storage==='file'?'file':'music');
    if(current.sha256!==track.sha256)throw new Error('Refresh this download while connected.');
  }
  const file=new File(await directory(track.owner),track.file);
  if(!file.exists||file.size!==track.size||await activeOfflineOwner(token)!==track.owner||track.leaseExpiresAt<=Date.now())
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
  if(track.artwork!==filename||track.leaseExpiresAt<=Date.now()||await activeOfflineOwner(token)!==track.owner)return null;
  const file=new File(await directory(track.owner),filename);
  return file.exists&&file.size>0&&file.size<=264000?file.uri:null;
}

export async function readNativeAudioDetails(track:DeviceOfflineTrack,token:string){
  const uri=await getNativeOfflineArtwork(track,token);
  const artwork=uri?await new File(uri).base64().catch(()=>undefined):undefined;
  if(track.leaseExpiresAt<=Date.now()||await activeOfflineOwner(token)!==track.owner)return null;
  return {title:track.title,artist:track.artist,album:track.album,artwork};
}

export async function removeNativeTrack(owner:string,token:string,id:string){
  const track=(await nativeOfflineTracks(owner,token)).find(item=>item.id===id);
  if(!track)return;
  const root=await directory(owner);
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
  if(await activeOfflineOwner(token)===owner)await SecureStore.deleteItemAsync(bindingPrefix+await credentialHash(token));
  const root=await directory(owner);
  if(root.exists)root.delete();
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
  const current=(await nativeOfflineTracks(track.owner,token)).find(item=>item.id===track.id);
  if(!nativeOffline()||!current||current.folder!==track.folder||current.sha256!==track.sha256||
    current.leaseExpiresAt<=Date.now()||current.leaseExpiresAt!==track.leaseExpiresAt)
    throw new Error('Refresh this download while connected.');
  return new File(await directory(current.owner),current.file);
}

export async function forgetNativeMessages(owner:string,token:string,paths:string[]){
  const root=await directory(owner);
  for(const path of paths){
    const file=new File(root,await nativeCacheKey(token,path));
    if(file.exists)file.delete();
  }
}
