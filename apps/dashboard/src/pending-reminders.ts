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
import {directoryOutbox,operationId as uuid} from './directory-outbox.ts';
function valid(owner:string,row:PendingReminder){
  const {item,mutation:m}=row??{};
  return !!item&&typeof item.title==='string'&&typeof item.completed==='boolean'&&
    !!m&&m.owner===owner&&uuid.test(m.operation)&&
    (m.action==='create'?m.id===undefined&&item.id===m.operation+'.ics':
      ['update','delete'].includes(m.action)&&item.id===m.id&&typeof m.tag==='string'&&item.tag===m.tag)&&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}\.ics$/i.test(item.id);
}
const journal=directoryOutbox<PendingReminder>('reminders',valid);
export const {watch:watchReminders,list:readReminders,discard:discardReminder,flush:flushReminders,rekey:rekeyReminders}=journal;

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
  return journal.update(owner,store,rows=>{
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
    return next;
  });
}
