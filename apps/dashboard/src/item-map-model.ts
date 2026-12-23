// SPDX-License-Identifier: AGPL-3.0-only
// Web Mercator in world units. The x axis repeats at the date line.
export type Point={latitude:number;longitude:number};
export type Camera={x:number;y:number;zoom:number};
export const world=(zoom:number)=>256*2**zoom;
const wrap=(n:number)=>n-Math.floor(n);
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function project(p:Point){
  const radians=clamp(p.latitude,-85.05112878,85.05112878)*Math.PI/180;
  return {x:wrap((p.longitude+180)/360),y:clamp((1-Math.asinh(Math.tan(radians))/Math.PI)/2,0,1)};
}
export function cameraFor(points:Point[],width:number,height:number):Camera{
  if(!points.length)return {x:.5,y:.5,zoom:1};
  const items=points.map(project).sort((a,b)=>a.x-b.x);
  // Drop the largest gap, so 179E and 179W occupy a two-degree arc.
  let start=items[0].x,gap=1+start-items[items.length-1].x;
  let top=1,bottom=0;
  items.forEach(({x,y},i)=>{
    if(i>0&&x-items[i-1].x>gap){start=x;gap=x-items[i-1].x;}
    top=Math.min(y,top);bottom=Math.max(y,bottom);
  });
  const span=1-gap;
  const scale=Math.min(Math.max(1,width-112)/Math.max(span,1e-8),Math.max(1,height-130)/Math.max(bottom-top,1e-8));
  return {x:wrap(start+span/2),y:(top+bottom)/2,zoom:clamp(Math.floor(Math.log2(scale/256)),0,15)};
}
export function translate(c:Camera,dx:number,dy:number):Camera{
  return {zoom:c.zoom,x:wrap(c.x-dx/world(c.zoom)),y:clamp(c.y-dy/world(c.zoom),0,1)};
}
export function zoomCamera(c:Camera,step:number,dx=0,dy=0):Camera{
  const zoom=clamp(c.zoom+step,0,19);
  const factor=1/world(c.zoom)-1/world(zoom);
  return {zoom,x:wrap(c.x+dx*factor),y:clamp(c.y+dy*factor,0,1)};
}
export function onScreen(p:Point,c:Camera,width:number,height:number){
  const {x,y}=project(p),size=world(c.zoom);
  return {left:Math.round(width/2+(wrap(x-c.x+.5)-.5)*size),top:Math.round(height/2+(y-c.y)*size)};
}
export function visibleTiles(c:Camera,width:number,height:number){
  const size=world(c.zoom),n=2**c.zoom;
  const left=Math.round(c.x*size-width/2),top=Math.round(c.y*size-height/2);
  const tiles=[];
  for(let y=Math.max(0,Math.floor(top/256));y<Math.min(n,Math.ceil((top+height)/256));y++){
    for(let x=Math.floor(left/256);x<Math.ceil((left+width)/256);x++){
      const column=((x%n)+n)%n;
      tiles.push({left:x*256-left,top:y*256-top,key:[c.zoom,x,y].join('/'),path:[c.zoom,column,y].join('/')+'.png'});
    }
  }
  return tiles;
}

// Spread coincident pins in display points only. Never change reported coordinates.
// Cap the radius so even a large group stays close to the location it represents.
export function spreadPins<T>(pins:T[],key:(pin:T)=>string){
  const groups=new Map<string,T[]>();
  for(const pin of pins){
    const id=key(pin);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(pin);
  }
  return Array.from(groups.values()).flatMap(group=>group.map((p,i)=>{
    const angle=Math.PI*2*i/group.length;
    const radius=group.length===1?0:Math.min(96,Math.ceil(25/Math.sin(Math.PI/group.length)));
    return {...p,offsetX:Math.round(radius*Math.cos(angle)),offsetY:Math.round(radius*Math.sin(angle))};
  }));
}
