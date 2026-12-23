// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
type Portrait={tag:string;photo:string};
type Entry={id:string;tag?:string;hasPhoto?:boolean};
type Read=(path:string)=>Promise<Portrait|undefined>;
// Lives inside the account-keyed directory, never in a process-wide image map.
// Keep the original vCard bytes out of both the contact list and offline cache.
export function useContactPortraits(items:Entry[]|undefined,offline:boolean,cached:Read,request:Read,selectedId?:string){
  const [images,put]=useState<Map<string,Portrait>>(()=>new Map());
  useEffect(()=>{
    let live=true;
    if(!items)return;
    const revisions=new Map(items.filter(item=>item.hasPhoto).map(item=>[item.id,item.tag]));
    put(old=>{
      const current=new Map([...old].filter(([id,image])=>revisions.get(id)===image.tag));
      return current.size===old.size?old:current;
    });
    const queue=items.filter(item=>(selectedId===undefined||item.id===selectedId)&&
      item.hasPhoto&&item.tag&&images.get(item.id)?.tag!==item.tag);
    async function read(){
      while(live&&queue.length){
        const {id,tag}=queue.shift()!;
        const path='contacts/photo/'+encodeURIComponent(id);
        const hit=await cached(path).catch(()=>undefined);
        if(!live)return;
        const entry=hit?.tag===tag?hit:offline?undefined:await request(path).catch(()=>undefined);
        if(live&&entry?.photo&&entry.tag===tag)put(old=>new Map(old).set(id,entry));
      }
    }
    for(let i=0;i<3;i++)void read();
    return ()=>{live=false;};
  },[items,offline,selectedId]);
  return (item:Entry)=>{
    const image=images.get(item.id);
    return item.hasPhoto&&image?.tag===item.tag?image?.photo:undefined;
  };
}
