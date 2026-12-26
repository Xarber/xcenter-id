// SPDX-License-Identifier: AGPL-3.0-only
// One owner and one fixed dashboard collection per journal. Persist the exact
// message *before* POST so a crash after a successful write is a safe retry.
import type {Store} from './pending-uploads';

type Kind='calendar'|'contacts'|'reminders'|'mail-drafts';
export type DirectoryOperation={
  owner:string;operation:string;action:'create'|'update'|'delete';id?:string;tag?:string;receiptOnly?:true;
};
type Envelope={mutation:DirectoryOperation;sent?:boolean;conflict?:boolean};
export const operationId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Reply={owner:string;items?:unknown[];operation?:string;id?:string};
export function directoryOutbox<T extends Envelope>(
  kind:Kind,validate:(owner:string,row:T)=>boolean,limit=1024*1024,
){
  const key='pending-'+kind+'-v1';
  const listeners=new Map<string,Set<()=>void>>();
  const active=new Map<string,Promise<void>>();
  const tails=new Map<string,Promise<void>>();
  function watch(owner:string,listen:()=>void){
    if(!listeners.has(owner))listeners.set(owner,new Set());
    listeners.get(owner)!.add(listen);
    return ()=>{
      listeners.get(owner)?.delete(listen);
      if(!listeners.get(owner)?.size)listeners.delete(owner);
    };
  }
  async function serialize<V>(owner:string,action:()=>Promise<V>){
    const run=()=>typeof navigator!=='undefined'&&navigator.locks?
      navigator.locks.request(key+owner,action):action();
    const next=(tails.get(owner)??Promise.resolve()).then(run);
    const settled=next.then(()=>{},()=>{});
    tails.set(owner,settled);
    try{return await next;}
    finally{if(tails.get(owner)===settled)tails.delete(owner);}
  }
  function valid(owner:string,rows:T[]){
    return Array.isArray(rows)&&rows.length<=512&&rows.every(row=>!!row?.mutation&&
      row.mutation.owner===owner&&typeof row.mutation.operation==='string'&&operationId.test(row.mutation.operation)&&
      (row.sent===undefined||typeof row.sent==='boolean')&&(row.conflict===undefined||row.conflict===true&&row.sent===true)&&
      (row.mutation.receiptOnly===undefined||row.sent===true&&row.mutation.receiptOnly===true)&&
      validate(owner,row))&&new Set(rows.map(row=>row.mutation.operation)).size===rows.length;
  }
  async function read(owner:string,store:Store):Promise<T[]>{
    const rows=await store.get(key);
    if(rows==null)return [];
    if(!valid(owner,rows))throw Error('Unreadable offline drafts.');
    return rows;
  }
  async function save(owner:string,store:Store,rows:T[]){
    const text=JSON.stringify(rows);
    // Reserve bytes for the sent, receipt and conflict flags on remaining edits.
    const overhead=rows.reduce((sum,row)=>sum+(row.conflict?0:row.sent?16:48),0);
    if(!valid(owner,rows)||new TextEncoder().encode(text).length+overhead>limit)throw Error('Unable to queue changes.');
    await store.put(key,rows);
    if(JSON.stringify(await store.get(key))!==text)throw Error('Could not save this edit on the device.');
  }
  const list=(owner:string,store:Store)=>serialize(owner,()=>read(owner,store));
  function update(owner:string,store:Store,change:(rows:T[])=>T[]){
    return serialize(owner,async()=>{
      const rows=change(await read(owner,store));
      await save(owner,store,rows);
      return rows;
    });
  }
  function discard(owner:string,store:Store,operation:string){
    return update(owner,store,rows=>rows.filter(row=>!row.conflict||row.mutation.operation!==operation));
  }
  function flush(owner:string,store:Store,request:(path:Kind,data?:T['mutation'])=>Promise<Reply>){
    if(active.has(owner))return active.get(owner)!;
    let changed=false;
    const job=(async()=>{
      const pending=(await list(owner,store)).filter(row=>!row.conflict);
      const failures=new Set<string>(),accepted=new Set<string>();
      let needsSnapshot=false;
      for(let index=0;index<pending.length;index++){
        const operation=pending[index].mutation.operation;
        const mutation=await serialize(owner,async()=>{
          const rows=await read(owner,store);
          const row=rows.find(r=>r.mutation.operation===operation);
          if(!row||row.conflict)return;
          if(!row.sent){
            // Request a full response only for the last write. Persist this
            // preference with the operation since it is part of the receipt.
            if(kind!=='mail-drafts'&&index<pending.length-1){
              const compact={...row.mutation,receiptOnly:true as const};
              if(new TextEncoder().encode(JSON.stringify(compact)).length<=(kind==='contacts'?192:48)*1024)
                row.mutation=compact;
            }
            row.sent=true;
            await save(owner,store,rows);
          }
          return row.mutation;
        });
        if(!mutation)continue;
        try{
          const answer=await request(kind,mutation);
          if(answer?.owner!==owner)break;
          if(kind==='mail-drafts'){
            // No directory projection or outgoing delivery for mail. A
            // confirmed draft carries both IDs and the same account.
            if(answer.operation!==operation||typeof answer.id!=='string'||!operationId.test(answer.id))break;
          }else if(Array.isArray(answer.items))needsSnapshot=false;
          else if(mutation.receiptOnly&&answer.operation===operation)needsSnapshot=true;
          else break;
          accepted.add(operation);
        }catch(error){
          if(![412,413,422].includes((error as {status:number})?.status))break;
          failures.add(operation);
        }
      }
      // A late conflict or interrupted batch might have prevented the last
      // full reply. Keep the edits until a fresh owner-bound projection arrives.
      if(needsSnapshot){
        try{
          const snapshot=await request(kind);
          if(snapshot?.owner!==owner||!Array.isArray(snapshot.items))accepted.clear();
        }catch{accepted.clear();}
      }
      if(accepted.size||failures.size)await serialize(owner,async()=>{
        const rows=await read(owner,store);
        const next=rows.filter(row=>{
          const id=row.mutation.operation;
          if(!row.sent||row.conflict)return true;
          if(failures.has(id)){row.conflict=true;changed=true;}
          if(!accepted.has(id))return true;
          changed=true;
          return false;
        });
        if(changed)await save(owner,store,next);
      });
    })().finally(()=>{
      active.delete(owner);
      // A single notification per batch keeps the mounted page's request
      // guard alive until the last reply has reached the journal.
      if(changed)listeners.get(owner)?.forEach(listener=>listener());
    });
    active.set(owner,job);
    return job;
  }
  function rekey(owner:string,previous:Store,next:Store,publish:()=>Promise<void>){
    return serialize(owner,async()=>{
      const source=await read(owner,previous);
      if(!source.length)return publish();
      const existing=await read(owner,next);
      if(existing.length&&JSON.stringify(existing)!==JSON.stringify(source))throw Error('Different pending changes exist.');
      await save(owner,next,source);
      await publish();
      await previous.remove(key).catch(()=>{});
    });
  }
  return {watch,list,update,discard,flush,rekey};
}
