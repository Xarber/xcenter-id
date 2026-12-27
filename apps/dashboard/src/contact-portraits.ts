// SPDX-License-Identifier: AGPL-3.0-only
type Portrait={tag:string;photo:string};
export type PortraitEntry={id:string;tag?:string;hasPhoto?:boolean;photo?:string|null};
export type ReadPortrait=(path:string)=>Promise<Portrait|undefined>;
type Job={id:string;tag:string;offline:boolean;cached:ReadPortrait;request:ReadPortrait};

// Created inside one account's directory. Three workers total, even while
// jumping between pages, typing or replacing a cached directory with live data.
export function contactPortraits(){
  const images=new Map<string,Portrait>();
  const subscriptions=new Map<string,Set<()=>void>>();
  const active=new Map<string,Job>();
  let visible=new Map<string,Job>(),queue:Job[]=[];

  const relevant=(job:Job)=>{
    const current=visible.get(job.id);
    return current?.tag===job.tag&&current.offline===job.offline;
  };
  async function load(job:Job){
    const {id,tag}=job;
    const path='contacts/photo/'+encodeURIComponent(id);
    const cached=await job.cached(path).catch(()=>undefined);
    if(!relevant(job))return;
    const entry=cached?.tag===tag?cached:job.offline?undefined:await job.request(path);
    if(!relevant(job)||!entry?.photo||entry.tag!==tag)return;
    images.delete(id);
    images.set(id,entry);
    if(images.size>100)images.delete(images.keys().next().value!);
    subscriptions.get(id)?.forEach(listener=>listener());
  }
  function pump(){
    while(active.size<3&&queue.length){
      const job=queue.shift()!;
      active.set(job.id,job);
      void load(job).catch(()=>{}).finally(()=>{
        active.delete(job.id);
        const newer=visible.get(job.id);
        if(newer&&!relevant(job)&&images.get(job.id)?.tag!==newer.tag)queue.unshift(newer);
        pump();
      });
    }
  }
  function show(items:PortraitEntry[],offline:boolean,cached:ReadPortrait,request:ReadPortrait){
    visible=new Map();
    queue=[];
    for(const {id,tag,hasPhoto,photo} of items){
      if(!hasPhoto||!tag||photo!==undefined)continue;
      const job={id,tag,offline,cached,request};
      visible.set(id,job);
      const old=images.get(id);
      if(old?.tag===tag){
        // Keep this page resident as new thumbnails arrive.
        images.delete(id);
        images.set(id,old);
      }else if(!active.has(id))queue.push(job);
    }
    pump();
    return ()=>{visible.clear();queue=[];};
  }
  function read(item?:PortraitEntry){
    if(!item||item.photo!==undefined)return item?.photo??undefined;
    const image=images.get(item.id);
    return item.hasPhoto&&image?.tag===item.tag?image?.photo:undefined;
  }
  function watch(id:string,listener:()=>void){
    const listeners=subscriptions.get(id)??new Set();
    listeners.add(listener);
    subscriptions.set(id,listeners);
    return ()=>{
      listeners.delete(listener);
      if(!listeners.size)subscriptions.delete(id);
    };
  }
  return {read,show,watch};
}
