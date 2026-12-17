// SPDX-License-Identifier: AGPL-3.0-only
import type {Source} from './file-transfers';
export type Store={
  get:(key:string)=>Promise<any>;
  put:(key:string,data:unknown)=>Promise<void>;
  remove:(key:string)=>Promise<void>;
  id:()=>string;
};
type Queued={key:string;name:string;folder:string|null;size:number;upload?:string;committing?:boolean};
type Request=(path:string,data?:object,method?:string)=>Promise<any>;
const step=512*1024;
const index='pending-uploads-v1';
let tail=Promise.resolve();
function serialize<T>(owner:string,action:()=>Promise<T>){
  const run=()=>typeof navigator!=='undefined'&&navigator.locks?
    navigator.locks.request(index+owner,action):action();
  const result=tail.then(run);
  tail=result.then(()=>{},()=>{});
  return result;
}
async function write(store:Store,key:string,data:unknown){
  try{
    await store.put(key,data);
    if(JSON.stringify(await store.get(key))===JSON.stringify(data))return;
  }catch{
    // A write can be durable even if its acknowledgement was interrupted.
    // Retry only the read so a newer queue can never be overwritten here.
    if(JSON.stringify(await store.get(key))===JSON.stringify(data))return;
  }
  throw new Error('Could not save this upload on the device.');
}
async function cleanup(store:Store,item:Queued){
  for(let offset=0;offset<item.size;offset+=step)await store.remove(item.key+'-'+offset);
}
export function enqueue(owner:string,store:Store,folder:string|null,sources:readonly Source[]){
  return serialize(owner,async()=>{
    try{
      const queue:Queued[]=await store.get(index)??[];
      for(const source of sources){
        const item={key:'queued-'+store.id(),name:source.name,size:source.size,folder};
        try{
          for(let offset=0;offset<item.size;offset+=step){
            const content=await source.read(offset,Math.min(step,item.size-offset));
            await write(store,item.key+'-'+offset,content);
          }
        }catch(error){
          await cleanup(store,item).catch(()=>{});
          throw error;
        }
        // Once publication starts, failure to read the index is ambiguous.
        // Never delete the only local bytes behind a potentially durable row.
        queue.push(item);
        await write(store,index,queue);
      }
      return queue.length;
    }finally{for(const source of sources)source.dispose?.();}
  });
}
export function flush(owner:string,store:Store,request:Request){
  return serialize(owner,async()=>{
    const queue:Queued[]=await store.get(index)??[];
    let completed=0,failed=0;
    for(const item of [...queue]){
      try{
        const base='files/uploads';
        const queuedOwner=owner;
        let status;
        if(item.upload){
          try{status=await request(base+'/'+item.upload,undefined,'GET');}
          catch(error){
            // A missing reservation after a lost commit reply is ambiguous.
            // Never create a second copy in that case.
            if(item.committing||(error as {status?:number})?.status!==404)throw error;
            delete item.upload;
          }
        }
        if(!item.upload){
          const result=await request(base,{name:item.name,size:item.size,folder:item.folder,queuedOwner},'POST');
          if(!result.id||result.chunkSize!==step)throw new Error('Incompatible upload.');
          item.upload=result.id;
          await write(store,index,queue);
          status=await request(base+'/'+item.upload,undefined,'GET');
        }
        const path=base+'/'+item.upload;
        if(!status||status.id!==undefined&&status.id!==item.upload)throw new Error('Unexpected upload receipt.');
        if(!status.committed){
          if(status.size!==item.size||status.chunkSize!==step||!Number.isSafeInteger(status.received)||
            status.received<0||status.received>item.size||status.received<item.size&&status.received%step!==0)throw new Error('Invalid upload position.');
          for(let position=status.received;position<item.size;position+=step){
            const content=await store.get(item.key+'-'+position);
            if(!content)throw new Error('Missing local upload.');
            await request(path,{position,content,queuedOwner},'PUT');
          }
          item.committing=true;
          await write(store,index,queue);
          await request(path,{queuedOwner},'POST');
        }
        const rest=queue.filter(row=>row!==item);
        await write(store,index,rest);
        queue.splice(queue.indexOf(item),1);
        completed++;
        await cleanup(store,item).catch(()=>{});
      }catch{failed++;}
    }
    return {completed,failed};
  });
}
