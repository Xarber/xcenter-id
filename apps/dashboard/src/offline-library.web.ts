import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';
import {onCopiesRefreshed} from './offline-copy-refresh';
import {catalogReader,downloadIndex} from './download-catalog-view';
import {scheduleOfflineExpiry} from './offline-file-index';
import {downloadOfflineTrack,listOfflineTracks,removeOfflineTrack,type OfflineTrack} from './offline-music.web';

export function useOfflineLibrary(owner?:string,folder?:string|null,storage:'music'|'file'='music'){
  const [tracks,setTracks]=useState<OfflineTrack[]>([]);
  const [progress,setProgress]=useState<{id:string;received:number;size:number}>();
  const [downloadedOnly,setDownloadedOnly]=useState(false);
  const [wifiOnly,setWifiOnly]=useState(false);
  const [error,setError]=useState('');
  const [failed,setFailed]=useState<string>();
  const current=useRef<AbortController|null>(null);
  const catalog=useRef<ReturnType<typeof catalogReader<OfflineTrack[]>>|null>(null);
  useLayoutEffect(()=>{
    setTracks([]);
    setProgress(undefined);
    setError('');
    setDownloadedOnly(false);
    setFailed(undefined);
    if(!owner||folder===undefined)return;
    try{setWifiOnly(localStorage.getItem('xid.offline.wifi.'+owner)==='yes');}catch{setWifiOnly(false);}
    const reader=catalogReader(()=>listOfflineTracks(owner,folder),setTracks);
    catalog.current=reader;
    void reader.refresh();
    const stop=onCopiesRefreshed(refreshed=>{if(refreshed===owner)void reader.refresh();});
    return ()=>{
      stop();
      reader.close();
      catalog.current=null;
      current.current?.abort();
      current.current=null;
    };
  },[owner,folder,storage]);

  async function download(ids:readonly string[]){
    if(!owner||folder===undefined||current.current||!ids.length)return;
    const network=(navigator as Navigator&{connection?:{type?:string}}).connection;
    if(wifiOnly&&network?.type!=='wifi'){
      setError(accountMessage('fiWifiUnconfirmed','Wi-Fi could not be confirmed. Check your connection or turn off Wi-Fi only.'));
      return;
    }
    const reader=catalog.current;
    if(!reader)return;
    const controller=new AbortController();
    const release=reader.hold();
    current.current=controller;
    setError('');
    setFailed(undefined);
    void navigator.storage?.persist?.().catch(()=>{});
    let downloading:string|undefined;
    try{
      for(const id of ids){
        controller.signal.throwIfAborted();
        downloading=id;
        setProgress({id,received:0,size:0});
        const track=await downloadOfflineTrack(owner,folder,id,controller.signal,(received,size)=>{
          if(!controller.signal.aborted)setProgress({id,received,size});
        },storage);
        controller.signal.throwIfAborted();
        setTracks(rows=>[...rows.filter(row=>row.id!==track.id),track]);
      }
    }catch(error){
      if(!controller.signal.aborted){
        setFailed(downloading);
        setError(error instanceof Error?localizedProblem(error.message):accountMessage('fiKeepFailed','Could not keep this file downloaded.'));
      }
    }finally{
      if(controller.signal.aborted)void reader.refresh();
      release();
      if(current.current===controller){
        current.current=null;
        setProgress(undefined);
      }
    }
  }
  async function remove(id:string){
    const reader=catalog.current;
    if(!owner||current.current||!reader)return;
    const release=reader.hold();
    const controller=new AbortController();
    current.current=controller;
    setError('');
    try{
      await removeOfflineTrack(owner,id);
      if(current.current===controller)setTracks(rows=>rows.filter(row=>row.id!==id));
    }catch{
      if(current.current===controller)setError(accountMessage('fiRemoveDownloadFailed','Could not remove the download.'));
    }finally{
      release();
      if(current.current===controller)current.current=null;
    }
  }
  function changeWifiOnly(value:boolean){
    setWifiOnly(value);
    if(owner)try{localStorage.setItem('xid.offline.wifi.'+owner,value?'yes':'no');}catch{}
  }
  const scopedTracks=useMemo(()=>tracks.filter(track=>track.owner===owner&&track.folder===folder&&(track.storage??'music')===storage),
    [tracks,owner,folder,storage]);
  const {byId,expires}=useMemo(()=>downloadIndex(scopedTracks,owner??'',folder??null),
    [scopedTracks,owner,folder]);
  useEffect(()=>{
    if(Number.isFinite(expires))return scheduleOfflineExpiry(expires,
      ()=>setTracks(rows=>rows.filter(track=>track.leaseExpiresAt>Date.now())));
  },[expires,owner,folder]);
  return {tracks:scopedTracks,byId,progress,failed,downloadedOnly,setDownloadedOnly,wifiOnly,changeWifiOnly,error,download,remove,
    cancel:()=>current.current?.abort()};
}
