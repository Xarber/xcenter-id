// SPDX-License-Identifier: AGPL-3.0-only
// Finder repeatedly probes the same parent while enumerating its children.
// Coalesce reads without binding them to the lifetime of the first DAV request.
export function createListingCache(list,{ttl=1200,timeout=20000,now=Date.now}={}){
  const cached=new Map(),pending=new Map();
  let generation=0;
  function invalidate(){generation++;cached.clear();}
  async function get(id,signal,prompt=false){
    if(signal?.aborted)throw signal.reason;
    const key=id??'root';
    const hit=cached.get(key);
    if(hit&&hit.until>now())return hit.value;
    const current=generation;
    const pendingKey=JSON.stringify([current,key]);
    let task=pending.get(pendingKey);
    const joined=!!task;
    if(!task){
      task=Promise.resolve().then(()=>list(id,AbortSignal.timeout(timeout),prompt)).then(value=>{
        if(generation===current&&!value.locked){
          if(cached.size>=128)cached.delete(cached.keys().next().value);
          cached.set(key,{until:now()+ttl,value});
        }
        return value;
      }).finally(()=>pending.delete(pendingKey));
      pending.set(pendingKey,task);
    }
    let result;
    try{result=await task;}
    catch(error){
      // A noninteractive stat can precede Finder's open-folder request.
      // Only an interactive caller may start the secure approval flow.
      if(joined&&prompt&&error.status===423&&!signal?.aborted)return getInteractive(id,signal);
      throw error;
    }
    if(signal?.aborted)throw signal.reason;
    if(joined&&prompt&&result.locked)return getInteractive(id,signal);
    return result;
  }
  async function getInteractive(id,signal){
    const key=id??'root',current=generation,taskKey=JSON.stringify([current,key,'approval']);
    let task=pending.get(taskKey);
    if(!task){
      task=Promise.resolve().then(()=>list(id,AbortSignal.timeout(timeout),true)).then(value=>{
        if(generation===current&&!value.locked)cached.set(key,{until:now()+ttl,value});
        return value;
      }).finally(()=>pending.delete(taskKey));
      pending.set(taskKey,task);
    }
    const result=await task;
    if(signal?.aborted)throw signal.reason;
    return result;
  }
  return {get,invalidate};
}
