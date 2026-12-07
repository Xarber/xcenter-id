export const isVideo=(name:string)=>/\.(mp4|m4v|mov|webm)$/i.test(name);
export const isGif=(name:string)=>/\.gif$/i.test(name);
export function durationLabel(seconds:number){
  const value=Math.max(0,Math.floor(seconds));
  return (value>=3600?Math.floor(value/3600)+':':'')+String(Math.floor(value/60)%60).padStart(value>=3600?2:1,'0')+':'+String(value%60).padStart(2,'0');
}
export type Crop={x:number;y:number;width:number;height:number};
export const entireCrop:Crop={x:0,y:0,width:1,height:1};
export type MediaEdit={kind:'crop';crop:Crop}|{kind:'trim';start:number;end:number;crop:Crop}|{kind:'frame';time:number};
