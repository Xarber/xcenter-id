import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Airplay,PictureInPicture2,Play,Pause,Volume2,VolumeX} from 'lucide-react';
import {durationLabel} from './media-library';
import {useWebAudio} from './web-audio-context.web';
import {
  attachVideoControls,
  type VideoControls
} from './web-video-session';
import {
  useWebPhotoRendition,
  type WebPhotoCache
} from './web-photo-rendition.web';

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
  cache
}:{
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
  const [time,setTime]=useState(0);
  const [duration,setDuration]=useState(0);
  const [muted,setMuted]=useState(false);
  const [error,setError]=useState('');
  const [pipSupported,setPipSupported]=useState(false);
  const [routeSupported,setRouteSupported]=useState(false);

  const controls=useRef<VideoControls|null>(null);
  const revoked=useRef(false);
  const pausedRef=useRef(paused);

  pausedRef.current=paused;

  const rendition=useWebPhotoRendition(id,true,cache);

  const poster=rendition?.preview
    ?'data:image/jpeg;base64,'+rendition.preview
    :'';

  const detailsRef=useRef({name,poster});
  detailsRef.current={name,poster};

  const external=!!(
    allowExternalMedia&&libraryId&&webAudio
  );

  useEffect(()=>{
    const player=video.current as RoutedVideo|null;

    if(!player)return;

    let disposed=false;
    let session:VideoControls|null=null;
    let interval:ReturnType<typeof setInterval>|null=null;
    let checking=false;

    const abort=new AbortController();

    revoked.current=false;

    setError('');
    setTime(0);
    setDuration(0);
    setPlaying(false);

    function stop(){
      if(disposed)return;

      disposed=true;
      revoked.current=true;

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
          setError('Video playback access changed.');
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
    player.disableRemotePlayback=!external;

    player.setAttribute(
      'x-webkit-airplay',
      external?'allow':'deny'
    );

    if('autoPictureInPicture' in player){
      try{
        player.autoPictureInPicture=external;
      }catch{}
    }

    player.src='/account/files/'+encodeURIComponent(id)+'?media=1';

    setPipSupported(
      external&&supportsPip(player)
    );

    setRouteSupported(
      external&&(
        typeof player.webkitShowPlaybackTargetPicker==='function'||
        typeof player.remote?.prompt==='function'
      )
    );

    if(external){
      session=attachVideoControls(
        player,
        navigator.mediaSession,
        details=>new MediaMetadata(details),
        detailsRef.current,
        ()=>!disposed&&!pausedRef.current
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
  },[webAudio,id,libraryId,external]);

  useEffect(()=>{
    controls.current?.update({name,poster});
  },[name,poster]);

  useEffect(()=>{
    if(paused)video.current?.pause();
  },[paused]);

  async function togglePlayback(){
    const player=video.current;

    if(!player||revoked.current||paused)return;

    if(player.paused){
      try{
        await player.play();
      }catch{
        setError('Unable to play this video.');
      }
    }else{
      player.pause();
    }
  }

  async function pictureInPicture(){
    const player=video.current as RoutedVideo|null;

    if(!player||revoked.current||!external)return;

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
        'Picture-in-Picture is unavailable in this browser.'
      );
    }
  }

  async function pickRoute(){
    const player=video.current as RoutedVideo|null;

    if(!player||revoked.current||!external)return;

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
        setError('The selected video destination is unavailable.');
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
        ?"Show preview controls"
        :"Hide preview controls"}
      onKeyDown={event=>{
        if(event.key==="Enter"||event.key===" "){
          event.preventDefault();
          onToggleChrome?.();
        }
      }}
      onPlay={event=>{
        if(revoked.current||pausedRef.current){
          event.currentTarget.pause();
          return;
        }

        setPlaying(true);
      }}
      onPause={()=>setPlaying(false)}
      onEnded={()=>setPlaying(false)}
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
        if(!revoked.current)
          setError('This video format cannot be played on this device.');
      }}
    />

    <div className="xc-media-controls" hidden={immersive}>
      <button
        aria-label={playing?'Pause':'Play'}
        onClick={()=>void togglePlayback()}
      >
        {playing?<Pause/>:<Play/>}
      </button>

      <span>{durationLabel(time)}</span>

      <input
        className="xc-media-seek"
        aria-label="Seek"
        type="range"
        min={0}
        max={duration||1}
        step=".05"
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
        aria-label="Picture-in-Picture"
        title="Picture-in-Picture"
        onClick={()=>void pictureInPicture()}
      >
        <PictureInPicture2 size={20}/>
      </button>}

      {routeSupported&&<button
        type="button"
        aria-label="AirPlay video"
        title="AirPlay video"
        onClick={()=>void pickRoute()}
      >
        <Airplay size={20}/>
      </button>}

      <button
        aria-label={muted?'Unmute':'Mute'}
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

    {error&&<span role="alert">{error}</span>}
  </div>;
}
