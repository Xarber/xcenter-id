import {useEffect,useRef,useState} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {DashboardTheme} from './native-surfaces';
import {formatBytes} from './storage-summary';
import {offlineDownloadState} from './offline-download-state';
import {cancelNativeDownload,downloadNativeTrack,nativeOfflineTracks,removeNativeTrack,type DeviceOfflineTrack} from './native-offline-music';

export default function NativeOfflineDownloads({owner,token,folder,items,colors}:{
  owner:string;token:string;folder:string;items:readonly {id:string;name:string;size:number;sha256?:string;favorite?:boolean}[];
  colors:Pick<DashboardTheme,'ink'|'accent'|'muted'|'danger'>;
}){
  const [opened,setOpened]=useState(false);
  const [tracks,setTracks]=useState<DeviceOfflineTrack[]>([]);
  const [wifiOnly,setWifiOnly]=useState(false);
  const [downloadedOnly,setDownloadedOnly]=useState(false);
  const [progress,setProgress]=useState<{name:string;received:number;size:number}>();
  const [error,setError]=useState('');
  const running=useRef(false);
  const operation=useRef(0);
  const wifiKey='xid.offline-wifi.'+owner;
  useEffect(()=>{
    let current=true;
    void AsyncStorage.getItem(wifiKey).then(value=>{if(current)setWifiOnly(value==='yes');}).catch(()=>{});
    if(opened)void nativeOfflineTracks(owner,token).then(rows=>{
      if(current)setTracks(rows.filter(row=>row.folder===folder));
    }).catch(error=>{if(current)setError(error instanceof Error?error.message:'Could not read offline music.');});
    return ()=>{current=false;operation.current++;running.current=false;cancelNativeDownload(owner);};
  },[opened,owner,token,folder,wifiKey]);

  const scopedTracks=tracks.filter(track=>track.owner===owner&&track.folder===folder);
  const saved=new Map(scopedTracks.map(track=>[track.id,track]));
  const downloadState=(item:typeof items[number])=>offlineDownloadState(saved.get(item.id),item);
  async function download(entries:typeof items){
    if(running.current||!entries.length)return;
    const generation=++operation.current;
    running.current=true;
    setError('');
    try{
      for(const entry of entries){
        if(operation.current!==generation)break;
        setProgress({name:entry.name,received:0,size:0});
        const track=await downloadNativeTrack(owner,token,folder,entry.id,wifiOnly,(received,size)=>{
          if(operation.current===generation)setProgress({name:entry.name,received,size});
        },entry.favorite);
        if(operation.current===generation)setTracks(rows=>[...rows.filter(row=>row.id!==track.id),track]);
      }
    }catch(error){
      if(operation.current===generation)setError(error instanceof Error?error.message:'Could not download the track.');
    }finally{
      if(operation.current===generation){running.current=false;setProgress(undefined);}
    }
  }
  function button(label:string,press:()=>void,disabled=false){
    return <Pressable accessibilityRole="button" disabled={disabled} onPress={press}>
      <Text style={{padding:8,color:disabled?colors.muted:colors.accent}}>{label}</Text>
    </Pressable>;
  }
  return <View style={{gap:6}}>
    {button(opened?'Hide offline downloads':'Offline downloads',()=>setOpened(value=>!value))}
    {opened&&<>
      <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}>
        {button('Keep library downloaded',()=>void download(items.filter(item=>downloadState(item)!=='downloaded')),!!progress)}
        {button(downloadedOnly?'Show all tracks':'Downloaded only',()=>setDownloadedOnly(value=>!value))}
        <Text style={{color:colors.ink}}>Wi-Fi only</Text>
        <Switch accessibilityLabel="Wi-Fi only" value={wifiOnly} onValueChange={value=>{
          setWifiOnly(value);void AsyncStorage.setItem(wifiKey,value?'yes':'no').catch(()=>{});
        }}/>
      </View>
      <Text style={{color:colors.muted}}>{scopedTracks.length} downloads · {formatBytes(scopedTracks.reduce((sum,track)=>sum+track.size,0))}</Text>
      {!!progress&&<View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}>
        <Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{progress.name} · {Math.floor(progress.received/Math.max(1,progress.size)*100)}%</Text>
        {button('Cancel download',()=>{operation.current++;running.current=false;cancelNativeDownload(owner);setProgress(undefined);})}
      </View>}
      {items.filter(item=>!downloadedOnly||downloadState(item)==='downloaded').map(item=><View key={item.id} style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}>
        <Text style={{color:colors.ink,flex:1,minWidth:100}}>{item.name}{downloadState(item)==='downloaded'?' · Downloaded':
          downloadState(item)==='stale'?' · Needs refresh':saved.has(item.id)?' · Expired':''}</Text>
        {button(saved.has(item.id)?'Refresh':'Keep downloaded',()=>void download([item]),!!progress)}
        {saved.has(item.id)&&button('Remove download',()=>void removeNativeTrack(owner,token,item.id).then(()=>{
          setTracks(rows=>rows.filter(row=>row.id!==item.id));
        }).catch(()=>setError('Could not remove the download.')),!!progress)}
      </View>)}
    </>}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
  </View>;
}
