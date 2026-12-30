// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {reserveRender} from './render-capacity.mjs';
import {sealedBatches} from './sealed-batches.mjs';

// One instance per file store. The slot binds an ordinary thumbnail to its
// exact encrypted revision, membership and renderer. It conveys no permission.
export function thumbnailWork({reserve=reserveRender,now=Date.now,maxFollowers=96,maxBytes=16*1024**2}={}){
  const pending=new Map();
  const cache=sealedBatches('account-thumbnail-v1',{now});
  let followers=0,bytes=0;
  function abandon(job){
    if(job.signal.destroyed)return;
    if(pending.get(job.slot)===job)pending.delete(job.slot);
    job.signal.destroyed=true;
    job.signal.emit('close');
  }
  async function produce(job,row,render){
    const release=await reserve(row,job.signal);
    if(!release)return {busy:true};
    try{
      // The first viewer can leave while another authorized viewer is waiting.
      if(job.signal.destroyed||![...job.viewers].some(check=>check()))return {};
      const data=await render(job.signal);
      if(job.signal.destroyed||!data?.preview||![...job.viewers].some(check=>check()))return {};
      if(data.preview.length<=160*1024)cache.save(row.owner,job.slot,data);
      return {data};
    }finally{release();}
  }
  async function read({row,revision,kind,response,allowed,render}){
    if(response.destroyed||response.writableEnded||!allowed())return {};
    const slot=createHash('sha256').update(JSON.stringify([row.owner,row.id,row.size,row.created,revision,kind])).digest('hex');
    const cached=cache.read(row.owner,slot);
    if(cached)return {data:cached};
    let job=pending.get(slot);
    const follow=!!job;
    const cost=row.envelope?.byteLength??0;
    if(follow){
      // The render queue bounds leaders. Also bound waiting responses, which
      // may retain encrypted inline source rows in their access checks.
      if(job.viewers.size>=32||followers>=maxFollowers||bytes+cost>maxBytes)return {busy:true};
      followers++;
      bytes+=cost;
    }else{
      job={slot,owner:row.owner,signal:new EventEmitter(),viewers:new Set()};
      pending.set(slot,job);
    }
    let detached=false;
    const check=()=>!detached&&allowed();
    job.viewers.add(check);
    function detach(){
      if(detached)return;
      detached=true;
      response.off?.('close',detach);
      if(!job.viewers.delete(check))return;
      if(!job.viewers.size)abandon(job);
    }
    response.once?.('close',detach);
    try{
      job.work??=produce(job,row,render);
      const result=await job.work;
      return job.signal.destroyed||!check()?{}:result;
    }finally{
      if(follow){followers--;bytes-=cost;}
      detach();
    }
  }
  function forget(owner){
    for(const job of pending.values())if(job.owner===owner)abandon(job);
    cache.forget(owner);
  }
  return {read,forget};
}
