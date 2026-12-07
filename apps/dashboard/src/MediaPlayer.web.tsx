import {useEffect,useRef,useState} from 'react';
import {Play,Pause,Volume2,VolumeX} from 'lucide-react';
import {durationLabel} from './media-library';
export default function MediaPlayer({id,onTime,onDuration,paused=false,immersive=false,onToggleChrome}:{immersive?:boolean;onToggleChrome?:()=>void;paused?:boolean;id:string;onTime:(time:number)=>void;onDuration:(duration:number)=>void}){
  const video=useRef<HTMLVideoElement>(null);
  const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0),[muted,setMuted]=useState(false),[error,setError]=useState('');
  useEffect(()=>()=>video.current?.pause(),[]);
  useEffect(()=>{if(paused)video.current?.pause();},[paused]);
  return <div className="xc-media-player">
    <video ref={video} src={'/account/files/'+id+'?media=1'} playsInline preload="metadata" onClick={onToggleChrome} tabIndex={0} role="button" aria-label={immersive?"Show preview controls":"Hide preview controls"} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onToggleChrome?.();}}} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onTimeUpdate={event=>{setTime(event.currentTarget.currentTime);onTime(event.currentTarget.currentTime);}} onLoadedMetadata={event=>{const d=event.currentTarget.duration;if(Number.isFinite(d)){setDuration(d);onDuration(d);}}} onError={()=>setError('This video format cannot be played on this device.')}/>
    <div className="xc-media-controls" hidden={immersive}><button aria-label={playing?'Pause':'Play'} onClick={()=>{if(video.current?.paused)void video.current.play().catch(()=>setError('Unable to play this video.'));else video.current?.pause();}}>{playing?<Pause/>:<Play/>}</button>
      <span>{durationLabel(time)}</span><input aria-label="Seek" type="range" min={0} max={duration||1} step=".05" value={time} onChange={event=>{if(video.current){video.current.currentTime=Number(event.target.value);setTime(video.current.currentTime);onTime(video.current.currentTime);}}}/><span>{durationLabel(duration)}</span>
      <button aria-label={muted?'Unmute':'Mute'} onClick={()=>{if(video.current){video.current.muted=!muted;setMuted(!muted);}}}>{muted?<VolumeX/>:<Volume2/>}</button>
    </div>{error&&<span role="alert">{error}</span>}
  </div>;
}
