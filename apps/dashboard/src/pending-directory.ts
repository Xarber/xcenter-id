// SPDX-License-Identifier: AGPL-3.0-only
// Only the two account directory endpoints participate. Friend links,
// invitations, sign-in and Internet Account settings always require a server.
import type {CalendarEntry} from './calendar-month';
import {detailPatch,type DirectoryContact} from './directory-fields.ts';
import {directoryOutbox,operationId,type DirectoryOperation} from './directory-outbox.ts';
import type {Store} from './pending-uploads';

export type DirectoryKind='calendar'|'contacts';
export type DirectoryEntry=CalendarEntry&DirectoryContact&{frequency?:string;local?:string;waiting?:boolean};
type Mutation=Omit<DirectoryOperation,'operation'>&Record<string,unknown>;
export type PendingDirectory={
  item:DirectoryEntry;original?:DirectoryEntry;revision:string;mutation:Mutation&DirectoryOperation;sent?:boolean;conflict?:boolean;
};
function valid(kind:DirectoryKind,row:PendingDirectory){
  const {item,original,revision,mutation}=row;
  const suffix=kind==='calendar'?'.ics':'.vcf';
  if(!operationId.test(revision)||typeof item?.title!=='string'||typeof item.id!=='string'||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/.test(item.id)||!item.id.toLowerCase().endsWith(suffix))return false;
  if(mutation.action==='create')return !original&&mutation.id===undefined&&mutation.tag===undefined&&
    item.id===mutation.operation+suffix;
  return (mutation.action==='delete'||mutation.action==='update')&&original?.id===item.id&&
    mutation.id===item.id&&!!original.tag&&typeof original.tag==='string'&&mutation.tag===original.tag&&
    item.tag===original.tag&&!original.repeat?.readOnly;
}
const contacts=directoryOutbox<PendingDirectory>('contacts',(_,row)=>valid('contacts',row),8*1024*1024);
const calendar=directoryOutbox<PendingDirectory>('calendar',(_,row)=>valid('calendar',row),8*1024*1024);
export const journalFor=(kind:DirectoryKind)=>kind==='calendar'?calendar:contacts;

function projection(item:DirectoryEntry,revision:string,sent:boolean){
  const shown={...item,local:revision,waiting:sent};
  if(item.frequency!==undefined)shown.repeat=item.frequency?{
    rule:'FREQ='+item.frequency,added:[],excluded:[],overrides:[],incomplete:false,
  }:undefined;
  if(item.photo!==undefined)shown.hasPhoto=!!item.photo;
  return shown;
}
export function withDirectoryEdits(items:DirectoryEntry[],pending:PendingDirectory[]){
  if(!pending.length)return items;
  const map=new Map(items.map(item=>[item.id,item]));
  for(const {item,revision,mutation,sent,conflict} of pending){
    if(conflict)continue;
    if(mutation.action==='delete')map.delete(item.id);
    else map.set(item.id,projection(item,revision,!!sent));
  }
  return [...map.values()];
}

// Always compare against the original server projection. A second offline
// edit must neither drop existing field deltas nor duplicate new vCard rows.
export function directoryChange(kind:DirectoryKind,owner:string,item:DirectoryEntry,
  original?:DirectoryEntry,remove=false):Mutation{
  if(remove&&!original||original?.repeat?.readOnly||original&&(!original.tag||item.id!==original.id))
    throw Error('Stale directory entry.');
  const result:Mutation={owner,action:remove?'delete':original?'update':'create',
    ...(original?{id:original.id,tag:original.tag}:{})};
  if(remove)return result;
  Object.assign(result,detailPatch(item,original));
  for(const field of ['title','location','email','phone','company','notes'] as const){
    if(item[field]!==original?.[field]&&item[field]!==undefined)result[field]=item[field];
  }
  if(kind==='calendar'){
    if(item.start!==original?.start||item.end!==original?.end){result.start=item.start;result.end=item.end;}
    const frequency=original?.frequency??original?.repeat?.rule.replace(/^FREQ=/,'')??'';
    if(item.frequency!==undefined&&item.frequency!==frequency)result.frequency=item.frequency;
  }
  return result;
}

export function queueDirectoryChange(kind:DirectoryKind,owner:string,store:Store,item:DirectoryEntry,
  base?:DirectoryEntry,remove=false){
  return journalFor(kind).update(owner,store,rows=>{
    const previous=rows.find(row=>row.item.id===item.id);
    if(previous?.sent||previous?.conflict||previous?.revision!==base?.local||
      base?.repeat?.readOnly||remove&&!base||!!item.id!==!!base||base&&(item.id!==base.id||item.tag!==base.tag))
      throw Error('Stale directory entry.');
    const next=rows.filter(row=>row!==previous);
    // Deleting an unsent local addition cancels it. Nothing leaves the device.
    if(remove&&previous?.mutation.action==='create')return next;
    const original=previous?previous.original:base;
    const change=directoryChange(kind,owner,item,original,remove);
    const operation=previous?.mutation.action==='create'?previous.mutation.operation:store.id();
    const mutation={...change,operation};
    if(new TextEncoder().encode(JSON.stringify(mutation)).length>(kind==='calendar'?48:192)*1024)
      throw Error('Change exceeds the sync limit.');
    const {local:_,waiting:__,...snapshot}=item;
    next.push({mutation,original,revision:store.id(),item:{...snapshot,
      id:original?.id??operation+(kind==='calendar'?'.ics':'.vcf')}});
    return next;
  });
}

export function rekeyDirectory(owner:string,source:Store,target:Store,publish:()=>Promise<void>){
  return calendar.rekey(owner,source,target,()=>contacts.rekey(owner,source,target,publish));
}
