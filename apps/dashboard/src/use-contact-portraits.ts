// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useEffect,useMemo,useSyncExternalStore} from 'react';
import {contactPortraits,type ReadPortrait,type PortraitEntry} from './contact-portraits';

export type Portraits=ReturnType<typeof contactPortraits>;
export function useContactPortraits(owner:string,items:PortraitEntry[]|undefined,offline:boolean,cached:ReadPortrait,request:ReadPortrait){
  const pool=useMemo(contactPortraits,[owner]);
  useEffect(()=>{
    if(items)return pool.show(items,offline,cached,request);
  },[pool,items,offline]);
  return pool;
}

// Completing one portrait should repaint one person, not their whole address book.
export function usePortrait(pool:Portraits,item?:PortraitEntry){
  const id=item?.id;
  const watch=useCallback((listener:()=>void)=>id?pool.watch(id,listener):()=>{},[pool,id]);
  return useSyncExternalStore(watch,()=>pool.read(item),()=>undefined);
}
