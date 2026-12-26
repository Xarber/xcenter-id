import {accountMessage,localizedProblem} from './account-locale';
import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Image,Pressable,ScrollView,Text,View} from 'react-native';
import {createAudioPlaylist,setAudioModeAsync,type AudioPlaylist,type AudioPlaylistStatus} from 'expo-audio';
import type {DashboardTheme} from './native-surfaces';
import {scheduleOfflineExpiry,type OfflineDirectory} from './offline-file-index';
import {offlineDownloadState} from './offline-download-state';
import {durationLabel} from './media-library';
import {formatBytes} from './storage-summary';
import LyricsPanel from './LyricsPanel';
import {readNativeFileIndex,exportNativeOfflineFile,getNativeOfflineArtwork,getNativeOfflineSource,removeNativeTrack,type DeviceOfflineTrack} from './native-offline-music';

export default function OfflineMusicHome({token,owner,expires,tracks,colors,reconnect,forget}:{
  token:string;owner?:string;expires?:number;tracks:DeviceOfflineTrack[];colors:DashboardTheme;reconnect:()=>void;forget:()=>void;
}){
  const [available,setAvailable]=useState(tracks);
  const [path,setPath]=useState<(string|null)[]>([null]);
  const [listing,setListing]=useState<OfflineDirectory|null>(null);
  const folder=path.at(-1)??null;
  useEffect(()=>{
    let current=true;
    setListing(null);
    if(owner&&expires&&expires>Date.now()){
      void readNativeFileIndex(owner,token,folder).then(index=>{
        if(current&&expires>Date.now())setListing(index);
      }).catch(()=>{});
    }
    const cancelExpiry=expires?scheduleOfflineExpiry(expires,()=>{
      if(current){stop();setStatus(undefined);setListing(null);setAvailable([]);}
    }):undefined;
    return ()=>{current=false;cancelExpiry?.();};
  },[owner,token,folder,expires]);
  const [status,setStatus]=useState<AudioPlaylistStatus>();
  const [currentTrack,setCurrentTrack]=useState<DeviceOfflineTrack>();
  const [artwork,setArtwork]=useState<string|null>(null);
  const [showLyrics,setShowLyrics]=useState(false);
  const [error,setError]=useState('');
  const session=useRef<{playlist:AudioPlaylist;listener:{remove:()=>void};expires:number;cancelExpiry:()=>void}|undefined>(undefined);
  const generation=useRef(0);
  const exportRequest=useRef<AbortController|null>(null);

  function stop(){
    generation.current++;
    const current=session.current;
    session.current=undefined;
    if(current){
      current.cancelExpiry();
      current.listener.remove();
      try{current.playlist.pause();}catch{}
      try{current.playlist.clearLockScreenControls();}catch{}
      try{current.playlist.destroy();}catch{}
    }
  }

  useEffect(()=>{
    const listener=AppState.addEventListener('change',value=>{
      if(value!=='active')return;
      if(session.current&&session.current.expires<=Date.now()){
        stop();setStatus(undefined);setError(accountMessage('uiTheDownloadExpiredReconnectToRefreshIt',"The download expired. Reconnect to refresh it."));
      }
      setAvailable(rows=>rows.filter(track=>track.leaseExpiresAt>Date.now()));
    });
    return ()=>{listener.remove();stop();exportRequest.current?.abort();};
  },[token]);

  const lyricsRequest=useCallback(async()=>({lyrics:currentTrack?.lyrics??null}),[currentTrack]);
  useEffect(()=>{
    let current=true;
    setArtwork(null);
    if(currentTrack)void getNativeOfflineArtwork(currentTrack,token).then(uri=>{
      if(current)setArtwork(uri);
    }).catch(()=>{});
    return ()=>{current=false;};
  },[currentTrack,token]);

  async function play(selected:DeviceOfflineTrack){
    stop();
    setStatus(undefined);
    setError('');
    const started=generation.current;
    try{
      const eligible=available.filter(track=>track.folder===selected.folder&&track.leaseExpiresAt>Date.now());
      const files=(await Promise.all(eligible.map(async track=>{
        const uri=await getNativeOfflineSource(track,token);
        return uri?{track,uri}:null;
      }))).flatMap(item=>item?[item]:[]);
      const index=files.findIndex(item=>item.track.id===selected.id);
      if(index<0)throw new Error('Refresh this download while connected.');
      await setAudioModeAsync({playsInSilentMode:true,shouldPlayInBackground:true,interruptionMode:'doNotMix'});
      if(started!==generation.current)return;
      const playbackExpiry=Math.min(expires??Infinity,...files.map(item=>item.track.leaseExpiresAt));
      if(playbackExpiry<=Date.now())throw new Error('The offline download expired.');
      const playlist=createAudioPlaylist({
        sources:files.map(item=>({uri:item.uri,name:item.track.name})),updateInterval:250,
      });
      const listener=playlist.addListener('playlistStatusUpdate',next=>{
        if(session.current?.playlist!==playlist)return;
        if(playbackExpiry<=Date.now()){stop();setStatus(undefined);return;}
        setCurrentTrack(files[next.currentIndex]?.track??selected);
        setStatus(next);
      });
      const cancelExpiry=scheduleOfflineExpiry(playbackExpiry,()=>{
        if(session.current?.playlist!==playlist)return;
        stop();setStatus(undefined);setError(accountMessage('uiTheDownloadExpiredReconnectToRefreshIt',"The download expired. Reconnect to refresh it."));
      });
      session.current={playlist,listener,expires:playbackExpiry,cancelExpiry};
      playlist.skipTo(index);
      playlist.setActiveForLockScreen(true,{title:selected.title??selected.name,artist:selected.artist,albumTitle:selected.album},
        {showNextTrack:true,showPreviousTrack:true});
      setCurrentTrack(selected);
      setStatus(playlist.currentStatus);
      playlist.play();
    }catch(error){
      if(started===generation.current){
        stop();
        setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotPlayThisDownload',"Could not play this download."));
      }
    }
  }

  function button(label:string,press:()=>void){
    return <Pressable accessibilityRole="button" onPress={press}>
      <Text style={{padding:8,color:colors.accent,fontWeight:'600'}}>{label}</Text>
    </Pressable>;
  }
  function exportFile(track:DeviceOfflineTrack){
    exportRequest.current?.abort();
    const operation=new AbortController();
    exportRequest.current=operation;
    setError('');
    void exportNativeOfflineFile(track,token,operation.signal).catch(error=>{
      if(!operation.signal.aborted)setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotSaveAnOfflineCopy',"Could not save an offline copy."));
    });
  }
  return <ScrollView contentContainerStyle={{padding:18,gap:12}}>
    <Text accessibilityRole="header" style={{fontSize:24,fontWeight:'700',color:colors.ink}}>{listing?.name??accountMessage('fiYourFiles','Your files')}</Text>
    <Text style={{color:colors.muted}}>{accountMessage('uiOffline',"Offline ·")} {formatBytes(available.reduce((sum,track)=>sum+track.size,0))}</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {button(accountMessage('shReconnect',"Reconnect"),()=>{stop();setStatus(undefined);reconnect();})}
      {button(accountMessage('uiSignOutOnThisDevice',"Sign out on this device"),()=>{stop();forget();})}
    </View>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
    {status&&<View style={{gap:6,padding:12,backgroundColor:colors.panel}}>
      <Text style={{color:colors.ink,fontWeight:'700'}}>{currentTrack?.title??currentTrack?.name}</Text>
      {!!currentTrack?.artist&&<Text style={{color:colors.muted}}>{currentTrack.artist}</Text>}
      {currentTrack?.lyrics&&button(showLyrics?accountMessage('lvShowArtwork',"Show artwork"):accountMessage('lvShowLyrics',"Show lyrics"),()=>setShowLyrics(value=>!value))}
      {currentTrack&&showLyrics&&currentTrack.lyrics?
        <LyricsPanel key={currentTrack.id} path={'offline/'+currentTrack.id} time={status.currentTime} request={lyricsRequest}
          colors={colors} offline onSeek={seconds=>void session.current?.playlist.seekTo(seconds).catch(()=>{})}/>:
        artwork&&<Image source={{uri:artwork}} accessibilityLabel={accountMessage('uiAlbumArtwork',"Album artwork")} style={{width:120,height:120,borderRadius:8}}/>}
      <Text style={{color:colors.muted}}>{durationLabel(status.currentTime)} / {durationLabel(status.duration)}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>
        {button(accountMessage('lvPrevTrack',"Previous track"),()=>session.current?.playlist.previous())}
        {button(status.playing?accountMessage('lvPause',"Pause"):accountMessage('lvPlay',"Play"),()=>{if(status.playing)session.current?.playlist.pause();else session.current?.playlist.play();})}
        {button(accountMessage('lvNextTrack',"Next track"),()=>session.current?.playlist.next())}
        {button(accountMessage('uiBack15Seconds',"Back 15 seconds"),()=>void session.current?.playlist.seekTo(Math.max(0,status.currentTime-15)).catch(()=>{}))}
        {button(accountMessage('uiForward15Seconds',"Forward 15 seconds"),()=>void session.current?.playlist.seekTo(Math.min(status.duration,status.currentTime+15)).catch(()=>{}))}
      </View>
    </View>}
    {path.length>1&&button(accountMessage('shBack',"Back"),()=>setPath(prior=>prior.slice(0,-1)))}
    {listing?.folders.map(item=><View key={item.id}>
      {button(item.name,()=>setPath(prior=>[...prior,item.id]))}
    </View>)}
    {(listing?.files??(folder===null?available:[])).map(item=>{
      const track=available.find(download=>download.id===item.id);
      const downloaded=!!track&&offlineDownloadState(track,item)==='downloaded';
      return <View key={item.id} style={{flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderColor:colors.line}}>
        <Text style={{color:colors.ink,flex:1}}>{item.name}{downloaded?' · '+accountMessage('fiDownloaded',"Downloaded"):' '+accountMessage('uiOnlineOnly',"· Online only")}</Text>
        {downloaded&&(track.storage==='file'?button(accountMessage('saveCopy',"Save a copy"),()=>exportFile(track)):button(accountMessage('lvPlay',"Play"),()=>void play(track)))}
        {track&&button(accountMessage('lvRemoveLocal',"Remove local download"),()=>{
          stop();setStatus(undefined);
          void removeNativeTrack(track.owner,token,track.id).then(()=>{
            setAvailable(rows=>rows.filter(item=>item.id!==track.id));
          }).catch(()=>setError(accountMessage('fiRemoveDownloadFailed',"Could not remove the download.")));
        })}
      </View>;
    })}
    {!listing&&!available.length&&<Text style={{color:colors.muted}}>{accountMessage('uiOfflineFolderHint',"Open this folder while connected to see its file list offline.")}</Text>}
  </ScrollView>;
}
