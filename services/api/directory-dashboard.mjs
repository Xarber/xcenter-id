// SPDX-License-Identifier: AGPL-3.0-only
import {randomBytes} from 'node:crypto';
import {setImmediate as yieldIO} from 'node:timers/promises';
import {reminderSummary} from './calendar-reminders.mjs';
import {calendarSummary} from './calendar-summary.mjs';
import {contactSummary} from './directory-attributes.mjs';
import {createRenderQueue} from './render-capacity.mjs';

export class DirectoryBusy extends Error {}

export function directoryCard(row,decrypt){
  const body=decrypt(row).replace(/\r?\n[ \t]/g,'');
  if(row.kind==='contacts'){
    // vCard 4 and Apple contact groups aren't people.
    if(/^(?:KIND|X-ADDRESSBOOKSERVER-KIND):group\s*$/mi.test(body))return;
    return {id:row.name,tag:row.tag,...contactSummary(body)};
  }
  const event=row.kind==='reminders'?reminderSummary(body):calendarSummary(body);
  if(event)return {id:row.name,tag:row.tag,...event};
}

export const orderCards=(a,b)=>(a.start??a.title).localeCompare(b.start??b.title)||
  (a.id<b.id?-1:a.id>b.id?1:0);

// Only the dashboard projection is reusable. Every stored body is opened
// against the authenticated owner, kind and resource name before projection.
// No credentials, photos, plaintext responses or database cursors are retained.
export function directoryDashboard({db,revision,summaries,encrypt,decrypt,now=Date.now,
  maxBytes=16*1024*1024,maxEntries=256,reserve=createRenderQueue({slots:3,limit:64,perOwner:4})}){
  const secret=randomBytes(32);
  const external=db.prepare('PRAGMA data_version');
  const cache=new Map(),pending=new Map();
  let total=0,timer,closed=false;
  function drop(key){
    const value=cache.get(key);
    if(value){total-=value.bytes.length;cache.delete(key);}
  }
  function flush(){
    clearTimeout(timer);
    timer=undefined;
    cache.clear();
    total=0;
  }
  function current(owner,kind){
    if(closed)throw new DirectoryBusy();
    return revision(owner,kind);
  }
  async function project(owner,kind,epoch){
    let after='',start=performance.now(),index=0;
    const cards=[];
    for(;;){
      // No transaction spans a yield. A concurrent edit advances the
      // collection journal in the same commit, so discard a mixed read.
      const {rows,next}=summaries(owner,kind,after);
      for(const row of rows){
        const card=directoryCard(row,decrypt);
        if(card)cards.push(card);
        if(++index%4===0&&performance.now()-start>=1.5){
          await yieldIO();
          if(current(owner,kind)!==epoch)return;
          start=performance.now();
        }
      }
      if(!next)break;
      after=next;
    }
    return JSON.stringify(cards.sort(orderCards));
  }
  async function build(owner,kind,slot,response){
    const done=await reserve({owner},response);
    if(!done)throw new DirectoryBusy();
    try{
      for(let attempt=0;attempt<2;attempt++){
        const epoch=current(owner,kind);
        const version=external.get().data_version;
        const text=await project(owner,kind,epoch);
        if(text===undefined||current(owner,kind)!==epoch)continue;
        if(epoch&&maxEntries>0&&Buffer.byteLength(text)+28<=Math.min(maxBytes,2*1024*1024)){
          const bytes=encrypt(owner,kind,epoch,text,secret);
          drop(slot);
          while(cache.size>=maxEntries||total+bytes.length>maxBytes)drop(cache.keys().next().value);
          cache.set(slot,{epoch,version,bytes,until:now()+30_000});
          total+=bytes.length;
          timer??=setTimeout(flush,30_000).unref();
        }
        return {text,epoch};
      }
      throw new DirectoryBusy();
    }finally{done();}
  }

  async function read(owner,kind,response={}){
    if(!owner||!['contacts','calendar','reminders'].includes(kind))throw Error('Missing directory scope.');
    const slot=JSON.stringify([owner,kind]);
    const entry=cache.get(slot);
    if(entry){
      if(entry.until>now()&&current(owner,kind)===entry.epoch&&external.get().data_version===entry.version){
        return decrypt({owner,kind,name:entry.epoch,encrypted:entry.bytes},secret);
      }
      drop(slot);
    }
    let job=pending.get(slot);
    if(!job){
      job={work:build(owner,kind,slot,response),readers:0};
      pending.set(slot,job);
    }
    if(job.readers>=32)throw new DirectoryBusy();
    job.readers++;
    try{
      const {text,epoch}=await job.work;
      if(current(owner,kind)!==epoch)throw new DirectoryBusy();
      return text;
    }finally{
      if(--job.readers===0&&pending.get(slot)===job)pending.delete(slot);
    }
  }
  return {read,forget(owner){
    for(const kind of ['contacts','calendar','reminders'])drop(JSON.stringify([owner,kind]));
  },close(){closed=true;flush();secret.fill(0);}};
}
