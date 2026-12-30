// SPDX-License-Identifier: AGPL-3.0-only
export async function loadPublicIcon(path:string){
  const cache=await caches.open('xid-public-artwork-v1');
  let response=await cache.match(path);
  if(!response){
    response=await fetch(path,{credentials:'omit',redirect:'error'});
    if(!response.ok||response.headers.get('content-type')!=='image/png')return;
    const blob=await response.blob();
    if(blob.size>524288)return;
    response=new Response(blob);
    try{
      await cache.put(path,response.clone());
      const keys=await cache.keys();
      await Promise.all(keys.slice(0,Math.max(0,keys.length-256)).map(key=>cache.delete(key)));
    }catch{/* Still use the fetched icon when the browser is out of space. */}
  }
  const blob=await response.blob();
  return await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
