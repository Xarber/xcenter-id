import {useEffect,useMemo,useRef,useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';
import {onCopiesRefreshed} from './offline-copy-refresh';
import {downloadOfflineTrack,listOfflineTracks,removeOfflineTrack,type OfflineTrack} from './offline-music.web';

export function useOfflineLibrary(owner?:string,folder?:string|null,storage:'music'|'file'='music'){
  const [tracks,setTracks]=useState<OfflineTrack[]>([]);
  const [progress,setProgress]=useState<{id:string;received:number;size:number}>();
  const [downloadedOnly,setDownloadedOnly]=useState(false);
  const [wifiOnly,setWifiOnly]=useState(false);
  const [error,setError]=useState('');
  const [failed,setFailed]=useState<string>();
  const current=useRef<AbortController|null>(null);
  useEffect(()=>{
    setTracks([]);
    setDownloadedOnly(false);
    setFailed(undefined);
    if(!owner||folder===undefined)return;
    const controller=new AbortController();
    try{setWifiOnly(localStorage.getItem('xid.offline.wifi.'+owner)==='yes');}catch{}
    const load=()=>void listOfflineTracks(owner).then(rows=>{
      if(!controller.signal.aborted)setTracks(rows.filter(row=>row.folder===folder));
    }).catch(()=>{});
    load();
    const stop=onCopiesRefreshed(refreshed=>{if(refreshed===owner)load();});
    return ()=>{stop();controller.abort();current.current?.abort();};
  },[owner,folder,storage]);

  async function download(ids:readonly string[]){
    if(!owner||folder===undefined||current.current||!ids.length)return;
    const network=(navigator as Navigator&{connection?:{type?:string}}).connection;
    if(wifiOnly&&network?.type!=='wifi'){
      setError(accountMessage('fiWifiUnconfirmed','Wi-Fi could not be confirmed. Check your connection or turn off Wi-Fi only.'));
      return;
    }
    const controller=new AbortController();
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
        const track=await downloadOfflineTrack(owner,folder,id,controller.signal,(received,size)=>setProgress({id,received,size}),storage);
        setTracks(rows=>[...rows.filter(row=>row.id!==track.id),track]);
      }
    }catch(error){
      if(!controller.signal.aborted){
        setFailed(downloading);
        setError(error instanceof Error?localizedProblem(error.message):accountMessage('fiKeepFailed','Could not keep this file downloaded.'));
      }
    }finally{
      if(current.current===controller){
        current.current=null;
        setProgress(undefined);
      }
    }
  }
  async function remove(id:string){
    if(!owner||current.current)return;
    setError('');
    try{
      await removeOfflineTrack(owner,id);
      setTracks(rows=>rows.filter(row=>row.id!==id));
    }catch{setError(accountMessage('fiRemoveDownloadFailed','Could not remove the download.'));}
  }
  function changeWifiOnly(value:boolean){
    setWifiOnly(value);
    if(owner)try{localStorage.setItem('xid.offline.wifi.'+owner,value?'yes':'no');}catch{}
  }
  const scopedTracks=useMemo(()=>tracks.filter(track=>track.owner===owner&&track.folder===folder&&(track.storage??'music')===storage),
    [tracks,owner,folder,storage]);
  const byId=useMemo(()=>new Map(scopedTracks.map(track=>[track.id,track])),[scopedTracks]);
  return {tracks:scopedTracks,byId,progress,failed,downloadedOnly,setDownloadedOnly,wifiOnly,changeWifiOnly,error,download,remove,
    cancel:()=>current.current?.abort()};
}
