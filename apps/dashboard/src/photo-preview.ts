// Keep thumbnail work bounded across an entire gallery; the next waiting job
// inherits a slot directly, so unrelated mounts cannot overtake it.
let active=0;
const waiting:(()=>void)[]=[];
function release(){const next=waiting.shift();if(next)next();else active--;}
export async function loadPhotoPreview<T>(signal:AbortSignal,load:()=>Promise<T>,priority=false):Promise<T>{
  if(active>=2)await new Promise<void>(resolve=>priority?waiting.unshift(resolve):waiting.push(resolve));else active++;
  try{
    if(signal.aborted)throw new Error('Preview canceled.');
    return await load();
  }finally{release();}
}
