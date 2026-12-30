// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef,useState} from 'react';
import {accountMessage as t} from './account-locale';
import {calendarDate,localDay} from './calendar-month';
import type {Store} from './pending-uploads';
import {discardReminder,flushReminders,previewReminders,queueReminder,readReminders,reminderChange,watchReminders,
  type PendingReminder,type Reminder} from './pending-reminders';

export type DirectorySession={owner:string;outbox?:()=>Store;offline:boolean;cached:(path:string)=>Promise<any>;
  request:(path:string,data?:object,method?:string)=>Promise<any>};
const valid=(data:any):data is {items:Reminder[]}=>Array.isArray(data?.items);
export function useReminders(enabled:boolean,{owner,offline,outbox,request,cached}:DirectorySession){
  const [remote,setRemote]=useState<Reminder[]>();
  const [pending,setPending]=useState<PendingReminder[]>([]);
  const [refresh,reload]=useState(0),[saving,setSaving]=useState(false);
  const [error,setError]=useState(''),[loading,busy]=useState(false);
  const generation=useRef(0),writing=useRef(false);
  const retry=useRef<{request:string;operation:string}|undefined>(undefined);
  const again=()=>reload(value=>value+1);
  useEffect(()=>{
    if(!enabled)return;
    const rev=++generation.current;
    let settled=false;
    const current=()=>rev===generation.current;
    const unwatch=watchReminders(owner,again);
    busy(true);
    setError('');
    if(!offline)void cached('reminders').then(data=>{
      if(current()&&!settled&&valid(data))setRemote(data.items);
    }).catch(()=>{});
    // Let a short visit warm the offline copy even when another tab owns
    // the journal. Editing and replay require both reads to have finished.
    let denied=false;
    async function readList(){
      try{
        const data=await request('reminders');
        if(!valid(data))throw Error();
        if(current())setRemote(data.items);
        return true;
      }catch(reason){
        if(!current())return false;
        denied=[401,403].includes((reason as {status:number})?.status);
        if(denied){setRemote(undefined);setPending([]);}
        setError(offline?t('todoNoCache','Connect once to load reminders.'):t('todoUnavailable','Could not refresh reminders.'));
        return false;
      }finally{settled=true;}
    }
    async function readJournal(){
      try{
        const rows=outbox?await readReminders(owner,outbox()):[];
        if(current()&&!denied)setPending(rows);
        return rows;
      }catch{
        if(current()&&!denied)setError(t('todoStorage','Cannot open saved changes on this device.'));
        return [];
      }
    }
    void Promise.all([readList(),readJournal()]).then(([available,rows])=>{
      if(!current())return;
      busy(false);
      if(available&&!offline&&outbox&&rows.some(r=>!r.conflict)){
        void flushReminders(owner,outbox(),(path,payload)=>{
          if(!current())throw Error('Account changed.');
          return request(path,payload);
        }).catch(()=>{});
      }
    });
    return ()=>{++generation.current;unwatch();};
  },[enabled,owner,offline,refresh,!!outbox]);
  const items=useMemo(()=>previewReminders(remote??[],pending),[remote,pending]);
  const dates=useMemo(()=>new Set(items.flatMap(item=>{
    const date=calendarDate(item.due,item.timeZone);
    return date&&!item.completed&&!item.cancelled?[localDay(date)]:[];
  })),[items]);
  const canWrite=!!remote&&!loading&&!error&&(!offline||!!outbox);
  async function save(item:Reminder,base?:Reminder,remove=false){
    if(writing.current||!canWrite||base?.readOnly||base?.waiting)return false;
    writing.current=true;setSaving(true);
    const rev=generation.current;
    try{
      if(offline||base?.local){
        if(!outbox)throw Error();
        const rows=await queueReminder(owner,outbox(),item,base,remove);
        if(rev===generation.current)setPending(rows);
        if(!offline)again();
      }else{
        const fields={owner,action:remove?'delete':base?'update':'create',
          ...(base?{id:base.id,tag:base.tag}:{}),...reminderChange(item,base,remove)};
        // Do not duplicate a task when the user retries a create after the
        // server committed, but the reply could not be read.
        const serialized=JSON.stringify(fields);
        if(!base&&outbox&&retry.current?.request!==serialized)
          retry.current={request:serialized,operation:outbox().id()};
        const reply=await request('reminders',{...fields,...(!base&&retry.current?.request===serialized?
          {operation:retry.current.operation}:{})});
        if(!valid(reply))throw Error();
        retry.current=undefined;
        if(rev===generation.current)setRemote(reply.items);
        else again();
      }
      return true;
    }catch(reason){
      setError((reason as {status:number})?.status===412?t('todoChanged','This reminder changed on another device. Reload before editing.'):
        t('todoSaveFailed','Could not save this reminder.'));
      return false;
    }finally{setSaving(false);writing.current=false;}
  }
  async function discard(operation:string){
    if(!outbox||writing.current)return;
    try{setPending(await discardReminder(owner,outbox(),operation));again();}
    catch{setError(t('todoStorage','Cannot open saved changes on this device.'));}
  }
  return {items,dates,canWrite,pending,error,loading,saving,save,again,discard,cancel:()=>{retry.current=undefined;}};
}
export type ReminderState=ReturnType<typeof useReminders>;
