// Keep thumbnail work bounded across an entire gallery; the next waiting job
// inherits a slot directly, so unrelated mounts cannot overtake it.
let active=0;
const thumbnails=new Set<()=>void>(),fullSize=new Set<()=>void>();
function release(){
  const next=fullSize.values().next().value??thumbnails.values().next().value;
  if(next)next();
  else active--;
}
export async function loadPhotoPreview<T>(signal:AbortSignal,load:()=>Promise<T>,priority=false):Promise<T>{
  if(signal.aborted)throw new Error('Preview canceled.');
  if(active>=2)await new Promise<void>((resolve,reject)=>{
    const queue=priority?fullSize:thumbnails;
    function cancel(){
      queue.delete(begin);
      reject(new Error('Preview canceled.'));
    }
    function begin(){
      queue.delete(begin);
      signal.removeEventListener('abort',cancel);
      resolve();
    }
    queue.add(begin);
    signal.addEventListener('abort',cancel,{once:true});
  });else active++;
  try{
    if(signal.aborted)throw new Error('Preview canceled.');
    return await load();
  }finally{release();}
}
