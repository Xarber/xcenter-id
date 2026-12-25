import {accountMessage} from './account-locale';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ActivityIndicator,Image,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer,VideoView,VideoAirPlayButton} from 'expo-video';
import {useEvent} from 'expo';
import {File,Paths} from 'expo-file-system';
import {randomUUID} from 'expo-crypto';
import {accountHost,nativeRequest} from './native-account';
import {durationLabel} from './media-library';
export default function MediaPlayer({id,name,token,localUri,onTime,onDuration,paused=false,immersive=false,onToggleChrome,allowBackgroundVideo=false,onSessionStart}:{localUri?:string;allowBackgroundVideo?:boolean;onSessionStart?:()=>void;immersive?:boolean;onToggleChrome?:()=>void;paused?:boolean;id:string;name:string;token:string;onTime:(time:number)=>void;onDuration:(duration:number)=>void}){
  const player=useVideoPlayer(null,p=>{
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
  const [sourceReady,setSourceReady]=useState(false);
  const [wantsPlay,setWantsPlay]=useState(false);
  const playIssued=useRef(false);
  const [sourceError,setSourceError]=useState(false);
  const [receiverReady,setReceiverReady]=useState(false);

  const nameRef=useRef(name);
  nameRef.current=name;

  useEffect(()=>{
    let disposed=false;
    let artwork:File|undefined;
    let grant:string|undefined;

    const abort=new AbortController();

    setPoster('');
    setFirstFrame(false);
    setSourceReady(false);
    setWantsPlay(false);
    playIssued.current=false;
    setSourceError(false);
    setReceiverReady(false);

    const revoke=(value:string)=>{
      void nativeRequest(
        'files/'+id+'?airplay=1',
        token,{grant:value},'DELETE'
      ).catch(()=>{});
    };

    const loadArtwork=async()=>{
      const controller=new AbortController();

      const cancel=()=>controller.abort();

      abort.signal.addEventListener(
        'abort',cancel,{once:true}
      );

      const timeout=setTimeout(cancel,2500);

      try{
        const result=await nativeRequest(
          'files/'+id+'?preview=1',
          token,undefined,'GET',controller.signal
        );

        if(disposed||
           typeof result?.preview!=='string'||
           result.preview.length>2800000)return;

        const binary=atob(result.preview);

        if(binary.length>2*1024*1024||
           binary.charCodeAt(0)!==0xff||
           binary.charCodeAt(1)!==0xd8||
           binary.charCodeAt(2)!==0xff)return;

        setPoster(
          'data:image/jpeg;base64,'+result.preview
        );

        if(!allowBackgroundVideo)return;
        artwork=new File(
          Paths.cache,
          'xid-video-artwork-'+randomUUID()+'.jpg'
        );

        artwork.create();

        artwork.writeSync(
          Uint8Array.from(
            binary,c=>c.charCodeAt(0)
          )
        );

        if(!artwork.exists||artwork.size!==binary.length)
          throw new Error('Incomplete artwork cache file');

        console.info('[XIDVideoArtwork] thumbnail-prepared');

      }catch{

        if(!disposed)
          console.info('[XIDVideoArtwork] thumbnail-unavailable');

        try{
          if(artwork?.exists)artwork.delete();
        }catch{}

        artwork=undefined;
      }finally{
        clearTimeout(timeout);

        abort.signal.removeEventListener(
          'abort',cancel
        );
      }
    };

    const prepareReceiver=async()=>{
      if(Platform.OS!=='ios'||
         !allowBackgroundVideo)return;

      try{
        const result=await nativeRequest(
          'files/'+id+'?airplay=1',
          token,{},'POST',abort.signal
        );

        if(typeof result?.grant!=='string'||
           !/^[A-Za-z0-9_-]{43}$/.test(result.grant)||
           result.path!=='/airplay-media/'+result.grant||
           !Number.isFinite(result.expires)||
           result.expires<=Date.now())return;

        if(disposed){
          revoke(result.grant);
          return;
        }

        grant=result.grant;

      }catch{
        // Preserve ordinary private playback when a
        // receiver grant cannot be issued.
      }
    };

    void (async()=>{
      const artworkTask=localUri?Promise.resolve():loadArtwork();
      if(allowBackgroundVideo){
        // Keep artwork optional and bound receiver preparation so the
        // main video can play even when the optional requests are slow.
        let timeout:ReturnType<typeof setTimeout>|undefined;
        await Promise.race([
          prepareReceiver(),
          new Promise<void>(resolve=>{timeout=setTimeout(resolve,750);})
        ]);
        if(timeout)clearTimeout(timeout);
        // Expo snapshots metadata when replacing a source. Wait for the bounded poster request.
        if(Platform.OS==='ios')await artworkTask;
      }

      if(disposed)return;

      const metadata={
        title:nameRef.current,
        artwork:allowBackgroundVideo?artwork?.uri:undefined
      };

      try{
        if(grant){
          player.allowsExternalPlayback=true;

          await player.replaceAsync({
            uri:accountHost+'/airplay-media/'+grant,
            useCaching:false,
            metadata
          });

          if(!disposed)setReceiverReady(true);

        }else{
          if(Platform.OS==='ios')
            player.allowsExternalPlayback=false;

          await player.replaceAsync(localUri?{uri:localUri,useCaching:false,metadata}:{
            uri:accountHost+'/account/files/'+id+'?media=1',
            headers:{
              Authorization:'Bearer '+token,
              'X-AuthNJS-Native':'account-manager'
            },
            useCaching:false,
            metadata
          });
        }

        if(!disposed)setSourceReady(true);

      }catch{
        if(!disposed)setSourceError(true);
      }
    })();

    return ()=>{
      disposed=true;
      abort.abort();

      if(grant)revoke(grant);

      try{
        if(artwork?.exists)artwork.delete();
      }catch{}
    };
  },[id,token,player,allowBackgroundVideo,localUri]);

  const duration=player.duration||0;
  const buffering=!paused&&!sourceError&&status.status!=='error'&&
    (wantsPlay&&!isPlaying||status.status==='loading'&&isPlaying);

  useEffect(()=>{
    if(paused||sourceError||status.status==='error'){
      playIssued.current=false;
      player.pause();
      setWantsPlay(false);
      return;
    }
    if(isPlaying)return;
    // The native player decides how much data is enough. Calling play
    // while it loads lets it start as soon as a playable range arrives.
    if(!wantsPlay||!sourceReady||playIssued.current)return;
    playIssued.current=true;
    const end=player.duration;
    if(end>0&&player.currentTime>=end-.05)player.currentTime=0;
    player.play();
  },[paused,player,sourceReady,sourceError,status.status,wantsPlay,isPlaying]);

  useEffect(()=>{
    const ended=player.addListener('playToEnd',()=>{
      playIssued.current=false;
      setWantsPlay(false);
    });
    const playback=player.addListener('playingChange',event=>{
      if(!event.isPlaying&&event.oldIsPlaying&&player.status==='readyToPlay'){
        playIssued.current=false;
        setWantsPlay(false);
      }
    });
    return ()=>{ended.remove();playback.remove();};
  },[player]);

  function togglePlayback(){
    if(paused)return;
    if(player.playing||wantsPlay){
      playIssued.current=false;
      setWantsPlay(false);
      player.pause();
    }else{
      playIssued.current=false;
      setWantsPlay(true);
    }
  }
  useEffect(()=>{onTime(currentTime);onDuration(duration);},[currentTime,duration]);
  return <View style={{flex:1,minHeight:0}}>
    <Pressable style={{flex:1}} accessibilityRole="button" accessibilityLabel={immersive?accountMessage('fiShowControls',"Show preview controls"):accountMessage('fiHideControls',"Hide preview controls")} onPress={onToggleChrome}><View pointerEvents="none" style={{flex:1}}><VideoView
      ref={videoView}
      player={player}
      allowsPictureInPicture={allowBackgroundVideo}
      startsPictureInPictureAutomatically={allowBackgroundVideo&&isPlaying&&!paused}
      style={{flex:1}}
      nativeControls={false} contentFit="contain" surfaceType="textureView" onFirstFrameRender={()=>setFirstFrame(true)}/>
      {!firstFrame&&!!poster&&<View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image source={{uri:poster}} resizeMode="contain" style={{width:'100%',height:'100%'}} accessible={false}/>
      </View>}
      {buffering&&<View pointerEvents="none" style={[StyleSheet.absoluteFill,styles.buffering]}>
        <ActivityIndicator size="large" color="white" accessibilityLabel={accountMessage('uiBufferingVideo',"Buffering video")}/>
      </View>}
    </View></Pressable>
    {!immersive&&<View style={{flexDirection:'row',alignItems:'center',gap:10,padding:10}}>
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying||wantsPlay?accountMessage('lvPause',"Pause"):accountMessage('lvPlay',"Play")} disabled={paused||sourceError||status.status==='error'} onPress={togglePlayback} hitSlop={8}><Ionicons name={isPlaying||wantsPlay?'pause':'play'} size={26} color="white"/></Pressable>
      <Text style={{color:'white'}}>{durationLabel(currentTime)}</Text>
      <Pressable accessibilityRole="adjustable" accessibilityLabel={accountMessage('uiSeek',"Seek")} accessibilityActions={[{name:'increment'},{name:'decrement'}]} onAccessibilityAction={event=>{player.currentTime=Math.max(0,Math.min(duration,currentTime+(event.nativeEvent.actionName==='increment'?5:-5)));}} onLayout={e=>setWidth(e.nativeEvent.layout.width)} onPress={e=>{player.currentTime=Math.max(0,Math.min(duration,e.nativeEvent.locationX/width*duration));}} style={{flex:1,justifyContent:'center',height:40}}><View style={{height:4,borderRadius:2,backgroundColor:'#4d5a72'}}><View pointerEvents="none" style={{height:4,width:`${duration?Math.min(100,currentTime/duration*100):0}%`,backgroundColor:'white'}}/></View></Pressable>
      <Text style={{color:'white'}}>{durationLabel(duration)}</Text>
      {Platform.OS==='ios'&&receiverReady&&
        <VideoAirPlayButton
          prioritizeVideoDevices
          tint="white"
          activeTint="#a5bdff"
          accessibilityLabel={accountMessage('uiAirPlayVideo',"AirPlay video")}
          style={{width:32,height:32}}
        />}
      <Pressable accessibilityRole="button" accessibilityLabel={muted?accountMessage('lvUnmute',"Unmute"):accountMessage('lvMute',"Mute")} onPress={()=>{player.muted=!muted;setMuted(!muted);}}><Ionicons name={muted?'volume-mute':'volume-high'} size={24} color="white"/></Pressable>
    </View>}{(sourceError||status.status==='error')&&<Text accessibilityRole="alert" style={{color:'white'}}>{accountMessage('uiVideoFormatUnsupported',"This video format cannot be played on this device.")}</Text>}
  </View>;
}

const styles=StyleSheet.create({buffering:{alignItems:'center',justifyContent:'center'}});
