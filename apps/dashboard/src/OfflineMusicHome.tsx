import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Image,Pressable,ScrollView,Text,View} from 'react-native';
import {createAudioPlaylist,setAudioModeAsync,type AudioPlaylist,type AudioPlaylistStatus} from 'expo-audio';
import type {DashboardTheme} from './native-surfaces';
import {durationLabel} from './media-library';
import {formatBytes} from './storage-summary';
import LyricsPanel from './LyricsPanel';
import {exportNativeOfflineFile,getNativeOfflineArtwork,getNativeOfflineSource,removeNativeTrack,type DeviceOfflineTrack} from './native-offline-music';

export default function OfflineMusicHome({token,tracks,colors,reconnect,forget}:{
  token:string;tracks:DeviceOfflineTrack[];colors:DashboardTheme;reconnect:()=>void;forget:()=>void;
}){
  const [available,setAvailable]=useState(tracks);
  const [status,setStatus]=useState<AudioPlaylistStatus>();
  const [currentTrack,setCurrentTrack]=useState<DeviceOfflineTrack>();
  const [artwork,setArtwork]=useState<string|null>(null);
  const [showLyrics,setShowLyrics]=useState(false);
  const [error,setError]=useState('');
  const session=useRef<{playlist:AudioPlaylist;listener:{remove:()=>void};expires:number;timer:ReturnType<typeof setTimeout>}|undefined>(undefined);
  const generation=useRef(0);
  const exportRequest=useRef<AbortController|null>(null);

  function stop(){
    generation.current++;
    const current=session.current;
    session.current=undefined;
    if(current){
      clearTimeout(current.timer);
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
        stop();setStatus(undefined);setError('The download expired. Reconnect to refresh it.');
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
      const expires=Math.min(...files.map(item=>item.track.leaseExpiresAt));
      if(expires<=Date.now())throw new Error('The offline download expired.');
      const playlist=createAudioPlaylist({
        sources:files.map(item=>({uri:item.uri,name:item.track.name})),updateInterval:250,
      });
      const listener=playlist.addListener('playlistStatusUpdate',next=>{
        if(session.current?.playlist!==playlist)return;
        if(expires<=Date.now()){stop();setStatus(undefined);return;}
        setCurrentTrack(files[next.currentIndex]?.track??selected);
        setStatus(next);
      });
      const timer=setTimeout(()=>{
        if(session.current?.playlist!==playlist)return;
        stop();setStatus(undefined);setError('The download expired. Reconnect to refresh it.');
      },expires-Date.now());
      session.current={playlist,listener,expires,timer};
      playlist.skipTo(index);
      playlist.setActiveForLockScreen(true,{title:selected.title??selected.name,artist:selected.artist,albumTitle:selected.album},
        {showNextTrack:true,showPreviousTrack:true});
      setCurrentTrack(selected);
      setStatus(playlist.currentStatus);
      playlist.play();
    }catch(error){
      if(started===generation.current){
        stop();
        setError(error instanceof Error?error.message:'Could not play this download.');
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
      if(!operation.signal.aborted)setError(error instanceof Error?error.message:'Could not save an offline copy.');
    });
  }
  return <ScrollView contentContainerStyle={{padding:18,gap:12}}>
    <Text accessibilityRole="header" style={{fontSize:24,fontWeight:'700',color:colors.ink}}>Downloads</Text>
    <Text style={{color:colors.muted}}>Offline · {formatBytes(available.reduce((sum,track)=>sum+track.size,0))}</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {button('Reconnect',()=>{stop();setStatus(undefined);reconnect();})}
      {button('Sign out on this device',()=>{stop();forget();})}
    </View>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
    {status&&<View style={{gap:6,padding:12,backgroundColor:colors.panel}}>
      <Text style={{color:colors.ink,fontWeight:'700'}}>{currentTrack?.title??currentTrack?.name}</Text>
      {!!currentTrack?.artist&&<Text style={{color:colors.muted}}>{currentTrack.artist}</Text>}
      {currentTrack?.lyrics&&button(showLyrics?'Show artwork':'Show lyrics',()=>setShowLyrics(value=>!value))}
      {currentTrack&&showLyrics&&currentTrack.lyrics?
        <LyricsPanel key={currentTrack.id} path={'offline/'+currentTrack.id} time={status.currentTime} request={lyricsRequest}
          colors={colors} offline onSeek={seconds=>void session.current?.playlist.seekTo(seconds).catch(()=>{})}/>:
        artwork&&<Image source={{uri:artwork}} accessibilityLabel="Album artwork" style={{width:120,height:120,borderRadius:8}}/>}
      <Text style={{color:colors.muted}}>{durationLabel(status.currentTime)} / {durationLabel(status.duration)}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>
        {button('Previous track',()=>session.current?.playlist.previous())}
        {button(status.playing?'Pause':'Play',()=>{if(status.playing)session.current?.playlist.pause();else session.current?.playlist.play();})}
        {button('Next track',()=>session.current?.playlist.next())}
        {button('Back 15 seconds',()=>void session.current?.playlist.seekTo(Math.max(0,status.currentTime-15)).catch(()=>{}))}
        {button('Forward 15 seconds',()=>void session.current?.playlist.seekTo(Math.min(status.duration,status.currentTime+15)).catch(()=>{}))}
      </View>
    </View>}
    {available.map(track=><View key={track.id} style={{flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderColor:colors.line}}>
      <Text style={{color:colors.ink,flex:1}}>{track.name}</Text>
      {track.storage==='file'?button('Save a copy',()=>exportFile(track)):button('Play',()=>void play(track))}
      {button('Remove download',()=>{
        stop();setStatus(undefined);
        void removeNativeTrack(track.owner,token,track.id).then(()=>{
          setAvailable(rows=>rows.filter(item=>item.id!==track.id));
        }).catch(()=>setError('Could not remove the download.'));
      })}
    </View>)}
    {!available.length&&<Text style={{color:colors.muted}}>Reconnect to refresh your downloads.</Text>}
  </ScrollView>;
}
