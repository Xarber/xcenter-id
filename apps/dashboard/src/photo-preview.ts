// SPDX-License-Identifier: AGPL-3.0-only
export type PhotoCache<T extends {preview:string}>=Map<string,T>&{tiles?:true};

// Keep the small grid/filmstrip budget independent of full-size paging.
// The component owns the map for exactly one authorized view.
export function rememberPhoto<T extends {preview:string}>(cache:PhotoCache<T>,key:string,value:T){
  const maxEntries=cache.tiles?96:6;
  const limit=(cache.tiles?3:16)*1024*1024;
  if(value.preview.length>limit)return;
  cache.delete(key);
  cache.set(key,value);
  let total=0;
  for(const entry of cache.values())total+=entry.preview.length;
  while(cache.size>maxEntries||total>limit){
    const oldest=cache.keys().next().value;
    if(oldest===undefined)break;
    total-=cache.get(oldest)?.preview.length??0;
    cache.delete(oldest);
  }
}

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
