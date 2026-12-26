import {accountMessage} from './account-locale';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Airplay,LoaderCircle,PictureInPicture2,Play,Pause,Volume2,VolumeX} from 'lucide-react';
import {durationLabel} from './media-library';
import {api} from './web-account';
import {createVideoReceiver} from './web-video-receiver';
import {useWebAudio} from './web-audio-context.web';
import {
  attachVideoControls,
  type VideoControls
} from './web-video-session';
import {
  useWebPhotoRendition,
  type WebPhotoCache
} from './web-photo-rendition.web';

type DesktopAirPlayBridge={
  start:(input:{
    lease:string;
    fileId:string;
    position:number;
    playing:boolean;
    muted:boolean;
  })=>Promise<boolean>;

  status:(lease:string)=>Promise<boolean>;
  stop:(lease:string)=>Promise<boolean>;
};

type DesktopAirPlayLease={
  bridge:DesktopAirPlayBridge;
  lease:string;
  timer?:ReturnType<typeof setInterval>;
  checking:boolean;
};

function desktopAirPlayBridge(){
  if(typeof window==='undefined')return null;

  const bridge=(window as Window&{
    xidDesktopAirPlay?:DesktopAirPlayBridge;
  }).xidDesktopAirPlay;

  return bridge&&
    typeof bridge.start==='function'&&
    typeof bridge.status==='function'&&
    typeof bridge.stop==='function'
      ?bridge:null;
}

type RoutedVideo=HTMLVideoElement&{
  webkitPresentationMode?:string;
  webkitSupportsPresentationMode?:(mode:string)=>boolean;
  webkitSetPresentationMode?:(mode:string)=>void;
  webkitShowPlaybackTargetPicker?:()=>void;
  remote?:{
    prompt:()=>Promise<void>
  };
  autoPictureInPicture?:boolean;
};

function supportsPip(player:RoutedVideo){
  try{
    if(player.webkitSupportsPresentationMode?.('picture-in-picture'))
      return true;
  }catch{}

  return !!(
    document.pictureInPictureEnabled&&
    typeof player.requestPictureInPicture==='function'
  );
}

async function enterPip(player:RoutedVideo){
  if(
    document.pictureInPictureElement===player||
    player.webkitPresentationMode==='picture-in-picture'
  )return;

  if(
    player.webkitSupportsPresentationMode?.('picture-in-picture')&&
    player.webkitSetPresentationMode
  ){
    player.webkitSetPresentationMode('picture-in-picture');
    return;
  }

  if(
    document.pictureInPictureEnabled&&
    player.requestPictureInPicture
  ){
    await player.requestPictureInPicture();
    return;
  }

  throw Error('Picture-in-Picture is unavailable.');
}

function exitPip(player:RoutedVideo){
  if(document.pictureInPictureElement===player){
    try{
      void document.exitPictureInPicture().catch(()=>{});
    }catch{}
  }

  if(player.webkitPresentationMode==='picture-in-picture'){
    try{
      player.webkitSetPresentationMode?.('inline');
    }catch{}
  }
}

export default function MediaPlayer({
  id,
  name='Video',
  libraryId,
  allowExternalMedia=false,
  onTime,
  onDuration,
  paused=false,
  immersive=false,
  onToggleChrome,
  cache,localUri
}:{
  localUri?:string;
  id:string;
  name?:string;
  libraryId?:string;
  allowExternalMedia?:boolean;
  cache?:WebPhotoCache;
  immersive?:boolean;
  onToggleChrome?:()=>void;
  paused?:boolean;
  onTime:(time:number)=>void;
  onDuration:(duration:number)=>void
}){
  const video=useRef<HTMLVideoElement>(null);
  const webAudio=useWebAudio();

  const [playing,setPlaying]=useState(false);
  const [buffering,setBuffering]=useState(false);
  const pendingPlay=useRef(false);
  const playRequest=useRef(0);

  function cancelPlay(){
    playRequest.current++;
    pendingPlay.current=false;
    setPlaying(false);
    setBuffering(false);
  }

  function startPlayback(player:HTMLVideoElement){
    const request=++playRequest.current;
    pendingPlay.current=true;
    setPlaying(true);
    setBuffering(player.readyState<HTMLMediaElement.HAVE_FUTURE_DATA);
    void player.play().catch(error=>{
      if(request!==playRequest.current)return;
      cancelPlay();
      if(error.name!=='AbortError')setError(accountMessage('uiUnableToPlayThisVideoTapPlayToTryAgain',"Unable to play this video. Tap Play to try again."));
    });
  }
  const [time,setTime]=useState(0);
  const [duration,setDuration]=useState(0);
  const [muted,setMuted]=useState(false);
  const [error,setError]=useState('');
  const [pipSupported,setPipSupported]=useState(false);
  const [routeSupported,setRouteSupported]=useState(false);
  const [sourceReady,setSourceReady]=useState(false);

  const [routeKind,setRouteKind]=useState<
    'airplay'|'remote'
  >('airplay');

  const [nativeActive,setNativeActive]=useState(false);

  const nativeLease=useRef<
    DesktopAirPlayLease|null
  >(null);

  function stopNativePlayback(update=true){
    const entry=nativeLease.current;

    nativeLease.current=null;

    if(entry){
      if(entry.timer!==undefined)
        clearInterval(entry.timer);

      void entry.bridge.stop(
        entry.lease
      ).catch(()=>{});
    }

    if(update)setNativeActive(false);
  }

  const controls=useRef<VideoControls|null>(null);
  const revoked=useRef(false);
  const pausedRef=useRef(paused);

  pausedRef.current=paused;

  const rendition=useWebPhotoRendition(id,true,cache,!!localUri);

  const poster=rendition?.preview
    ?'data:image/jpeg;base64,'+rendition.preview
    :'';

  const detailsRef=useRef({name,poster});
  detailsRef.current={name,poster};

  const external=!!(
    allowExternalMedia&&libraryId&&webAudio
  );

  useEffect(()=>{
    const element=video.current as RoutedVideo|null;

    if(!element)return;

    const player:RoutedVideo=element;

    let disposed=false;
    let session:VideoControls|null=null;
    let interval:ReturnType<typeof setInterval>|null=null;
    let checking=false;

    const abort=new AbortController();

    let sourceAssigned=false;

    const routePath='files/'+id+'?airplay=1';

    const receiver=createVideoReceiver({
      issue:()=>api(routePath,{},'POST'),

      revoke:grant=>api(
        routePath,{grant},'DELETE'
      )
    });

    setSourceReady(false);
    setRouteSupported(false);
    setNativeActive(false);

    revoked.current=false;

    setError('');
    setTime(0);
    setDuration(0);
    cancelPlay();

    function stop(){
      if(disposed)return;

      disposed=true;
      revoked.current=true;
      playRequest.current++;
      pendingPlay.current=false;

      stopNativePlayback(false);

      abort.abort();

      if(interval!==null)
        clearInterval(interval);

      interval=null;

      window.removeEventListener('focus',verify);
      window.removeEventListener('pagehide',stop);
      document.removeEventListener('visibilitychange',visibility);

      // Clear system ownership before any pause event.
      session?.dispose();

      if(controls.current===session)
        controls.current=null;

      if(!player)return;

      try{player.pause();}catch{}

      exitPip(player);

      try{
        player.autoPictureInPicture=false;
      }catch{}

      // Release the authenticated stream itself,
      // not merely its visible playback controls.
      player.removeAttribute('src');

      try{player.load();}catch{}

      receiver.dispose();
    }

    const lease=webAudio?.claimPreviewMedia(stop);

    if(webAudio&&!lease){
      stop();
      return;
    }

    const close=()=>lease?lease():stop();

    async function verify(){
      if(
        disposed||
        checking||
        !external||
        !webAudio||
        !libraryId
      )return;

      checking=true;

      try{
        const allowed=await webAudio.verifyPreviewVideo(
          libraryId,id,abort.signal
        );

        if(!disposed&&!allowed){
          close();
          setPlaying(false);
          setError(accountMessage('uiVideoPlaybackAccessChanged',"Video playback access changed."));
        }
      }finally{
        checking=false;
      }
    }

    function visibility(){
      if(disposed||!player)return;

      if(!document.hidden){
        void verify();
        return;
      }

      if(!external){
        // Protected previews do not acquire a background
        // or remote video session.
        player.pause();
        return;
      }

      if(
        !player.paused&&
        !pausedRef.current&&
        supportsPip(player)
      ){
        // Browsers may require user activation or a
        // preference before automatic PiP is allowed.
        void enterPip(player).catch(()=>{});
      }
    }

    player.disablePictureInPicture=!external;

    // Remote playback remains disabled until a valid
    // receiver-compatible source has been established.
    player.disableRemotePlayback=true;
    player.setAttribute('x-webkit-airplay','deny');

    if('autoPictureInPicture' in player){
      try{
        player.autoPictureInPicture=external;
      }catch{}
    }

    const isDesktop=navigator.userAgent
      .toLowerCase()
      .includes('xcenteriddesktop/');

    const hasAirPlayPicker=
      typeof player.webkitShowPlaybackTargetPicker==='function';

    const hasRemotePicker=
      typeof player.remote?.prompt==='function';

    const canRoute=
      external&&!isDesktop&&
      (hasAirPlayPicker||hasRemotePicker);

    const normalSource=localUri??
      '/account/files/'+encodeURIComponent(id)+'?media=1';

    function assignSource(
      path:string,
      receiverAuthorized:boolean
    ){
      if(disposed)return;

      player.disableRemotePlayback=
        !receiverAuthorized;

      player.setAttribute(
        'x-webkit-airplay',
        receiverAuthorized&&hasAirPlayPicker
          ?'allow':'deny'
      );

      player.src=path;

      sourceAssigned=true;

      setSourceReady(true);
      if(pendingPlay.current&&!pausedRef.current&&!nativeLease.current)startPlayback(player);

      const nativeSupported=!!(
        external&&isDesktop&&desktopAirPlayBridge()
      );

      setRouteKind(
        hasAirPlayPicker||nativeSupported
          ?'airplay':'remote'
      );

      setRouteSupported(
        receiverAuthorized||nativeSupported
      );
    }

    if(canRoute){
      // Prepare before the user invokes the picker.
      // Safari's picker must run directly from a
      // user gesture, not after an asynchronous fetch.
      void receiver.prepare().then(grant=>{
        if(disposed)return;

        assignSource(
          grant?.path??normalSource,
          !!grant
        );
      });
    }else{
      assignSource(normalSource,false);
    }

    setPipSupported(
      external&&supportsPip(player)
    );

    if(external){
      session=attachVideoControls(
        player,
        navigator.mediaSession,
        details=>new MediaMetadata(details),
        detailsRef.current,
        ()=>!disposed&&!pausedRef.current&&
          sourceAssigned&&!nativeLease.current
      );

      controls.current=session;

      interval=setInterval(
        ()=>void verify(),
        15_000
      );

      void verify();
    }

    window.addEventListener('focus',verify);
    window.addEventListener('pagehide',stop);
    document.addEventListener('visibilitychange',visibility);

    return ()=>{
      close();
    };
  },[webAudio,id,libraryId,external,localUri]);

  useEffect(()=>{
    controls.current?.update({name,poster});
  },[name,poster]);

  useEffect(()=>{
    if(paused){
      cancelPlay();
      video.current?.pause();
      stopNativePlayback();
    }
  },[paused]);

  function togglePlayback(){
    const player=video.current;
    if(!player||revoked.current||paused||nativeLease.current)return;

    if(pendingPlay.current||!player.paused){
      cancelPlay();
      player.pause();
      return;
    }

    setError('');
    if(sourceReady){
      startPlayback(player);
    }else{
      pendingPlay.current=true;
      setPlaying(true);
      setBuffering(true);
    }
  }

  async function pictureInPicture(){
    const player=video.current as RoutedVideo|null;

    if(!player||revoked.current||!external||nativeLease.current)return;

    try{
      if(
        document.pictureInPictureElement===player||
        player.webkitPresentationMode==='picture-in-picture'
      ){
        exitPip(player);
      }else{
        await enterPip(player);
      }
    }catch{
      setError(
        accountMessage('uiPiPUnavailable',"Picture-in-Picture is unavailable in this browser.")
      );
    }
  }

  async function pickRoute(){
    const player=video.current as RoutedVideo|null;

    if(!player||revoked.current||!external)return;

    const bridge=desktopAirPlayBridge();

    if(bridge){
      if(nativeLease.current){
        stopNativePlayback();
        return;
      }

      if(pausedRef.current||!sourceReady)
        return;

      const entry:DesktopAirPlayLease={
        bridge,
        lease:crypto.randomUUID(),
        checking:false
      };

      nativeLease.current=entry;

      const position=Number.isFinite(player.currentTime)
        ?Math.max(0,player.currentTime):0;

      const playing=!player.paused;

      player.pause();

      exitPip(player);

      setError('');
      setNativeActive(true);

      try{
        const started=await bridge.start({
          lease:entry.lease,
          fileId:id,
          position,
          playing,
          muted:player.muted
        });

        if(nativeLease.current!==entry){
          // The originating preview closed while
          // the native player was being prepared.
          void bridge.stop(entry.lease).catch(()=>{});
          return;
        }

        if(!started){
          stopNativePlayback();

          setError(
            accountMessage('uiNativeAirPlayPlaybackIsUnavailable',"Native AirPlay playback is unavailable.")
          );

          return;
        }

        entry.timer=setInterval(()=>{
          if(
            entry.checking||
            nativeLease.current!==entry
          )return;

          entry.checking=true;

          void bridge.status(entry.lease)
            .then(active=>{
              if(
                !active&&nativeLease.current===entry
              ){
                stopNativePlayback();
              }
            })
            .catch(()=>{
              if(nativeLease.current===entry)
                stopNativePlayback();
            })
            .finally(()=>{
              entry.checking=false;
            });
        },1000);

      }catch{
        if(nativeLease.current===entry){
          stopNativePlayback();

          setError(
            accountMessage('uiNativeAirPlayPlaybackIsUnavailable',"Native AirPlay playback is unavailable.")
          );
        }
      }

      return;
    }

    try{
      if(player.webkitShowPlaybackTargetPicker){
        player.webkitShowPlaybackTargetPicker();
      }else if(player.remote?.prompt){
        await player.remote.prompt();
      }
    }catch(cause){
      if(
        !(cause instanceof DOMException&&
          cause.name==='NotAllowedError')
      ){
        setError(accountMessage('uiVideoRouteUnavailable',"The selected video destination is unavailable."));
      }
    }
  }

  const progress=duration>0
    ?Math.min(1,Math.max(0,time/duration)):0;

  const seekFill=progress<=0?'0px':
    progress>=1?'100%':
      `calc(${progress} * (100% - 14px) + 7px)`;

  return <div className="xc-media-player">
    <video
      ref={video}
      playsInline
      preload="auto"
      poster={poster||undefined}
      onClick={onToggleChrome}
      tabIndex={0}
      role="button"
      aria-label={immersive
        ?accountMessage('fiShowControls',"Show preview controls")
        :accountMessage('fiHideControls',"Hide preview controls")}
      onKeyDown={event=>{
        if(event.key==="Enter"||event.key===" "){
          event.preventDefault();
          onToggleChrome?.();
        }
      }}
      onPlay={event=>{
        if(
          revoked.current||
          pausedRef.current||
          nativeLease.current
        ){
          event.currentTarget.pause();
          return;
        }

        setPlaying(true);
      }}
      onPlaying={()=>{pendingPlay.current=false;setPlaying(true);setBuffering(false);}}
      onWaiting={event=>{if(!event.currentTarget.paused)setBuffering(true);}}
      onPause={cancelPlay}
      onEnded={cancelPlay}
      onTimeUpdate={event=>{
        setTime(event.currentTarget.currentTime);
        onTime(event.currentTarget.currentTime);
      }}
      onLoadedMetadata={event=>{
        const player=event.currentTarget;

        if(Number.isFinite(player.duration)){
          setDuration(player.duration);
          onDuration(player.duration);
        }

        setPipSupported(
          external&&supportsPip(player)
        );
      }}
      onError={()=>{
        cancelPlay();
        if(!revoked.current)
          setError(accountMessage('uiVideoFormatUnsupported',"This video format cannot be played on this device."));
      }}
    />

    {buffering&&<div className="xc-video-buffering" role="status" aria-label={accountMessage('uiBufferingVideo',"Buffering video")}>
      <LoaderCircle size={32} aria-hidden="true"/>
    </div>}
    <div className="xc-media-controls" hidden={immersive}>
      <button
        aria-label={playing?accountMessage('lvPause',"Pause"):accountMessage('lvPlay',"Play")}
        disabled={paused||nativeActive}
        onClick={togglePlayback}
      >
        {playing?<Pause/>:<Play/>}
      </button>

      <span>{durationLabel(time)}</span>

      <input
        className="xc-media-seek"
        aria-label={accountMessage('uiSeek',"Seek")}
        type="range"
        min={0}
        max={duration||1}
        step=".05"
        disabled={nativeActive}
        value={Math.min(time,duration||1)}
        style={{'--seek-fill':seekFill} as CSSProperties}
        onChange={event=>{
          if(video.current&&!revoked.current){
            video.current.currentTime=Number(event.target.value);
            setTime(video.current.currentTime);
            onTime(video.current.currentTime);
          }
        }}
      />

      <span>{durationLabel(duration)}</span>

      {pipSupported&&<button
        type="button"
        aria-label={accountMessage('uiPictureInPicture',"Picture-in-Picture")}
        title={accountMessage('uiPictureInPicture',"Picture-in-Picture")}
        disabled={nativeActive}
        onClick={()=>void pictureInPicture()}
      >
        <PictureInPicture2 size={20}/>
      </button>}

      {routeSupported&&<button
        type="button"
        aria-label={
          nativeActive?accountMessage('uiCloseNativeAirPlayPlayer',"Close native AirPlay player"):
          routeKind==='airplay'
            ?accountMessage('uiAirPlayVideo',"AirPlay video"):accountMessage('uiRemotePlayback',"Remote playback")
        }
        aria-pressed={nativeActive||undefined}
        title={
          nativeActive?accountMessage('uiCloseNativeAirPlayPlayer',"Close native AirPlay player"):
          routeKind==='airplay'
            ?accountMessage('uiAirPlayVideo',"AirPlay video"):accountMessage('uiRemotePlayback',"Remote playback")
        }
        onClick={()=>void pickRoute()}
      >
        <Airplay size={20}/>
      </button>}

      <button
        aria-label={muted?accountMessage('lvUnmute',"Unmute"):accountMessage('lvMute',"Mute")}
        onClick={()=>{
          if(video.current){
            video.current.muted=!muted;
            setMuted(!muted);
          }
        }}
      >
        {muted?<VolumeX/>:<Volume2/>}
      </button>
    </div>

    {nativeActive&&<span role="status">
      {accountMessage('uiAirPlayWindowHint',"Playback is in the native macOS AirPlay window.")}
    </span>}

    {error&&<span role="alert">{error}</span>}
  </div>;
}
