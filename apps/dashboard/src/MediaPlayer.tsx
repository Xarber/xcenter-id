import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Image,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer,VideoView,VideoAirPlayButton} from 'expo-video';
import {useEvent} from 'expo';
import {accountHost,nativeRequest} from './native-account';
import {durationLabel} from './media-library';
export default function MediaPlayer({id,token,onTime,onDuration,paused=false,immersive=false,onToggleChrome,allowBackgroundVideo=false,onSessionStart}:{allowBackgroundVideo?:boolean;onSessionStart?:()=>void;immersive?:boolean;onToggleChrome?:()=>void;paused?:boolean;id:string;token:string;onTime:(time:number)=>void;onDuration:(duration:number)=>void}){
  const player=useVideoPlayer({uri:accountHost+'/account/files/'+id+'?media=1',headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'},useCaching:false},p=>{
    p.timeUpdateEventInterval=.2;
    if(Platform.OS==='ios'){
      p.allowsExternalPlayback=allowBackgroundVideo;
    }
  });

  const videoView=useRef<VideoView>(null);

  const sessionStart=useRef(onSessionStart);
  sessionStart.current=onSessionStart;

  useLayoutEffect(()=>{
    // This selected video owns the native media session
    // while its fullscreen preview remains mounted.
    sessionStart.current?.();

    const view=videoView.current;

    player.audioMixingMode='doNotMix';
    player.staysActiveInBackground=allowBackgroundVideo;
    player.showNowPlayingNotification=allowBackgroundVideo;

    if(Platform.OS==='ios'){
      player.allowsExternalPlayback=allowBackgroundVideo;
    }

    return ()=>{
      // Explicitly stop playback before the hook releases
      // its native player. Cleanup also applies on account
      // changes, sign-out, and switching to another photo.
      try{player.pause();}catch{}
      try{player.showNowPlayingNotification=false;}catch{}
      try{player.staysActiveInBackground=false;}catch{}

      if(Platform.OS==='ios'){
        try{player.allowsExternalPlayback=false;}catch{}
      }

      if(view){
        try{
          void view.stopPictureInPicture().catch(()=>{});
        }catch{}
      }
    };
  },[player,allowBackgroundVideo]);
  const {isPlaying}=useEvent(player,'playingChange',{isPlaying:player.playing});
  const {currentTime}=useEvent(player,'timeUpdate',{currentTime:0,currentLiveTimestamp:null,currentOffsetFromLive:null,bufferedPosition:0});
  const status=useEvent(player,'statusChange',{status:player.status});
  const [muted,setMuted]=useState(false),[width,setWidth]=useState(1);
  const [poster,setPoster]=useState('');
  const [firstFrame,setFirstFrame]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    setPoster('');
    setFirstFrame(false);
    void nativeRequest('files/'+id+'?preview=full',token,undefined,'GET',controller.signal)
      .then(result=>{
        if(!controller.signal.aborted&&typeof result?.preview==='string'){
          setPoster('data:image/jpeg;base64,'+result.preview);
        }
      }).catch(()=>{});
    return ()=>controller.abort();
  },[id,token]);
  const duration=player.duration||0;
  useEffect(()=>{if(paused)player.pause();},[paused,player]);
  useEffect(()=>{onTime(currentTime);onDuration(duration);},[currentTime,duration]);
  return <View style={{flex:1,minHeight:0}}>
    <Pressable style={{flex:1}} accessibilityRole="button" accessibilityLabel={immersive?"Show preview controls":"Hide preview controls"} onPress={onToggleChrome}><View pointerEvents="none" style={{flex:1}}><VideoView
      ref={videoView}
      player={player}
      allowsPictureInPicture={allowBackgroundVideo}
      startsPictureInPictureAutomatically={allowBackgroundVideo&&isPlaying&&!paused}
      style={{flex:1}}
      nativeControls={false} contentFit="contain" surfaceType="textureView" onFirstFrameRender={()=>setFirstFrame(true)}/>
      {!firstFrame&&!!poster&&<View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image source={{uri:poster}} resizeMode="contain" style={{width:'100%',height:'100%'}} accessible={false}/>
      </View>}
    </View></Pressable>
    {!immersive&&<View style={{flexDirection:'row',alignItems:'center',gap:10,padding:10}}>
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying?'Pause':'Play'} onPress={()=>isPlaying?player.pause():player.play()}><Ionicons name={isPlaying?'pause':'play'} size={26} color="white"/></Pressable>
      <Text style={{color:'white'}}>{durationLabel(currentTime)}</Text>
      <Pressable accessibilityRole="adjustable" accessibilityLabel="Seek" accessibilityActions={[{name:'increment'},{name:'decrement'}]} onAccessibilityAction={event=>{player.currentTime=Math.max(0,Math.min(duration,currentTime+(event.nativeEvent.actionName==='increment'?5:-5)));}} onLayout={e=>setWidth(e.nativeEvent.layout.width)} onPress={e=>{player.currentTime=Math.max(0,Math.min(duration,e.nativeEvent.locationX/width*duration));}} style={{flex:1,justifyContent:'center',height:40}}><View style={{height:4,borderRadius:2,backgroundColor:'#4d5a72'}}><View pointerEvents="none" style={{height:4,width:`${duration?Math.min(100,currentTime/duration*100):0}%`,backgroundColor:'white'}}/></View></Pressable>
      <Text style={{color:'white'}}>{durationLabel(duration)}</Text>
      {Platform.OS==='ios'&&allowBackgroundVideo&&
        <VideoAirPlayButton
          prioritizeVideoDevices
          tint="white"
          activeTint="#a5bdff"
          accessibilityLabel="AirPlay video"
          style={{width:32,height:32}}
        />}
      <Pressable accessibilityRole="button" accessibilityLabel={muted?'Unmute':'Mute'} onPress={()=>{player.muted=!muted;setMuted(!muted);}}><Ionicons name={muted?'volume-mute':'volume-high'} size={24} color="white"/></Pressable>
    </View>}{status.status==='error'&&<Text accessibilityRole="alert" style={{color:'white'}}>This video format cannot be played on this device.</Text>}
  </View>;
}
