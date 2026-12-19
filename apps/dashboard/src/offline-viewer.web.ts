// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef} from 'react';
import {offlineFileSource,offlineMusicSource,readWebDashboardRead} from './offline-music.web';
import {offlineViewerAnswer,offlineViewerMiss,parseViewerRead,type OfflineViewerCopy} from './offline-viewer-reads';
import {requiresConnection} from './offline-dashboard-data';
import {hasLibraryTextEditor,type LibraryKind} from './media-library';

export type OfflineViewerSource={
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
  media:(id:string)=>Promise<string>;
};
type Loaded={url:string;copy:OfflineViewerCopy;dispose:()=>void};
const textLimit=2*1024*1024;

// Decrypts each downloaded file at most once while the viewer is open and
// releases every object URL when the folder or account changes.
export function useOfflineViewerSource(owner:string|undefined,folder:string|null,storage:'music'|'file',
  files:ReadonlyMap<string,{name:string;kind?:LibraryKind}>):OfflineViewerSource|undefined{
  const entries=useRef(files);
  entries.current=files;
  const source=useMemo(()=>{
    if(!owner)return;
    const loads=new Map<string,Promise<Loaded>>();
    let closed=false;
    const load=(id:string)=>{
      let task=loads.get(id);
      if(!task){
        task=(async()=>{
          const saved=storage==='music'&&folder?await offlineMusicSource(owner,folder,id):await offlineFileSource(owner,folder,id);
          if(!saved)throw new Error(offlineViewerMiss);
          if(closed){saved.dispose();throw new Error(offlineViewerMiss);}
          const {name='',kind}=entries.current.get(id)??{};
          const text=kind&&hasLibraryTextEditor(kind,name)&&saved.blob.size<=textLimit?await saved.blob.text():undefined;
          const thumbnail=await readWebDashboardRead(owner,owner+'/thumbnail/'+id).catch(()=>null) as {jpeg?:string;checksum?:string}|null;
          return {url:saved.url,dispose:saved.dispose,copy:{name,sha256:saved.sha256,text,preview:saved.preview,
            thumbnail:thumbnail?.checksum===saved.sha256?thumbnail.jpeg:undefined}};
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
      media:async(id:string)=>(await load(id)).url,
      close:()=>{
        closed=true;
        for(const task of loads.values())void task.then(item=>item.dispose(),()=>{});
        loads.clear();
      },
    };
    // Names are read when a file is first opened; a rename keeps the copy.
  },[owner,folder,storage]);
  useEffect(()=>()=>source?.close(),[source]);
  return source;
}
