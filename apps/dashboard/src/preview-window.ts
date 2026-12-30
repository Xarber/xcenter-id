// SPDX-License-Identifier: AGPL-3.0-only
// Keep offscreen thumbnails out of the loader while leaving every row accessible.
// A scroll only wakes rows in bands that entered or left the display window.
export function previewWindow(){
  const stride=192;
  const bands=new Map<number,Set<()=>void>>();
  let start=0,end=-1;
  function show(origin:number,height:number){
    if(!Number.isFinite(origin)||!Number.isFinite(height)||height<=0)return;
    const first=Math.max(0,Math.floor(-origin/stride)-1);
    const last=Math.ceil((height-origin)/stride);
    if(start===first&&end===last)return;
    const from=start,to=end;
    start=first;end=last;
    const changed=new Set<()=>void>();
    for(let i=from;i<=to;i++)if(i<first||i>last)bands.get(i)?.forEach(listener=>changed.add(listener));
    for(let i=first;i<=last;i++)if(i<from||i>to)bands.get(i)?.forEach(listener=>changed.add(listener));
    changed.forEach(listener=>listener());
  }
  function watch(top:number,height:number,notify:(near:boolean)=>void){
    const first=Math.max(0,Math.floor(top/stride));
    const last=Math.floor((top+height)/stride);
    let known:boolean|undefined;
    function update(){
      const near=first<=end&&last>=start;
      if(known!==near){known=near;notify(near);}
    }
    for(let i=first;i<=last;i++){
      if(!bands.has(i))bands.set(i,new Set());
      bands.get(i)!.add(update);
    }
    update();
    return ()=>{
      for(let i=first;i<=last;i++){
        const entries=bands.get(i);
        entries?.delete(update);
        if(!entries?.size)bands.delete(i);
      }
    };
  }
  return {show,watch};
}

// Reserve the whole tile before loading its image. Empty, percentage-width
// pressables in a wrapping Yoga row can otherwise report a height of zero.
export function photoTileEdge(width:number,compact:boolean){
  if(!Number.isFinite(width)||width<=0)return compact?72:110;
  const columns=compact?Math.max(1,Math.min(4,Math.floor((width+3)/47))):Math.max(1,Math.round((width+3)/113));
  return Math.max(1,Math.floor((width-3*(columns-1))/columns));
}
