// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef,useState} from 'react';
import {accountMessage as t} from './account-locale';
import {directoryChange,journalFor,queueDirectoryChange,withDirectoryEdits,
  type DirectoryKind,type DirectoryEntry,type PendingDirectory} from './pending-directory';
import type {DirectorySession} from './use-reminders';

export function useDirectoryChanges(kind:DirectoryKind,enabled:boolean,session:DirectorySession,
  reload:number,retry:()=>void){
  const {owner,offline,outbox,request}=session;
  const [server,setItems]=useState<DirectoryEntry[]>();
  const [queued,setQueued]=useState<PendingDirectory[]>([]);
  const [storageFailed,fail]=useState(false);
  const [ready,setReady]=useState(!outbox);
  const [refresh,check]=useState(0);
  const saving=useRef(false);
  const attempt=useRef<{message:string;operation:string}|undefined>(undefined);
  const journal=journalFor(kind);
  useEffect(()=>{
    if(!enabled)return;
    if(!outbox){setQueued([]);fail(false);setReady(true);return;}
    let current=true;
    const unwatch=journal.watch(owner,()=>{if(current)retry();});
    const store=outbox();
    void journal.list(owner,store).then(rows=>{
      if(!current)return;
      fail(false);
      setQueued(rows);
      if(!offline&&rows.some(r=>!r.conflict)){
        void journal.flush(owner,store,(path,data)=>{
          if(!current)throw Error('Account changed.');
          return request(path,data);
        }).catch(()=>{if(current)fail(true);});
      }
    }).catch(()=>{if(current)fail(true);}).finally(()=>{if(current)setReady(true);});
    return ()=>{current=false;unwatch();};
  },[enabled,kind,owner,offline,!!outbox,reload,refresh]);
  const items=useMemo(()=>server||queued.length?withDirectoryEdits(server??[],queued):undefined,[server,queued]);
  const writable=ready&&!storageFailed&&(!offline||!!outbox);
  const blocked=(item?:DirectoryEntry)=>!writable||!!item?.waiting||!!item?.repeat?.readOnly||
    !!item&&(item.local?!queued.some(r=>r.item.id===item.id&&r.revision===item.local&&!r.sent&&!r.conflict):
      queued.some(r=>r.item.id===item.id));
  async function save(item:DirectoryEntry,base?:DirectoryEntry,remove=false){
    if(saving.current||blocked(base))throw Error(t('dirStaleDraft','This entry changed. Reopen it before saving.'));
    saving.current=true;
    try{
      if(offline||base?.local){
        if(!outbox)throw Error(t('todoStorage','Cannot open saved changes on this device.'));
        try{setQueued(await queueDirectoryChange(kind,owner,outbox(),item,base,remove));}
        catch{throw Error(t('uiProblemSaveEdits','Could not save this edit on the device.'));}
        if(!offline)check(i=>i+1);
        return;
      }
      const fields=directoryChange(kind,owner,item,base,remove);
      const message=JSON.stringify(fields);
      if(!base&&outbox&&attempt.current?.message!==message)attempt.current={message,operation:outbox().id()};
      const result=await request(kind,{...fields,...(!base&&outbox?{operation:attempt.current?.operation}:{})});
      if(!Array.isArray(result?.items)||result.owner!==undefined&&result.owner!==owner)
        throw Error(t('dirFailed','Request failed.'));
      attempt.current=undefined;
      setItems(result.items);
    }finally{saving.current=false;}
  }
  async function discard(operation:string){
    if(!outbox||saving.current)return;
    try{setQueued(await journal.discard(owner,outbox(),operation));retry();}
    catch{fail(true);}
  }
  return {items,setItems,queued,save,discard,storageFailed,ready,writable,blocked,
    clear:()=>{setItems(undefined);setQueued([]);fail(true);},
    cancel:()=>{attempt.current=undefined;}};
}
