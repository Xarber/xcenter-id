import {offlineDownloadState} from './offline-download-state';
import {useEffect,useRef,useState} from 'react';
import {cancelNativeDownload,downloadNativeTrack,nativeOfflineTracks,removeNativeTrack,type DeviceOfflineTrack} from './native-offline-music';

type DownloadEntry={id:string;name:string;size:number;sha256?:string;favorite?:boolean};
export function useNativeFileDownloads(owner:string,token:string,folder:string|null,enabled:boolean,storage:'music'|'file',report:(error:unknown)=>void){
  const [tracks,setTracks]=useState<DeviceOfflineTrack[]>([]);
  const [progress,setProgress]=useState<{name:string;received:number;size:number}>();
  const running=useRef(false);
  const operation=useRef(0);
  useEffect(()=>{
    setTracks([]);
    setProgress(undefined);
    if(!enabled)return;
    const generation=operation.current;
    void nativeOfflineTracks(owner,token).then(rows=>{
      if(operation.current===generation)setTracks(rows);
    }).catch(()=>{});
    return ()=>{operation.current++;running.current=false;cancelNativeDownload(owner);};
  },[enabled,owner,token,folder]);
  const saved=new Set(tracks.filter(track=>track.owner===owner&&track.folder===folder).map(track=>track.id));
  async function toggle(entry:DownloadEntry){
    if(!enabled||running.current)return;
    const generation=++operation.current;
    running.current=true;
    try{
      if(saved.has(entry.id)){
        await removeNativeTrack(owner,token,entry.id);
        if(operation.current===generation)setTracks(rows=>rows.filter(row=>row.id!==entry.id));
        return;
      }
      setProgress({name:entry.name,received:0,size:entry.size});
      const track=await downloadNativeTrack(owner,token,folder,entry.id,false,(received,size)=>{
        if(operation.current===generation)setProgress({name:entry.name,received,size});
      },entry.favorite,storage);
      if(operation.current===generation)setTracks(rows=>[...rows.filter(row=>row.id!==track.id),track]);
    }catch(error){
      if(operation.current===generation)report(error);
    }finally{
      if(operation.current===generation){running.current=false;setProgress(undefined);}
    }
  }
  const track=(id:string)=>tracks.find(item=>item.id===id&&item.folder===folder&&item.owner===owner&&item.leaseExpiresAt>Date.now());
  const available=(entry:DownloadEntry)=>offlineDownloadState(track(entry.id),entry)==='downloaded';
  return {saved,track,available,progress,toggle,cancel:()=>cancelNativeDownload(owner)};
}
