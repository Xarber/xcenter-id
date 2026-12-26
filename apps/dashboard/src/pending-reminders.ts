// SPDX-License-Identifier: AGPL-3.0-only
// Only first-party reminder fields enter this queue. Never replay a URL,
// credential, display label as an account ID, or an unconditional edit.
import type {Store} from './pending-uploads';

export type Reminder={
  id:string;tag?:string;title:string;completed:boolean;due?:string;timeZone?:string;notes?:string;
  readOnly?:boolean;cancelled?:boolean;scheduleLocked?:boolean;notesTruncated?:boolean;titleTruncated?:boolean;
  local?:string;waiting?:boolean;
};
type Editable=Pick<Reminder,'title'|'notes'|'completed'|'due'>;
type Changes=Partial<Editable>;
type Operation={action:'create'|'update'|'delete';operation:string;owner:string;id?:string;tag?:string}&Changes;
export type PendingReminder={item:Reminder;mutation:Operation;sent?:boolean;conflict?:boolean};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const key='pending-reminders-v1';
const listeners=new Map<string,Set<()=>void>>();
const active=new Map<string,Promise<void>>();
export function watchReminders(owner:string,listen:()=>void){
  if(!listeners.has(owner))listeners.set(owner,new Set());
  listeners.get(owner)!.add(listen);
  return ()=>{
    listeners.get(owner)?.delete(listen);
    if(!listeners.get(owner)?.size)listeners.delete(owner);
  };
}
function notify(owner:string){listeners.get(owner)?.forEach(listener=>listener());}

let tail=Promise.resolve();
function serialize<T>(owner:string,action:()=>Promise<T>){
  const run=()=>typeof navigator!=='undefined'&&navigator.locks?
    navigator.locks.request(key+owner,action):action();
  const next=tail.then(run);
  tail=next.then(()=>{},()=>{});
  return next;
}
function valid(owner:string,row:PendingReminder){
  const {item,mutation:m}=row??{};
  return !!item&&typeof item.title==='string'&&typeof item.completed==='boolean'&&
    !!m&&m.owner===owner&&uuid.test(m.operation)&&
    (m.action==='create'?m.id===undefined&&item.id===m.operation+'.ics':
      ['update','delete'].includes(m.action)&&item.id===m.id&&typeof m.tag==='string'&&item.tag===m.tag)&&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}\.ics$/i.test(item.id);
}
async function read(owner:string,store:Store):Promise<PendingReminder[]>{
  const rows=await store.get(key);
  if(rows==null)return [];
  if(!Array.isArray(rows)||!rows.every(r=>valid(owner,r)))throw Error('Unreadable reminder drafts.');
  return rows;
}
async function save(owner:string,store:Store,rows:PendingReminder[]){
  const text=JSON.stringify(rows);
  if(text.length>1024*1024||rows.length>512||!rows.every(r=>valid(owner,r)))throw Error('Unable to queue reminder.');
  await store.put(key,rows);
  if(JSON.stringify(await store.get(key))!==text)throw Error('Could not save this edit on the device.');
}
export function readReminders(owner:string,store:Store){
  return serialize(owner,()=>read(owner,store));
}

export function previewReminders(remote:Reminder[],rows:PendingReminder[]){
  const items=new Map(remote.map(item=>[item.id,item]));
  for(const {item,mutation,sent,conflict} of rows){
    if(conflict)continue;
    if(mutation.action==='delete')items.delete(item.id);
    else items.set(item.id,{...item,local:mutation.operation,waiting:!!sent});
  }
  return [...items.values()];
}

export function reminderChange(item:Reminder,base?:Reminder,remove=false):Changes{
  const fields:Changes={};
  if(remove)return fields;
  if(item.title!==base?.title)fields.title=item.title.trim();
  if(item.completed!==base?.completed)fields.completed=item.completed;
  if((item.notes??'')!==(base?.notes??''))fields.notes=item.notes??'';
  if((item.due??'')!==(base?.due??''))fields.due=item.due??'';
  return fields;
}
export function queueReminder(owner:string,store:Store,item:Reminder,base?:Reminder,remove=false){
  return serialize(owner,async()=>{
    const rows=await read(owner,store);
    const previous=rows.find(row=>row.item.id===item.id);
    if(previous?.sent||previous?.conflict||previous?.mutation.operation!==base?.local||
        base?.readOnly||remove&&!base||!!item.id!==!!base||base&&item.id!==base.id)throw Error('Stale reminder.');
    const next=rows.filter(row=>row!==previous);
    if(!(remove&&previous?.mutation.action==='create')){
      const create=!base||previous?.mutation.action==='create';
      // Replacing an unsent draft creates a fresh identity. Once any send
      // starts, its identity and payload stay frozen until acknowledgement.
      const operation=store.id();
      const mutation:Operation={
        ...(remove?{}:previous?.mutation),owner,operation,action:remove?'delete':create?'create':'update',
        ...(!create?{id:base!.id,tag:base!.tag}:{}),...reminderChange(item,base,remove)
      };
      const {local:_,waiting:__,...snapshot}=item;
      next.push({mutation,item:{...snapshot,id:create?operation+'.ics':item.id}});
    }
    await save(owner,store,next);
    return next;
  });
}
export function discardReminder(owner:string,store:Store,operation:string){
  return serialize(owner,async()=>{
    const rows=await read(owner,store);
    const next=rows.filter(row=>!row.conflict||row.mutation.operation!==operation);
    await save(owner,store,next);
    return next;
  });
}
type Request=(path:string,data:Operation)=>Promise<{items:Reminder[]}>;
export function flushReminders(owner:string,store:Store,request:Request){
  if(active.has(owner))return active.get(owner)!;
  let changed=false;
  const job=(async()=>{
    const pending=await readReminders(owner,store);
    for(const entry of pending){
      if(entry.conflict)continue;
      const operation=entry.mutation.operation;
      const mutation=await serialize(owner,async()=>{
        const rows=await read(owner,store);
        const row=rows.find(r=>r.mutation.operation===operation);
        if(!row||row.conflict)return;
        if(!row.sent){
          row.sent=true;
          await save(owner,store,rows);
        }
        return row.mutation;
      });
      if(!mutation)continue;
      let conflict=false;
      try{
        const result=await request('reminders',mutation);
        if(!Array.isArray(result?.items))break;
      }catch(error){
        if(![412,422].includes((error as {status:number})?.status))break;
        conflict=true;
      }
      await serialize(owner,async()=>{
        const rows=await read(owner,store);
        const i=rows.findIndex(r=>r.mutation.operation===operation);
        if(i<0)return;
        if(conflict)rows[i].conflict=true;
        else rows.splice(i,1);
        await save(owner,store,rows);
      });
      changed=true;
    }
  })().finally(()=>{
    active.delete(owner);
    // Refresh once after the batch. Refreshing between POSTs invalidates the
    // request guard in the mounted Calendar and strands the next reminder.
    if(changed)notify(owner);
  });
  active.set(owner,job);
  return job;
}
export function rekeyReminders(owner:string,previous:Store,next:Store,publish:()=>Promise<void>){
  return serialize(owner,async()=>{
    const source=await read(owner,previous);
    if(!source.length)return publish();
    const existing=await read(owner,next);
    if(existing.length&&JSON.stringify(existing)!==JSON.stringify(source))throw Error('Different pending reminders exist.');
    await save(owner,next,source);
    await publish();
    await previous.remove(key).catch(()=>{});
  });
}
