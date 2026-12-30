// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef} from 'react';
import {allowedThumbnail,offlineFileSource,offlineMusicSource,readWebDashboardRead,webUploadStore} from './offline-music.web';
import {offlineViewerAnswer,offlineMiss,parseViewerRead,parseViewerWrite,queuesTextEdits,type OfflineViewerCopy} from './offline-viewer-reads';
import {pendingEdits,queueEdit} from './pending-edits';
import {requiresConnection} from './offline-dashboard-data';
import {hasLibraryTextEditor,type LibraryKind} from './media-library';

export type OfflineViewerSource={
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
  media:(id:string)=>Promise<string>;
  // Text saves are kept on the device and sync when the connection returns,
  // only in folders whose library kind the account API edits as text.
  queuesEdits:boolean;
};

type Loaded={expires:number;url:string;copy:OfflineViewerCopy;dispose:()=>void};
const textLimit=2*1024*1024;

// Decrypts each downloaded file at most once while the viewer is open and
// releases every object URL when the folder or account changes.
export function useOfflineViewerSource(owner:string|undefined,folder:string|null,storage:'music'|'file',
  files:ReadonlyMap<string,{name:string;kind?:LibraryKind;sha256?:string}>,folderKind?:string|null):OfflineViewerSource|undefined{
  const entries=useRef(files);
  entries.current=files;
  const source=useMemo(()=>{
    if(!owner)return;
    const loads=new Map<string,Promise<Loaded>>();
    const store=webUploadStore(owner);
    let closed=false;
    const load=async(id:string)=>{
      const entry=entries.current.get(id);
      if(closed||!entry?.sha256)throw offlineMiss();
      let task=loads.get(id);
      if(!task){
        task=(async()=>{
          const saved=storage==='music'&&folder?await offlineMusicSource(owner,folder,id):await offlineFileSource(owner,folder,id);
          if(!saved)throw offlineMiss();
          if(closed||entry.sha256!==saved.sha256){saved.dispose();throw offlineMiss();}
          const {name,kind}=entry;
          try{
            const readable=!!kind&&hasLibraryTextEditor(kind,name)&&saved.blob.size<=textLimit;
            const pending=readable?(await pendingEdits(owner,store).catch(()=>[])).find(edit=>edit.file===id):undefined;
            const text=readable?pending?.text??await saved.blob.text():undefined;
            const thumbnail=await readWebDashboardRead(owner,owner+'/thumbnail/'+id).catch(()=>null) as {jpeg?:string;checksum?:string;expires?:number}|null;
            return {expires:saved.expires,url:saved.url,dispose:saved.dispose,copy:{name,sha256:saved.sha256,text,edited:!!pending,preview:saved.preview,
              thumbnail:thumbnail?.checksum===saved.sha256&&saved.expires>Date.now()?thumbnail.jpeg:undefined}};
          }catch(error){saved.dispose();throw error;}
        })();
        task.catch(()=>loads.delete(id));
        loads.set(id,task);
      }
      const loaded=await task;
      if(closed||loaded.expires<=Date.now()||loaded.copy.sha256!==entries.current.get(id)?.sha256){
        loaded.dispose();loads.delete(id);throw offlineMiss();
      }
      return loaded;
    };
    return {
      queuesEdits:queuesTextEdits(folderKind),
      request:async(path:string,data?:object,method='GET',signal?:AbortSignal)=>{
        const write=parseViewerWrite(path,data,method);
        if(write){
          const {copy}=await load(write.id);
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
          // List thumbnails come from the saved JPEG; never decrypt the file for them.
          const expected=entries.current.get(read.id)?.sha256;
          const thumbnail=await readWebDashboardRead(owner,owner+'/thumbnail/'+read.id).catch(()=>null) as {jpeg?:string;checksum?:string;expires?:number}|null;
          if(expected&&thumbnail?.jpeg&&thumbnail.checksum===expected&&await allowedThumbnail(owner,read.id,expected,folder))return {preview:thumbnail.jpeg};
          throw offlineMiss();
        }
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
  },[owner,folder,storage,folderKind]);
  useEffect(()=>()=>source?.close(),[source]);
  return source;
}
