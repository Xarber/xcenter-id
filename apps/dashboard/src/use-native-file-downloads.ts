import {offlineDownloadState} from './offline-download-state';
import {downloadObserver} from './download-observer';
import {catalogReader,downloadIndex} from './download-catalog-view';
import {scheduleOfflineExpiry} from './offline-file-index';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {onCopiesRefreshed} from './offline-copy-refresh';
import {downloadNativeTrack,nativeFolderTracks,removeNativeTrack,type DeviceOfflineTrack} from './native-offline-music';

type DownloadEntry={id:string;name:string;size:number;sha256?:string;favorite?:boolean};
type Progress={id:string;name:string;received:number;size:number};
export type DownloadAction={
  available:(entry:DownloadEntry)=>boolean;
  toggle:(entry:DownloadEntry)=>Promise<void>;
  progress?:Progress;
};
export type PreviewDownloads=ReturnType<typeof downloadObserver<DownloadAction>>;

export function useNativeFileDownloads(owner:string,token:string,folder:string|null,enabled:boolean,storage:'music'|'file',
  report:(error:unknown)=>void,items:ReadonlyMap<string,unknown>){
  const [tracks,setTracks]=useState<DeviceOfflineTrack[]>([]);
  const [scanned,setScanned]=useState<PreviewDownloads>();
  const [progress,setProgress]=useState<Progress>();
  const preview=useMemo(()=>downloadObserver<DownloadAction>(),[enabled,owner,token,folder,storage]);
  const active=useRef<AbortController|null>(null);
  const scope=useRef<PreviewDownloads|null>(null);
  const running=useRef(false);
  const operation=useRef(0);
  const catalog=useRef<ReturnType<typeof catalogReader<DeviceOfflineTrack[]>>|null>(null);
  const candidates=useRef<ReadonlySet<string>>(new Set());
  useLayoutEffect(()=>{
    if(!enabled)return;
    const previous=candidates.current;
    if(previous.size===items.size&&[...items.keys()].every(id=>previous.has(id)))return;
    candidates.current=new Set(items.keys());
    void catalog.current?.refresh();
  },[enabled,items]);
  useLayoutEffect(()=>{
    scope.current=preview;
    setTracks([]);
    setProgress(undefined);
    if(enabled){
      catalog.current=catalogReader(()=>nativeFolderTracks(owner,token,candidates.current),rows=>{
        setTracks(rows);setScanned(preview);
      });
    }
    return ()=>{
      catalog.current?.close();
      catalog.current=null;
      scope.current=null;
      operation.current++;
      active.current?.abort();
      active.current=null;
      running.current=false;
      preview.publish(undefined);
    };
  },[preview]);
  useEffect(()=>{
    const reader=catalog.current;
    if(!reader)return;
    void reader.refresh();
    // A background refresh replaced copies on disk: keep the checksums in step,
    // or opening a refreshed copy offline would report it as changed.
    return onCopiesRefreshed(refreshed=>{if(refreshed===owner)void reader.refresh();});
  },[preview]);
  const index=useMemo(()=>downloadIndex(tracks,owner,folder),[tracks,owner,folder]);
  useEffect(()=>{
    if(Number.isFinite(index.expires))return scheduleOfflineExpiry(index.expires,
      ()=>setTracks(rows=>rows.filter(track=>track.leaseExpiresAt>Date.now())));
  },[index]);
  const latest=useRef({index,preview});
  useLayoutEffect(()=>{latest.current={index,preview};},[index,preview]);
  async function run(entries:DownloadEntry[],remove=false){
    if(!enabled||running.current||scope.current!==preview)return;
    const controller=new AbortController();
    active.current=controller;
    const generation=++operation.current;
    const release=catalog.current?.hold();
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
      release?.();
      if(operation.current===generation){active.current=null;running.current=false;setProgress(undefined);}
    }
  }
  const track=(id:string)=>latest.current.preview===preview?latest.current.index.find(id):undefined;
  const available=(entry:DownloadEntry)=>offlineDownloadState(track(entry.id),entry)==='downloaded';
  const toggle=(entry:DownloadEntry)=>run([entry],available(entry));
  useLayoutEffect(()=>{
    preview.publish(enabled?{available,toggle,progress}:undefined);
  },[preview,tracks,progress]);
  const current=(id:string)=>enabled&&scope.current===preview?index.find(id):undefined;
  const saved=(entry:DownloadEntry)=>offlineDownloadState(current(entry.id),entry)==='downloaded';
  return {ready:scanned===preview,preview,track:current,available:saved,progress,toggle,
    keep:(entries:DownloadEntry[])=>run(entries.filter(entry=>!available(entry))),
    cancel:()=>{
      if(scope.current!==preview)return;
      operation.current++;
      running.current=false;
      active.current?.abort();
      active.current=null;
      setProgress(undefined);
      void catalog.current?.refresh();
    }};
}
