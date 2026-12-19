import {offlineDownloadState} from './offline-download-state';
import {downloadObserver} from './download-observer';
import {scheduleOfflineExpiry} from './offline-file-index';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {onCopiesRefreshed} from './offline-copy-refresh';
import {downloadNativeTrack,nativeOfflineTracks,removeNativeTrack,type DeviceOfflineTrack} from './native-offline-music';

type DownloadEntry={id:string;name:string;size:number;sha256?:string;favorite?:boolean};
type Progress={id:string;name:string;received:number;size:number};
export type DownloadAction={
  available:(entry:DownloadEntry)=>boolean;
  toggle:(entry:DownloadEntry)=>Promise<void>;
  progress?:Progress;
};
export type PreviewDownloads=ReturnType<typeof downloadObserver<DownloadAction>>;

export function useNativeFileDownloads(owner:string,token:string,folder:string|null,enabled:boolean,storage:'music'|'file',report:(error:unknown)=>void){
  const [tracks,setTracks]=useState<DeviceOfflineTrack[]>([]);
  const [progress,setProgress]=useState<Progress>();
  const preview=useMemo(()=>downloadObserver<DownloadAction>(),[enabled,owner,token,folder,storage]);
  const active=useRef<AbortController|null>(null);
  const scope=useRef<PreviewDownloads|null>(null);
  const running=useRef(false);
  const operation=useRef(0);
  useLayoutEffect(()=>{
    scope.current=preview;
    return ()=>{
      scope.current=null;
      operation.current++;
      active.current?.abort();
      active.current=null;
      running.current=false;
      preview.publish(undefined);
    };
  },[preview]);
  useEffect(()=>{
    setTracks([]);
    setProgress(undefined);
    if(!enabled)return;
    const generation=operation.current;
    const load=()=>void nativeOfflineTracks(owner,token).then(rows=>{
      if(operation.current===generation)setTracks(rows);
    }).catch(()=>{});
    load();
    // A background refresh replaced copies on disk: keep the checksums in step,
    // or opening a refreshed copy offline would report it as changed.
    return onCopiesRefreshed(refreshed=>{if(refreshed===owner)load();});
  },[preview]);
  useEffect(()=>{
    if(!tracks.length)return;
    const expires=Math.min(...tracks.map(track=>track.leaseExpiresAt));
    return scheduleOfflineExpiry(expires,()=>setTracks(rows=>rows.filter(track=>track.leaseExpiresAt>Date.now())));
  },[tracks]);
  const currentTracks=useRef(tracks);
  currentTracks.current=tracks;
  async function run(entries:DownloadEntry[],remove=false){
    if(!enabled||running.current||scope.current!==preview)return;
    const controller=new AbortController();
    active.current=controller;
    const generation=++operation.current;
    running.current=true;
    try{
      for(const entry of entries){
        if(generation!==operation.current)break;
        if(remove){
          await removeNativeTrack(owner,token,entry.id);
          if(operation.current===generation)setTracks(rows=>rows.filter(row=>row.id!==entry.id));
          return;
        }
        setProgress({id:entry.id,name:entry.name,received:0,size:entry.size});
        const track=await downloadNativeTrack(owner,token,folder,entry.id,false,(received,size)=>{
          if(operation.current===generation)setProgress({id:entry.id,name:entry.name,received,size});
        },entry.favorite,storage,controller);
        if(operation.current===generation)setTracks(rows=>[...rows.filter(row=>row.id!==track.id),track]);
      }
    }catch(error){
      if(operation.current===generation)report(error);
    }finally{
      if(operation.current===generation){active.current=null;running.current=false;setProgress(undefined);}
    }
  }
  const track=(id:string)=>currentTracks.current.find(item=>item.id===id&&item.folder===folder&&item.owner===owner&&item.leaseExpiresAt>Date.now());
  const available=(entry:DownloadEntry)=>offlineDownloadState(track(entry.id),entry)==='downloaded';
  const toggle=(entry:DownloadEntry)=>run([entry],available(entry));
  useLayoutEffect(()=>{
    preview.publish(enabled?{available,toggle,progress}:undefined);
  },[preview,tracks,progress]);
  return {preview,track,available,progress,toggle,
    keep:(entries:DownloadEntry[])=>run(entries.filter(entry=>!available(entry))),
    cancel:()=>{operation.current++;running.current=false;active.current?.abort();active.current=null;setProgress(undefined);}};
}
