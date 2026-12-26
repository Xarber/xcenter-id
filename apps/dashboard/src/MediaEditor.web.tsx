import {accountMessage} from './account-locale';
import {useEffect,useRef,useState,type KeyboardEvent as ReactKeyboardEvent,type PointerEvent as ReactPointerEvent} from 'react';
import {Check,Pause,Play,RotateCcw,X} from 'lucide-react';
import {api} from './web-account';
import {durationLabel,entireCrop,type Crop,type MediaEdit} from './media-library';
import {applyAspectPreset,clampTrimRange,presetRatio,updateCropByHandle,updateTrimHandle,type AspectPreset,type CropHandle,type TrimHandle,type TrimRange} from './media-editor';

const presets:AspectPreset[]=['free','original','1:1','4:3','16:9'];
const handles:Array<{id:CropHandle;label:()=>string}>=[
  {id:'nw',label:()=>accountMessage('uiResizeTopLeft',"Resize top-left crop corner")},
  {id:'n',label:()=>accountMessage('uiResizeTop',"Resize top crop edge")},
  {id:'ne',label:()=>accountMessage('uiResizeTopRight',"Resize top-right crop corner")},
  {id:'e',label:()=>accountMessage('uiResizeRight',"Resize right crop edge")},
  {id:'se',label:()=>accountMessage('uiResizeBottomRight',"Resize bottom-right crop corner")},
  {id:'s',label:()=>accountMessage('uiResizeBottom',"Resize bottom crop edge")},
  {id:'sw',label:()=>accountMessage('uiResizeBottomLeft',"Resize bottom-left crop corner")},
  {id:'w',label:()=>accountMessage('uiResizeLeft',"Resize left crop edge")},
];

export default function MediaEditor({duration,video,onSave,onCancel,onExportFrame,busy,id}:{duration:number;video:boolean;onSave:(edit:MediaEdit)=>void;onCancel?:()=>void;onExportFrame?:(time:number)=>void;busy:boolean;id:string}){
  const [crop,setCrop]=useState<Crop>(entireCrop);
  const [preset,setPreset]=useState<AspectPreset>('free');
  const [aspect,setAspect]=useState(16/9);
  const [trim,setTrim]=useState<TrimRange>(()=>clampTrimRange({start:0,end:duration||1},duration||1));
  const [playhead,setPlayhead]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [preview,setPreview]=useState('');
  const [frames,setFrames]=useState<string[]>([]);
  const [stage,setStage]=useState({width:320,height:240});
  const stageRef=useRef<HTMLDivElement>(null);
  const frameRef=useRef<HTMLDivElement>(null);
  const trackRef=useRef<HTMLDivElement>(null);
  const videoRef=useRef<HTMLVideoElement>(null);
  const dragRef=useRef<{kind:'crop';handle:CropHandle;x:number;y:number;initial:Crop}|{kind:'trim';handle:TrimHandle;x:number;initial:TrimRange;playhead:number}|null>(null);

  const safeDuration=duration>0?duration:1;
  const lockedRatio=presetRatio(preset,aspect);

  useEffect(()=>{
    setTrim(clampTrimRange({start:0,end:safeDuration},safeDuration));
    setPlayhead(0);
    setCrop(entireCrop);
    setPreset('free');
    setFrames([]);
    const controller=new AbortController();
    void api('files/'+id+'?preview=full',undefined,'GET',controller.signal)
      .then(result=>setPreview(result.preview||''))
      .catch(()=>{});
    return ()=>controller.abort();
  },[id,safeDuration]);

  useEffect(()=>{
    if(!video||duration<=0)return;
    let cancelled=false;
    const probe=document.createElement('video');
    probe.muted=true;probe.playsInline=true;probe.preload='auto';
    probe.src='/account/files/'+id+'?media=1';
    const extract=async()=>{
      await new Promise<void>((resolve,reject)=>{
        if(probe.readyState>=1)return resolve();
        probe.onloadeddata=()=>resolve();
        probe.onerror=()=>reject();
      });
      const width=80,height=Math.max(40,Math.round(80*(probe.videoHeight||9)/(probe.videoWidth||16)));
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const context=canvas.getContext('2d');
      if(!context)return;
      const count=6,captured:string[]=[];
      for(let i=0;i<count;i++){
        if(cancelled)return;
        const target=Math.min(Math.max(0,duration-0.02),(i+0.5)/count*duration);
        await new Promise<void>(resolve=>{
          const timer=setTimeout(resolve,1200);
          probe.onseeked=()=>{clearTimeout(timer);resolve();};
          probe.currentTime=target;
        });
        if(cancelled)return;
        context.drawImage(probe,0,0,width,height);
        captured.push(canvas.toDataURL('image/jpeg',0.6));
      }
      if(!cancelled&&captured.length)setFrames(captured);
    };
    void extract().catch(()=>{});
    return ()=>{cancelled=true;probe.removeAttribute('src');probe.load();};
  },[id,video,duration]);

  useEffect(()=>()=>videoRef.current?.pause(),[]);

  useEffect(()=>{
    const node=stageRef.current;
    if(!node)return;
    const measure=()=>{
      const rect=node.getBoundingClientRect();
      if(rect.width>0&&rect.height>0)setStage({width:Math.max(120,rect.width-40),height:Math.max(120,rect.height-40)});
    };
    measure();
    if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);

  const frameW=Math.min(stage.width,stage.height*aspect);
  const frameH=frameW/aspect;

  const seekTo=(seconds:number)=>{
    if(videoRef.current)videoRef.current.currentTime=seconds;
    setPlayhead(seconds);
  };

  const togglePlay=()=>{
    const player=videoRef.current;
    if(!player)return;
    if(player.paused){
      if(player.currentTime<trim.start||player.currentTime>=trim.end-0.02)player.currentTime=trim.start;
      void player.play().catch(()=>{});
    }else{
      player.pause();
    }
  };

  const startCropDrag=(handle:CropHandle,event:ReactPointerEvent<HTMLElement>)=>{
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current={kind:'crop',handle,x:event.clientX,y:event.clientY,initial:crop};
  };

  const startTrimDrag=(handle:TrimHandle,event:ReactPointerEvent<HTMLElement>)=>{
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    videoRef.current?.pause();
    dragRef.current={kind:'trim',handle,x:event.clientX,initial:trim,playhead};
  };

  const moveDrag=(event:ReactPointerEvent<HTMLElement>)=>{
    const drag=dragRef.current;
    if(!drag)return;
    if(drag.kind==='crop'){
      const box=frameRef.current?.getBoundingClientRect();
      if(!box||box.width<=0||box.height<=0)return;
      setCrop(updateCropByHandle(drag.initial,drag.handle,(event.clientX-drag.x)/box.width,(event.clientY-drag.y)/box.height,lockedRatio));
      return;
    }
    const track=trackRef.current?.getBoundingClientRect();
    if(!track||track.width<=0)return;
    const delta=((event.clientX-drag.x)/track.width)*safeDuration;
    const next=updateTrimHandle(drag.initial,drag.handle,delta,safeDuration,drag.playhead);
    setTrim(next.range);
    seekTo(next.playhead);
  };

  const endDrag=()=>{dragRef.current=null;};

  const nudgeCropKey=(handle:CropHandle,event:ReactKeyboardEvent<HTMLElement>)=>{
    const step=event.shiftKey?0.05:0.02;
    let dx=0,dy=0;
    if(event.key==='ArrowLeft')dx=-step;
    else if(event.key==='ArrowRight')dx=step;
    else if(event.key==='ArrowUp')dy=-step;
    else if(event.key==='ArrowDown')dy=step;
    else return;
    event.preventDefault();
    setCrop(current=>updateCropByHandle(current,handle,dx,dy,lockedRatio));
  };

  const nudgeTrimKey=(handle:TrimHandle,event:ReactKeyboardEvent<HTMLElement>)=>{
    const step=event.shiftKey?0.5:0.1;
    let delta=0;
    if(event.key==='ArrowLeft')delta=-step;
    else if(event.key==='ArrowRight')delta=step;
    else return;
    event.preventDefault();
    videoRef.current?.pause();
    const next=updateTrimHandle(trim,handle,delta,safeDuration,playhead);
    setTrim(next.range);
    seekTo(next.playhead);
  };

  const valid=crop.x+crop.width<=1.000001&&crop.y+crop.height<=1.000001&&crop.width>0&&crop.height>0&&(!video||(duration>0&&trim.end>trim.start&&trim.end<=duration));
  const clampedPlayhead=Math.min(trim.end,Math.max(trim.start,playhead));
  const startPct=(trim.start/safeDuration)*100;
  const endPct=(trim.end/safeDuration)*100;
  const playPct=(clampedPlayhead/safeDuration)*100;
  const stripItems=frames.length?frames:preview?Array.from({length:6},()=>'data:image/jpeg;base64,'+preview):[];

  return <section className="xc-media-editor-sheet" aria-label={video?accountMessage('uiEditVideo',"Edit video"):accountMessage('uiEditPhoto',"Edit photo")} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
    <header className="xc-media-editor-head">
      <button type="button" className="xc-photo-control" aria-label={accountMessage('dpCancelEditing',"Cancel editing")} onClick={onCancel}><X/></button>
      <strong>{accountMessage('lvEdit',"Edit")}</strong>
      <div className="xc-media-editor-actions">
        <button type="button" className="xc-photo-control" aria-label={accountMessage('uiResetEdits',"Reset edits")} title={accountMessage('uiReset',"Reset")} onClick={()=>{setCrop(entireCrop);setPreset('free');setTrim(clampTrimRange({start:0,end:safeDuration},safeDuration));seekTo(0);}}><RotateCcw/></button>
        <button type="button" className="xc-photo-control xc-media-save" disabled={busy||!valid} onClick={()=>onSave(video?{kind:'trim',start:trim.start,end:trim.end,crop}:{kind:'crop',crop})}><Check/><span>{accountMessage('uiSaveEditedCopy',"Save edited copy")}</span></button>
      </div>
    </header>
    <div ref={stageRef} className="xc-editor-stage">
      <div ref={frameRef} className="xc-editor-frame" style={{width:Math.round(frameW)+'px',height:Math.round(frameH)+'px'}}>
        <div className="xc-editor-clip" aria-hidden="true">
          {!preview&&!video&&<span className="xc-media-loading">{accountMessage('uiLoadingCropPreview',"Loading crop preview…")}</span>}
          {video?<video ref={videoRef} src={'/account/files/'+id+'?media=1'} poster={preview?'data:image/jpeg;base64,'+preview:undefined} playsInline preload="metadata"
            onLoadedMetadata={event=>{const v=event.currentTarget;if(v.videoWidth&&v.videoHeight)setAspect(v.videoWidth/v.videoHeight);}}
            onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
            onTimeUpdate={event=>{const current=event.currentTarget.currentTime;if(playing&&current>=trim.end){event.currentTarget.pause();seekTo(trim.start);}else if(playing){setPlayhead(current);}}}/>:
            preview&&<img src={'data:image/jpeg;base64,'+preview} alt={accountMessage('uiCropPreview',"Crop preview")} draggable={false} onLoad={event=>{const img=event.currentTarget;if(img.naturalWidth&&img.naturalHeight)setAspect(img.naturalWidth/img.naturalHeight);}}/>}
          {(preview||video)&&<div className="xc-crop-scrim" style={{left:crop.x*100+'%',top:crop.y*100+'%',width:crop.width*100+'%',height:crop.height*100+'%'}}/>}
        </div>
        {(preview||video)&&<div className="xc-crop-box" role="slider" tabIndex={0} aria-label={accountMessage('uiMoveCropRegion',"Move crop region")} aria-valuetext={`${Math.round(crop.width*100)}% by ${Math.round(crop.height*100)}%`}
          style={{left:crop.x*100+'%',top:crop.y*100+'%',width:crop.width*100+'%',height:crop.height*100+'%'}}
          onPointerDown={event=>startCropDrag('move',event)} onKeyDown={event=>nudgeCropKey('move',event)}>
          <span className="xc-crop-grid-v" aria-hidden="true"/><span className="xc-crop-grid-v xc-crop-grid-v2" aria-hidden="true"/>
          <span className="xc-crop-grid-h" aria-hidden="true"/><span className="xc-crop-grid-h xc-crop-grid-h2" aria-hidden="true"/>
          {handles.map(handle=><button key={handle.id} type="button" className={'xc-crop-handle xc-crop-handle-'+handle.id} aria-label={handle.label()} role="slider"
            onPointerDown={event=>startCropDrag(handle.id,event)} onKeyDown={event=>nudgeCropKey(handle.id,event)}/>)}
        </div>}
      </div>
    </div>
    <div className="xc-editor-toolbar">
      <div className="xc-editor-presets" role="group" aria-label={accountMessage('uiAspectRatio',"Aspect ratio")}>
        {presets.map(item=><button key={item} type="button" aria-pressed={preset===item} onClick={()=>{setPreset(item);setCrop(current=>applyAspectPreset(current,presetRatio(item,aspect)));}}>{item==='free'?accountMessage('dxFree',"Free"):item==='original'?accountMessage('uiOriginal',"Original"):item}</button>)}
      </div>
      {video&&<div className="xc-trim-panel">
        <div className="xc-trim-meta">
          <button type="button" className="xc-trim-play" aria-label={playing?accountMessage('uiPauseSegment',"Pause segment"):accountMessage('uiPlaySegment',"Play segment")} onClick={togglePlay}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
          <span>{durationLabel(trim.start)} – {durationLabel(trim.end)} · {durationLabel(trim.end-trim.start)}</span>
          {onExportFrame&&<button type="button" className="xc-trim-frame" disabled={busy||duration<=0} onClick={()=>onExportFrame(playhead)}>{accountMessage('fiExportFrame',"Export current frame")}</button>}
        </div>
        <div ref={trackRef} className="xc-trim-track">
          <div className="xc-trim-strip" aria-hidden="true">{stripItems.map((src,i)=><img key={i} src={src} alt=""/>)}</div>
          <div className="xc-trim-dim" style={{left:0,width:startPct+'%'}} aria-hidden="true"/>
          <div className="xc-trim-dim" style={{left:endPct+'%',right:0}} aria-hidden="true"/>
          <div className="xc-trim-window" style={{left:startPct+'%',width:(endPct-startPct)+'%'}} aria-hidden="true"/>
          <button type="button" className="xc-trim-playhead" role="slider" aria-label={accountMessage('uiTrimPlayhead',"Trim playhead")} aria-valuemin={trim.start} aria-valuemax={trim.end} aria-valuenow={playhead} style={{left:playPct+'%'}}
            onPointerDown={event=>startTrimDrag('playhead',event)} onKeyDown={event=>nudgeTrimKey('playhead',event)}/>
          <button type="button" className="xc-trim-handle xc-trim-start" role="slider" aria-label={accountMessage('uiTrimStart',"Trim start")} aria-valuemin={0} aria-valuemax={trim.end} aria-valuenow={trim.start} style={{left:startPct+'%'}}
            onPointerDown={event=>startTrimDrag('start',event)} onKeyDown={event=>nudgeTrimKey('start',event)}/>
          <button type="button" className="xc-trim-handle xc-trim-end" role="slider" aria-label={accountMessage('uiTrimEnd',"Trim end")} aria-valuemin={trim.start} aria-valuemax={safeDuration} aria-valuenow={trim.end} style={{left:endPct+'%'}}
            onPointerDown={event=>startTrimDrag('end',event)} onKeyDown={event=>nudgeTrimKey('end',event)}/>
        </div>
      </div>}
    </div>
  </section>;
}
