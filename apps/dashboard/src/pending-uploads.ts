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
function checkBlock(content:unknown,length:number):asserts content is string{
  if(typeof content!=='string'||content.length!==4*Math.ceil(length/3)||
    /[^a-zA-Z0-9+/]/.test(content.slice(0,Math.ceil(length*4/3)))||
    content.slice(Math.ceil(length*4/3))!=='='.repeat((3-length%3)%3))
    throw new Error('Incomplete file data. Select the original file again.');
}
const index='pending-uploads-v1';
const journal='pending-transition-v1';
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
// The index is authoritative. A journal survives interrupted publication
// and interrupted cleanup without requiring enumeration of encrypted filenames.
async function reconcile(store:Store){
  const pending=await store.get(journal);
  const queue:Queued[]|null=await store.get(index);
  if(queue!=null&&!Array.isArray(queue))throw Error('Unreadable upload index.');
  if(!pending)return queue??[];
  // A locked vault or expired session may look empty. Never delete on a miss.
  if(!queue||typeof pending.key!=='string'||!/^queued-[a-zA-Z0-9-]+$/.test(pending.key)||
    !Number.isSafeInteger(pending.size)||pending.size<0)throw Error('Unable to verify pending upload.');
  if(!queue.some(row=>row.key===pending.key)){
    for(let offset=0;offset<pending.size;offset+=step)await store.remove(pending.key+'-'+offset);
  }
  await store.remove(journal);
  return queue;
}
async function beginTransition(store:Store,{key,size}:Queued){
  await write(store,journal,{key,size});
}
export function enqueue(owner:string,store:Store,folder:string|null,sources:readonly Source[]){
  return serialize(owner,async()=>{
    try{
      const queue=await reconcile(store);
      if(!queue.length)await write(store,index,queue);
      for(const source of sources){
        if(!Number.isSafeInteger(source.size)||source.size<0)throw Error('Invalid upload size.');
        const item={key:'queued-'+store.id(),name:source.name,size:source.size,folder};
        await beginTransition(store,item);
        try{
          for(let offset=0;offset<item.size;offset+=step){
            const content=await source.read(offset,Math.min(step,item.size-offset));
            checkBlock(content,Math.min(step,item.size-offset));
            await write(store,item.key+'-'+offset,content);
          }
        }catch(error){
          await reconcile(store).catch(()=>{});
          throw error;
        }
        // Once publication starts, failure to read the index is ambiguous.
        // Never delete the only local bytes behind a potentially durable row.
        queue.push(item);
        await write(store,index,queue);
        await store.remove(journal);
      }
      return queue.length;
    }finally{for(const source of sources)source.dispose?.();}
  });
}
export function flush(owner:string,store:Store,request:Request){
  return serialize(owner,async()=>{
    const queue=await reconcile(store);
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
            checkBlock(content,Math.min(step,item.size-position));
            await request(path,{position,content,queuedOwner},'PUT');
          }
          item.committing=true;
          await write(store,index,queue);
          await request(path,{queuedOwner},'POST');
        }
      }catch{failed++;continue;}
      try{
        await beginTransition(store,item);
        const rest=queue.filter(row=>row!==item);
        await write(store,index,rest);
        queue.splice(queue.indexOf(item),1);
        completed++;
        await reconcile(store);
      }catch{
        // A subsequent index write must not overwrite an ambiguous transition.
        failed=queue.length;
        break;
      }
    }
    return {completed,failed};
  });
}

// Hold the same lock as enqueue/flush until the new session is durably saved.
// This is a copy, never a move. A crash before publication leaves the source
// authoritative. Preserve in-flight reservation and uncertain commit state.
export function rekeyPendingUploads(owner:string,source:Store,target:Store,publish:()=>Promise<void>){
  return serialize(owner,async()=>{
    const rows=await reconcile(source);
    if(!rows.length)return publish();
    const previous=await reconcile(target);
    if(previous.length&&JSON.stringify(previous)!==JSON.stringify(rows))throw Error('Different pending uploads exist.');
    for(const row of rows){
      if(!/^queued-[a-zA-Z0-9-]+$/.test(row.key)||!Number.isSafeInteger(row.size)||row.size<0)throw Error('Unreadable pending upload.');
      for(let offset=0;offset<row.size;offset+=step){
        const part=row.key+'-'+offset;
        const bytes=await source.get(part);
        checkBlock(bytes,Math.min(row.size-offset,step));
        await write(target,part,bytes);
      }
    }
    await write(target,index,rows);
    await publish();
    // Only the new session can replay after publication. An interrupted cleanup
    // must not roll the active session back or cause another commit attempt.
    await source.remove(index).catch(()=>{});
    for(const row of rows)for(let offset=0;offset<row.size;offset+=step)
      await source.remove(row.key+'-'+offset).catch(()=>{});
  });
}
