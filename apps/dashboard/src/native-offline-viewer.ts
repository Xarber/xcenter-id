// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef} from 'react';
import {localPreviewFile,readNativeAudioDetails,nativeUploadStore,readNativeDashboardRead,type DeviceOfflineTrack} from './native-offline-music';
import {offlineViewerAnswer,offlineMiss,parseViewerRead,parseViewerWrite,type OfflineViewerCopy} from './offline-viewer-reads';
import {pendingEdits,queueEdit} from './pending-edits';
import {requiresConnection} from './offline-dashboard-data';
import {hasLibraryTextEditor,type LibraryKind} from './media-library';
import {queuesTextEdits} from './offline-viewer-reads';
import type {SavedPreview} from './saved-preview';

export type NativeOfflineViewer={
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
  media:(id:string)=>Promise<string>;
  // Text saves are kept on the device and sync when the connection returns,
  // only in folders whose library kind the account API edits as text.
  queuesEdits:boolean;
};
const textLimit=2*1024*1024;

// The native counterpart of offline-viewer.web.ts: the online viewer reads
// downloaded files that are still verified for this account and folder.
export function useNativeOfflineViewer(token:string,owner:string|undefined,
  track:(id:string)=>DeviceOfflineTrack|undefined,files:ReadonlyMap<string,{name:string;kind?:LibraryKind}>,
  folderKind?:string|null):NativeOfflineViewer|undefined{
  const lookup=useRef({track,files});
  lookup.current={track,files};
  const source=useMemo(()=>{
    if(!owner)return;
    const loads=new Map<string,Promise<{uri:string;folder:string|null;copy:OfflineViewerCopy}>>();
    const store=nativeUploadStore(owner,token);
    const load=(id:string)=>{
      let task=loads.get(id);
      if(!task){
        task=(async()=>{
          const saved=lookup.current.track(id);
          if(!saved||saved.owner!==owner)throw offlineMiss();
          const file=await localPreviewFile(saved,token);
          const {name=saved.name,kind}=lookup.current.files.get(id)??{};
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
            thumbnail:thumb?.checksum===saved.sha256&&(thumb.expires??0)>Date.now()?thumb.jpeg:undefined}};
        })();
        task.catch(()=>loads.delete(id));
        loads.set(id,task);
      }
      return task;
    };
    return {
      queuesEdits:queuesTextEdits(folderKind),
      request:async(path:string,data?:object,method='GET',signal?:AbortSignal)=>{
        const write=parseViewerWrite(path,data,method);
        if(write){
          const {copy,folder}=await load(write.id);
          if(copy.text===undefined||!queuesTextEdits(folderKind,copy.name))throw new Error(requiresConnection());
          const queued=await queueEdit(owner,store,{file:write.id,name:copy.name,folder,
            baseSha256:write.baseSha256||copy.sha256,text:write.text},Date.now(),{previous:copy.edited?copy.text:undefined});
          copy.text=write.text;copy.edited=true;
          return {sha256:queued.baseSha256,queued:true};
        }
        if(data||method!=='GET')throw new Error(requiresConnection());
        const read=parseViewerRead(path);
        if(!read)throw offlineMiss();
        if(read.query==='thumbnail=1'){
          // List thumbnails come from the saved JPEG; never open the file for them.
          const saved=lookup.current.track(read.id);
          const thumbnail=saved?.owner===owner?await readNativeDashboardRead(owner,token,'preview/thumb-'+read.id).catch(()=>null) as {checksum?:string;jpeg?:string;expires?:number}|null:null;
          if(saved&&saved.leaseExpiresAt>Date.now()&&thumbnail?.jpeg&&(thumbnail.expires??0)>Date.now()&&thumbnail.checksum===saved.sha256)return {preview:thumbnail.jpeg};
          throw offlineMiss();
        }
        const {copy}=await load(read.id);
        signal?.throwIfAborted();
        return offlineViewerAnswer(read.query,copy);
      },
      media:async(id:string)=>(await load(id)).uri,
      clear:()=>loads.clear(),
    };
  },[token,owner,folderKind]);
  useEffect(()=>()=>source?.clear(),[source]);
  return source;
}
