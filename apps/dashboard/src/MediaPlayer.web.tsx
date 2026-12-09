import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Play,Pause,Volume2,VolumeX} from 'lucide-react';
import {durationLabel} from './media-library';
export default function MediaPlayer({id,onTime,onDuration,paused=false,immersive=false,onToggleChrome}:{immersive?:boolean;onToggleChrome?:()=>void;paused?:boolean;id:string;onTime:(time:number)=>void;onDuration:(duration:number)=>void}){
  const video=useRef<HTMLVideoElement>(null);
  const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0),[muted,setMuted]=useState(false),[error,setError]=useState('');
  const [poster,setPoster]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setPoster('');
    void fetch('/account/files/'+encodeURIComponent(id)+'?preview=full',{
      credentials:'same-origin',cache:'no-store',signal:controller.signal
    }).then(response=>{
      if(!response.ok)throw new Error('Preview unavailable.');
      return response.json();
    }).then(result=>{
      if(!controller.signal.aborted&&typeof result?.preview==='string'){
        setPoster('data:image/jpeg;base64,'+result.preview);
      }
    }).catch(()=>{});
    return ()=>controller.abort();
  },[id]);
  useEffect(()=>()=>video.current?.pause(),[]);
  useEffect(()=>{if(paused)video.current?.pause();},[paused]);
  const progress=duration>0?Math.min(1,Math.max(0,time/duration)):0;
  const seekFill=progress<=0?'0px':progress>=1?'100%':`calc(${progress} * (100% - 14px) + 7px)`;
  return <div className="xc-media-player">
    <video ref={video} src={'/account/files/'+id+'?media=1'} playsInline preload="auto" poster={poster||undefined} onClick={onToggleChrome} tabIndex={0} role="button" aria-label={immersive?"Show preview controls":"Hide preview controls"} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onToggleChrome?.();}}} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onTimeUpdate={event=>{setTime(event.currentTarget.currentTime);onTime(event.currentTarget.currentTime);}} onLoadedMetadata={event=>{const d=event.currentTarget.duration;if(Number.isFinite(d)){setDuration(d);onDuration(d);}}} onError={()=>setError('This video format cannot be played on this device.')}/>
    <div className="xc-media-controls" hidden={immersive}><button aria-label={playing?'Pause':'Play'} onClick={()=>{if(video.current?.paused)void video.current.play().catch(()=>setError('Unable to play this video.'));else video.current?.pause();}}>{playing?<Pause/>:<Play/>}</button>
      <span>{durationLabel(time)}</span><input className="xc-media-seek" aria-label="Seek" type="range" min={0} max={duration||1} step=".05" value={time} style={{'--seek-fill':seekFill} as CSSProperties} onChange={event=>{if(video.current){video.current.currentTime=Number(event.target.value);setTime(video.current.currentTime);onTime(video.current.currentTime);}}}/><span>{durationLabel(duration)}</span>
      <button aria-label={muted?'Unmute':'Mute'} onClick={()=>{if(video.current){video.current.muted=!muted;setMuted(!muted);}}}>{muted?<VolumeX/>:<Volume2/>}</button>
    </div>{error&&<span role="alert">{error}</span>}
  </div>;
}
