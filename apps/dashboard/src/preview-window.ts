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
