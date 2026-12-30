// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {saveLocalDraft,discardLocalDraft,flushDrafts,syncMailboxDrafts,listDrafts,watchDrafts,visibleMailboxRows} from './pending-mail.ts';
import {recoverSessionOutbox} from './session-outbox.ts';
const owner=randomUUID(),key='pending-mail-drafts-v1';
const fields={to:'',subject:'Pending',text:'Hi',formatted:true,attachment:{name:'hello.txt',content:'SGk='}};
function store(){
  const data=new Map();
  return {data,id:randomUUID,get:async k=>structuredClone(data.get(k)),
    put:async(k,val)=>data.set(k,structuredClone(val)),remove:async k=>data.delete(k)};
}
const receipt=m=>({owner,operation:m.operation,id:randomUUID()});
test('a pending edit replaces its older draft row only until discarded, conflicted or synced',async()=>{
  const a=store(),id=randomUUID(),other=randomUUID();
  const saved={id,folder:'Drafts'},sibling={id:other,folder:'Drafts'},moved={id,folder:'Archive'};
  const page=[saved,sibling,moved];
  const [created]=await saveLocalDraft(owner,a,fields);
  assert.deepEqual(visibleMailboxRows(page,[created]),page);
  const rows=await saveLocalDraft(owner,a,{...fields,id});
  const [edit]=rows;
  assert.deepEqual(visibleMailboxRows(page,rows),[sibling,moved]);
  assert.deepEqual(visibleMailboxRows(page,[{...edit,sent:true}]),[sibling,moved]);
  assert.deepEqual(visibleMailboxRows(page,[{...edit,conflict:true}]),page);
  const kept=await discardLocalDraft(owner,a,edit.mutation.operation);
  assert.deepEqual(visibleMailboxRows(page,kept),[saved,sibling,moved]);
  assert.deepEqual(visibleMailboxRows([sibling],[]),[sibling]);
});
test('offline drafts retain attachments across edits, account renewal and retries without sending',async()=>{
  const a=store(),b=store(),list=await saveLocalDraft(owner,a,fields);
  const old=list[0].mutation.operation;
  const [next]=await saveLocalDraft(owner,a,{...fields,subject:'Changed'},old);
  assert.notEqual(next.mutation.operation,old);
  await assert.rejects(saveLocalDraft(owner,a,fields,old),/changed/);
  await assert.rejects(listDrafts(randomUUID(),a));
  await recoverSessionOutbox({id:owner,token:'a'},{id:owner,token:'b'},(_,token)=>token==='a'?a:b,async()=>{});
  assert.equal((await listDrafts(owner,a)).length,0);
  assert.equal((await listDrafts(owner,b))[0].mutation.attachment.content,'SGk=');
  const posted=[],path='inbox/draft-sync';
  await flushDrafts(owner,b,async(p,m)=>{posted.push([p,m]);throw Error('response lost');});
  assert.equal((await listDrafts(owner,b))[0].sent,true);
  await assert.rejects(saveLocalDraft(owner,b,fields,next.mutation.operation),/changed/);
  assert.equal((await discardLocalDraft(owner,b,next.mutation.operation)).length,1);
  for(const wrong of [{owner:randomUUID()},{operation:randomUUID()},{id:'invalid'},{items:[],operation:undefined}]){
    await flushDrafts(owner,b,async(p,m)=>({...receipt(m),...wrong}));
    assert.equal((await listDrafts(owner,b)).length,1);
  }
  await flushDrafts(owner,b,async(p,m)=>{posted.push([p,m]);return receipt(m);});
  assert.deepEqual(posted,[[path,next.mutation],[path,next.mutation]]);
  assert.deepEqual(await listDrafts(owner,b),[]);
});

test('one rejected edit never deletes the local content or blocks other drafts, editing it creates a separate copy',async()=>{
  const a=store(),id=randomUUID(),change={...fields,id};
  const [pending]=await saveLocalDraft(owner,a,change);
  await assert.rejects(saveLocalDraft(owner,a,change),/changed/);
  await saveLocalDraft(owner,a,fields);
  let changes=0,calls=0;
  const stop=watchDrafts(owner,()=>changes++);
  const send=async(path,m)=>{
    assert.equal(path,'inbox/draft-sync');calls++;
    assert.ok(!m.receiptOnly);
    if(m.id)throw Object.assign(Error('Draft moved'),{status:412});
    return receipt(m);
  };
  await Promise.all([flushDrafts(owner,a,send),flushDrafts(owner,a,send)]);
  const rows=await listDrafts(owner,a);
  assert.equal(rows.length,1);assert.equal(rows[0].conflict,true);
  assert.equal(rows[0].mutation.text,fields.text);
  await flushDrafts(owner,a,send);
  assert.equal(calls,2);assert.equal(changes,1);stop();
  const [copy]=await saveLocalDraft(owner,a,change,pending.mutation.operation);
  assert.equal(copy.mutation.action,'create');assert.equal(copy.mutation.id,undefined);
  assert.deepEqual(await discardLocalDraft(owner,a,copy.mutation.operation),[]);
});

test('interruption, invalid data and quota failure never post a draft',async()=>{
  const a=store();
  await assert.rejects(saveLocalDraft(owner,a,{...fields,text:'x'.repeat(30001)}));
  await assert.rejects(saveLocalDraft(owner,a,{...fields,attachment:{name:'x',content:'A'.repeat(360000)}}));
  const [row]=await saveLocalDraft(owner,a,fields);
  let posted=false;
  a.data.get(key)[0].mutation.path='mail/send';
  await assert.rejects(flushDrafts(owner,a,async()=>{posted=true;}));
  a.data.set(key,[row]);
  a.put=async()=>{throw Error('Disk full');};
  await assert.rejects(flushDrafts(owner,a,async()=>{posted=true;}));
  assert.equal(posted,false);
  assert.deepEqual(await listDrafts(owner,a),[row]);
});

test('reconnect refreshes only the submitted drafts still on the server',async()=>{
  const a=store(),id=randomUUID(),other=randomUUID(),calls=[];
  await saveLocalDraft(owner,a,fields);
  await saveLocalDraft(owner,a,fields);
  await syncMailboxDrafts(owner,a,async(path,data)=>{
    calls.push(path);
    if(data)return {...receipt(data),id:calls.length===1?id:other};
    if(path.includes('?'))return {messages:[{folder:'Sent',id:other},{folder:'Drafts',id:randomUUID()},{folder:'Drafts',id}]};
    return {};
  });
  assert.deepEqual(calls,['inbox/draft-sync','inbox/draft-sync','inbox?folder=Drafts&offset=0','inbox/'+id+'/view']);
});
