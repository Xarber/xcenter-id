import type {Crop} from './media-library';

export type CropHandle='move'|'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w';
export type AspectPreset='free'|'original'|'1:1'|'4:3'|'16:9';
export type TrimHandle='start'|'end'|'playhead';
export type TrimRange={start:number;end:number};

export const minCropSize=0.05;
export const minTrimDuration=0.1;

const round= (value:number)=>Math.round(value*10000)/10000;
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));

export function presetRatio(preset:AspectPreset,imageAspect:number):number|null{
  if(preset==='free')return null;
  const safeAspect=Number.isFinite(imageAspect)&&imageAspect>0?imageAspect:1;
  const target=preset==='original'?safeAspect:preset==='1:1'?1:preset==='4:3'?4/3:16/9;
  return target/safeAspect;
}

export function clampCrop(crop:Crop):Crop{
  const width=clamp(Number.isFinite(crop.width)?crop.width:1,minCropSize,1);
  const height=clamp(Number.isFinite(crop.height)?crop.height:1,minCropSize,1);
  const x=clamp(Number.isFinite(crop.x)?crop.x:0,0,1-width);
  const y=clamp(Number.isFinite(crop.y)?crop.y:0,0,1-height);
  return {x:round(x),y:round(y),width:round(width),height:round(height)};
}

export function applyAspectPreset(crop:Crop,normRatio:number|null):Crop{
  const current=clampCrop(crop);
  if(!normRatio||!Number.isFinite(normRatio)||normRatio<=0)return current;
  const cx=current.x+current.width/2,cy=current.y+current.height/2;
  let width=current.width,height=width/normRatio;
  if(height>1){height=1;width=height*normRatio;}
  if(width>1){width=1;height=width/normRatio;}
  if(width<minCropSize){width=minCropSize;height=width/normRatio;}
  if(height<minCropSize){height=minCropSize;width=height*normRatio;}
  if(width>1||height>1){
    if(normRatio>=1){width=1;height=Math.max(minCropSize,1/normRatio);}
    else{height=1;width=Math.max(minCropSize,normRatio);}
  }
  const x=clamp(cx-width/2,0,1-width);
  const y=clamp(cy-height/2,0,1-height);
  return clampCrop({x,y,width,height});
}

export function updateCropByHandle(startCrop:Crop,handle:CropHandle,dx:number,dy:number,normRatio:number|null=null):Crop{
  const s=clampCrop(startCrop);
  if(handle==='move'){
    return clampCrop({
      x:clamp(s.x+dx,0,1-s.width),
      y:clamp(s.y+dy,0,1-s.height),
      width:s.width,
      height:s.height,
    });
  }
  const movesW=handle.includes('w'),movesE=handle.includes('e'),movesN=handle.includes('n'),movesS=handle.includes('s');
  let left=s.x,right=s.x+s.width,top=s.y,bottom=s.y+s.height;
  if(movesW)left=clamp(s.x+dx,0,right-minCropSize);
  if(movesE)right=clamp(s.x+s.width+dx,left+minCropSize,1);
  if(movesN)top=clamp(s.y+dy,0,bottom-minCropSize);
  if(movesS)bottom=clamp(s.y+s.height+dy,top+minCropSize,1);

  if(normRatio&&Number.isFinite(normRatio)&&normRatio>0){
    const anchorX=movesW?right:movesE?left:(left+right)/2;
    const anchorY=movesN?bottom:movesS?top:(top+bottom)/2;
    let width=right-left,height=bottom-top;
    if((movesN||movesS)&&!(movesW||movesE)){
      width=height*normRatio;
    }else if((movesW||movesE)&&!(movesN||movesS)){
      height=width/normRatio;
    }else if(Math.abs(dx)>=Math.abs(dy)*normRatio){
      height=width/normRatio;
    }else{
      width=height*normRatio;
    }
    const maxW=movesW?anchorX:movesE?1-anchorX:Math.min(anchorX,1-anchorX)*2;
    const maxH=movesN?anchorY:movesS?1-anchorY:Math.min(anchorY,1-anchorY)*2;
    if(width>maxW){width=maxW;height=width/normRatio;}
    if(height>maxH){height=maxH;width=height*normRatio;}
    if(width<minCropSize){width=minCropSize;height=width/normRatio;}
    if(height<minCropSize){height=minCropSize;width=height*normRatio;}
    if(width<=maxW+1e-6&&height<=maxH+1e-6){
      left=movesW?anchorX-width:movesE?anchorX:anchorX-width/2;
      right=left+width;
      top=movesN?anchorY-height:movesS?anchorY:anchorY-height/2;
      bottom=top+height;
    }else{
      return s;
    }
  }
  return clampCrop({x:left,y:top,width:right-left,height:bottom-top});
}

export function clampTrimRange(range:TrimRange,duration:number,minSpan=minTrimDuration):TrimRange{
  if(!Number.isFinite(duration)||duration<=0)return {start:0,end:0};
  const effective=Math.min(minSpan,duration);
  const start=clamp(Number.isFinite(range.start)?range.start:0,0,Math.max(0,duration-effective));
  const end=clamp(Number.isFinite(range.end)?range.end:duration,start+effective,duration);
  return {start:round(start),end:round(end)};
}

export function updateTrimHandle(initial:TrimRange,handle:TrimHandle,deltaSeconds:number,duration:number,initialPlayhead:number):{range:TrimRange;playhead:number}{
  if(!Number.isFinite(duration)||duration<=0)return {range:{start:0,end:0},playhead:0};
  const safe=clampTrimRange(initial,duration);
  const effective=Math.min(minTrimDuration,duration);
  if(handle==='start'){
    const start=round(clamp(safe.start+deltaSeconds,0,safe.end-effective));
    return {range:{start,end:safe.end},playhead:start};
  }
  if(handle==='end'){
    const end=round(clamp(safe.end+deltaSeconds,safe.start+effective,duration));
    return {range:{start:safe.start,end},playhead:end};
  }
  const playhead=round(clamp(initialPlayhead+deltaSeconds,safe.start,safe.end));
  return {range:safe,playhead};
}
