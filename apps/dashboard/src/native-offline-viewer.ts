// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef} from 'react';
import {localPreviewFile,readNativeDashboardRead,type DeviceOfflineTrack} from './native-offline-music';
import {offlineViewerAnswer,offlineViewerMiss,parseViewerRead,type OfflineViewerCopy} from './offline-viewer-reads';
import {requiresConnection} from './offline-dashboard-data';
import {hasLibraryTextEditor,type LibraryKind} from './media-library';
import type {SavedPreview} from './saved-preview';

export type NativeOfflineViewer={
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
  media:(id:string)=>Promise<string>;
};
const textLimit=2*1024*1024;

// The native counterpart of offline-viewer.web.ts: the online viewer reads
// downloaded files that are still verified for this account and folder.
export function useNativeOfflineViewer(token:string,owner:string|undefined,
  track:(id:string)=>DeviceOfflineTrack|undefined,files:ReadonlyMap<string,{name:string;kind?:LibraryKind}>):NativeOfflineViewer|undefined{
  const lookup=useRef({track,files});
  lookup.current={track,files};
  const source=useMemo(()=>{
    if(!owner)return;
    const loads=new Map<string,Promise<{uri:string;copy:OfflineViewerCopy}>>();
    const load=(id:string)=>{
      let task=loads.get(id);
      if(!task){
        task=(async()=>{
          const saved=lookup.current.track(id);
          if(!saved||saved.owner!==owner)throw new Error(offlineViewerMiss);
          const file=await localPreviewFile(saved,token);
          const {name=saved.name,kind}=lookup.current.files.get(id)??{};
          const text=kind&&hasLibraryTextEditor(kind,name)&&saved.size<=textLimit?await file.text():undefined;
          const [cached,thumb]=await Promise.all([
            saved.rendered?readNativeDashboardRead(owner,token,'preview/'+id).catch(()=>null):null,
            readNativeDashboardRead(owner,token,'preview/thumb-'+id).catch(()=>null),
          ]) as [{checksum?:string;rendered?:SavedPreview}|null,{checksum?:string;jpeg?:string}|null];
          return {uri:file.uri,copy:{name,sha256:saved.sha256,text,
            preview:cached?.checksum===saved.sha256?cached.rendered:undefined,
            thumbnail:thumb?.checksum===saved.sha256?thumb.jpeg:undefined}};
        })();
        task.catch(()=>loads.delete(id));
        loads.set(id,task);
      }
      return task;
    };
    return {
      request:async(path:string,data?:object,method='GET',signal?:AbortSignal)=>{
        if(data||method!=='GET')throw new Error(requiresConnection);
        const read=parseViewerRead(path);
        if(!read)throw new Error(offlineViewerMiss);
        const {copy}=await load(read.id);
        signal?.throwIfAborted();
        return offlineViewerAnswer(read.query,copy);
      },
      media:async(id:string)=>(await load(id)).uri,
      clear:()=>loads.clear(),
    };
  },[token,owner]);
  useEffect(()=>()=>source?.clear(),[source]);
  return source;
}
