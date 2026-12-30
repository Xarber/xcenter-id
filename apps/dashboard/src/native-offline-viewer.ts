// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef} from 'react';
import {CryptoDigestAlgorithm,digestStringAsync} from 'expo-crypto';
import {allowedDownload,localPreviewFile,readNativeAudioDetails,nativeUploadStore,readNativeDashboardRead,type DeviceOfflineTrack} from './native-offline-music';
import {offlineViewerAnswer,offlineMiss,parseViewerRead,parseViewerWrite,type OfflineViewerCopy} from './offline-viewer-reads';
import {pendingEdits,queueEdit} from './pending-edits';
import {requiresConnection} from './offline-dashboard-data';
import {hasLibraryTextEditor,type LibraryKind} from './media-library';
import {queuesTextEdits} from './offline-viewer-reads';
import {currentNativeSession,nativeOffline} from './native-account';
import type {SavedPreview} from './saved-preview';

export type NativeOfflineViewer={
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
  media:(id:string)=>Promise<string>;
  // Text saves are kept on the device and sync when the connection returns,
  // only in folders whose library kind the account API edits as text.
  queuesEdits:boolean;
};
const textLimit=2*1024*1024;
async function localRevision(id:string,base:string,text:string){
  try{
    const sha256=await digestStringAsync(CryptoDigestAlgorithm.SHA256,text);
    return {id,base,size:new TextEncoder().encode(text).byteLength,sha256};
  }catch{return undefined;} // A saved edit is durable even if preview recovery isn't available.
}

// The native counterpart of offline-viewer.web.ts: the online viewer reads
// downloaded files that are still verified for this account and folder.
export function useNativeOfflineViewer(token:string,owner:string|undefined,
  track:(id:string)=>DeviceOfflineTrack|undefined,files:ReadonlyMap<string,{name:string;kind?:LibraryKind;sha256?:string}>,
  folderKind?:string|null,expectedFolder?:string|null):NativeOfflineViewer|undefined{
  const lookup=useRef({track,files});
  lookup.current={track,files};
  const source=useMemo(()=>{
    if(!owner)return;
    const loads=new Map<string,Promise<{uri:string;folder:string|null;copy:OfflineViewerCopy}>>();
    const store=nativeUploadStore(owner,token);
    const load=async(id:string)=>{
      const saved=lookup.current.track(id);
      const entry=lookup.current.files.get(id);
      if(!saved||!entry||saved.owner!==owner||saved.sha256!==entry.sha256||!await allowedDownload(saved,token))throw offlineMiss();
      let task=loads.get(id);
      if(!task){
        task=(async()=>{
          const file=await localPreviewFile(saved,token);
          const {name,kind}=entry;
          const readable=!!kind&&hasLibraryTextEditor(kind,name)&&saved.size<=textLimit;
          const pending=readable?(await pendingEdits(owner,store).catch(()=>[])).find(edit=>edit.file===id):undefined;
          const text=readable?pending?.text??await file.text():undefined;
          const [cached,thumb]=await Promise.all([
            saved.rendered?readNativeDashboardRead(owner,token,'preview/'+id).catch(()=>null):null,
            readNativeDashboardRead(owner,token,'preview/thumb-'+id).catch(()=>null),
          ]) as [{checksum?:string;rendered?:SavedPreview}|null,{checksum?:string;jpeg?:string;expires?:number}|null];
          return {uri:file.uri,folder:saved.folder,copy:{name,sha256:saved.sha256,text,edited:!!pending,
            preview:!saved.storage
              ?{type:'music' as const,details:await readNativeAudioDetails(saved,token)??{},lyrics:saved.lyrics}
              :cached?.checksum===saved.sha256?cached.rendered:undefined,
            thumbnail:thumb?.checksum===saved.sha256&&saved.leaseExpiresAt>Date.now()?thumb.jpeg:undefined}};
        })();
        task.catch(()=>loads.delete(id));
        loads.set(id,task);
      }
      const loaded=await task;
      if(loaded.copy.sha256!==lookup.current.files.get(id)?.sha256||!await allowedDownload(saved,token)){
        loads.delete(id);throw offlineMiss();
      }
      return loaded;
    };
    return {
      queuesEdits:queuesTextEdits(folderKind),
      request:async(path:string,data?:object,method='GET',signal?:AbortSignal)=>{
        const write=parseViewerWrite(path,data,method);
        if(write){
          if(!nativeOffline()){
            // The connection disappeared during Save. Verify the lease and
            // original, without granting this online view a local file URL.
            const saved=lookup.current.track(write.id);
            const entry=lookup.current.files.get(write.id);
            if(!saved||!entry||!expectedFolder||saved.folder!==expectedFolder||
              saved.owner!==owner||!write.baseSha256||saved.sha256!==write.baseSha256||
              entry.sha256!==saved.sha256||saved.size>textLimit||!queuesTextEdits(folderKind,entry.name)||
              !await allowedDownload(saved,token)||!currentNativeSession(token))throw offlineMiss();
            signal?.throwIfAborted();
            const queued=await queueEdit(owner,store,{file:write.id,name:entry.name,folder:expectedFolder,
              baseSha256:saved.sha256,text:write.text},Date.now(),{previous:undefined});
            return {sha256:queued.baseSha256,queued:true,localRevision:await localRevision(write.id,queued.baseSha256,write.text)};
          }
          const {copy,folder}=await load(write.id);
          if(copy.text===undefined||!queuesTextEdits(folderKind,copy.name))throw new Error(requiresConnection());
          const queued=await queueEdit(owner,store,{file:write.id,name:copy.name,folder,
            baseSha256:write.baseSha256||copy.sha256,text:write.text},Date.now(),{previous:copy.edited?copy.text:undefined});
          copy.text=write.text;copy.edited=true;
          return {sha256:queued.baseSha256,queued:true,localRevision:await localRevision(write.id,queued.baseSha256,write.text)};
        }
        if(data||method!=='GET')throw new Error(requiresConnection());
        const read=parseViewerRead(path);
        if(!read)throw offlineMiss();
        if(read.query==='thumbnail=1'){
          // List thumbnails come from the saved JPEG; never open the file for them.
          const saved=lookup.current.track(read.id);
          const thumbnail=saved?.owner===owner?await readNativeDashboardRead(owner,token,'preview/thumb-'+read.id).catch(()=>null) as {checksum?:string;jpeg?:string;expires?:number}|null:null;
          if(saved&&saved.sha256===lookup.current.files.get(read.id)?.sha256&&thumbnail?.jpeg&&thumbnail.checksum===saved.sha256&&await allowedDownload(saved,token))return {preview:thumbnail.jpeg};
          throw offlineMiss();
        }
        const {copy}=await load(read.id);
        signal?.throwIfAborted();
        const answer=offlineViewerAnswer(read.query,copy);
        return read.query==='text=1'&&copy.edited&&copy.text!==undefined&&answer&&typeof answer==='object'?
          {...answer,localRevision:await localRevision(read.id,copy.sha256,copy.text)}:answer;
      },
      media:async(id:string)=>(await load(id)).uri,
      clear:()=>loads.clear(),
    };
  },[token,owner,folderKind,expectedFolder]);
  useEffect(()=>()=>source?.clear(),[source]);
  return source;
}
