// SPDX-License-Identifier: AGPL-3.0-only
// Persist only explicit saves. There is deliberately no delivery endpoint here.
import {directoryOutbox,operationId} from './directory-outbox.ts';
import type {Store} from './pending-uploads';

export type DraftContent={
  to:string;subject:string;text:string;formatted:boolean;from?:string;
  attachment?:{name:string;content:string};id?:string;
};
type Mutation=DraftContent&{owner:string;operation:string;issued:number;action:'create'|'update'};
export type PendingDraft={mutation:Mutation;sent?:boolean;conflict?:boolean};

// The editable copy is already in "Drafts on this device". Keep the mailbox
// page intact for pagination, discard and conflict recovery.
export function visibleMailboxRows<T extends {folder:string;id:string}>(page:T[],pending:readonly PendingDraft[]){
  if(!pending.length)return page;
  const edited=new Set<string>();
  for(const {mutation,conflict} of pending)
    if(!conflict&&mutation.action==='update'&&mutation.id)edited.add(mutation.id);
  return edited.size?page.filter(row=>row.folder!=='Drafts'||!edited.has(row.id)):page;
}

const allowed=new Set(['owner','operation','issued','action','id','to','subject','text','formatted','from','attachment']);
const maxFile=256*1024;
function valid(_owner:string,{mutation:m}:PendingDraft){
  const a=m.attachment;
  return Object.keys(m).every(key=>allowed.has(key))&&
    Number.isSafeInteger(m.issued)&&m.issued>0&&
    (m.id===undefined?m.action==='create':m.action==='update'&&typeof m.id==='string'&&operationId.test(m.id))&&
    (m.from===undefined||typeof m.from==='string'&&m.from.length<=254)&&
    typeof m.subject==='string'&&m.subject.length<=120&&typeof m.text==='string'&&m.text.length<=30000&&
    typeof m.to==='string'&&m.to.length<=254&&typeof m.formatted==='boolean'&&
    (a===undefined||!!a&&typeof a.name==='string'&&a.name.length<=120&&typeof a.content==='string'&&
      a.content.length<=4*Math.ceil(maxFile/3)&&/^[A-Za-z0-9+/]+={0,2}$/.test(a.content)&&
      Object.keys(a).every(key=>key==='name'||key==='content'))&&
    new TextEncoder().encode(JSON.stringify(m)).length<=512*1024;
}
const drafts=directoryOutbox<PendingDraft>('mail-drafts',valid,8*1024*1024);
export const listDrafts=drafts.list,watchDrafts=drafts.watch,rekeyDrafts=drafts.rekey;

export function saveLocalDraft(owner:string,store:Store,fields:DraftContent,previous?:string){
  return drafts.update(owner,store,rows=>{
    const prior=previous&&rows.find(row=>row.mutation.operation===previous);
    // Another tab or the sync worker has taken this version. Never overwrite
    // a newer copy, or change the request identity after a lost reply.
    if(previous&&(!prior||prior.sent&&!prior.conflict))throw Error('Draft changed.');
    const {id,from,to,subject,text,formatted,attachment}=fields;
    const target=prior&&prior.conflict?undefined:id;
    if(target&&rows.some(r=>r!==prior&&r.mutation.id===target))throw Error('Draft changed.');
    const mutation:Mutation={owner,operation:store.id(),issued:Date.now(),action:target?'update':'create',
      id:target,from,to,subject,text,formatted,attachment};
    return [{mutation},...rows.filter(row=>row!==prior)];
  });
}
export function discardLocalDraft(owner:string,store:Store,id:string){
  return drafts.update(owner,store,rows=>rows.filter(r=>r.mutation.operation!==id||r.sent&&!r.conflict));
}
export function flushDrafts(owner:string,store:Store,post:(path:'inbox/draft-sync',data:Mutation)=>Promise<{
  owner:string;operation:string;id:string;
}>){
  return drafts.flush(owner,store,(_kind,mutation)=>{
    if(!mutation)throw Error('A draft is required.');
    return post('inbox/draft-sync',mutation);
  });
}

// Refresh through the account-bound read path to populate both the normal
// mailbox index and the same encrypted reader used on the next offline visit.
export async function syncMailboxDrafts(owner:string,store:Store,request:(path:string,data?:object)=>Promise<any>){
  const confirmed=new Set<string>();
  await flushDrafts(owner,store,async(path,mutation)=>{
    const result=await request(path,mutation);
    if(result?.owner===owner&&result.operation===mutation.operation&&typeof result.id==='string'&&operationId.test(result.id))
      confirmed.add(result.id);
    return result;
  });
  if(!confirmed.size)return;
  // A retried receipt can refer to a now sent or deleted draft. Never turn
  // the old request into a local mailbox entry without a current server read.
  const page=await request('inbox?folder=Drafts&offset=0');
  if(!Array.isArray(page?.messages))return;
  for(const item of page.messages.slice(0,50)){
    if(item?.folder==='Drafts'&&confirmed.delete(item.id))await request('inbox/'+item.id+'/view');
  }
}
