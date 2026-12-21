// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recoverSessionOutbox} from './session-outbox.ts';
import {enqueue,flush} from './pending-uploads.ts';
import {queueEdit,pendingEdits} from './pending-edits.ts';

const id='76c503fc-58fa-47e1-a38e-806880199110';
const old={id,token:'previous'},next={id,token:'current'};
const uploadIndex='pending-uploads-v1';
const editsIndex='pending-edits-v1';
function memory(){
  const map=new Map();
  return {map,id:()=>id,get:async key=>structuredClone(map.get(key)),
    put:async(k,v)=>map.set(k,structuredClone(v)),remove:async k=>map.delete(k)};
}
async function fixture(){
  const a=memory(),b=memory();
  const storage=(owner,token)=>{assert.equal(owner,id);return token===old.token?a:b;};
  const move=publish=>recoverSessionOutbox(old,next,storage,publish);
  const bytes=Buffer.alloc(524291,22);
  await enqueue(id,a,null,[{name:'list',size:bytes.length,read:async(i,n)=>bytes.subarray(i,i+n).toString('base64')}]);
  await queueEdit(id,a,{file:id,name:'Notes.md',folder:null,text:'Draft',baseSha256:'a'.repeat(64)},5);
  return {a,b,move};
}
test('new session is saved only after verifying all upload chunks and text edits',async()=>{
  const {a,b,move}=await fixture();
  let published=false;
  await move(async()=>{
    assert.deepEqual(b.map,a.map);
    assert.equal(b.map.size,4);
    published=true;
  });
  assert.equal(published,true);
  assert.equal(a.map.size,0);
  assert.equal((await pendingEdits(id,b))[0].text,'Draft');
  let committed=0;
  assert.deepEqual(await flush(id,b,async(path,data,method)=>{
    if(path==='files/uploads')return {id:'upload',chunkSize:524288};
    if(method==='GET')return {id:'upload',size:524291,received:524288,chunkSize:524288};
    if(method==='PUT')assert.deepEqual([...Buffer.from(data.content,'base64')],[22,22,22]);
    else committed++;
  }),{completed:1,failed:0});
  assert.equal(committed,1);
});
test('a publication interruption keeps every source entry and permits retry',async()=>{
  const {a,b,move}=await fixture();
  const prior=structuredClone(a.map);
  await assert.rejects(move(async()=>{throw Error('interrupted');}),/interrupted/);
  assert.deepEqual(a.map,prior);
  await move(async()=>{});
  assert.deepEqual(b.map,prior);
  assert.equal(a.map.size,0);
});
test('unreadable bytes and storage failure never publish replacement or remove source',async()=>{
  for(const failure of ['missing','full','discard','other drafts']){
    const {a,b,move}=await fixture();
    if(failure==='missing')a.map.delete('queued-'+id+'-0');
    if(failure==='full')b.put=async()=>{throw Error('disk full');};
    if(failure==='discard')b.put=async()=>{};
    if(failure==='other drafts')b.map.set(editsIndex,[{...a.map.get(editsIndex)[0],text:'another draft'}]);
    const prior=structuredClone(a.map);
    let publishes=0;
    await assert.rejects(move(async()=>{publishes++;}));
    assert.equal(publishes,0);
    assert.deepEqual(a.map,prior);
  }
});
test('refuse account mismatch before looking up storage, ignore unchanged session',async()=>{
  for(const invalid of [{...next,id:'unrelated'}, {...next,token:''}]){
    await assert.rejects(recoverSessionOutbox(old,invalid,assert.fail,assert.fail),/does not match/);
  }
  let published=0;
  await recoverSessionOutbox(old,old,assert.fail,async()=>{published++;});
  assert.equal(published,1);
});
test('an uncertain server commit survives rotation and cannot issue a new reservation',async()=>{
  const {a,b,move}=await fixture();
  Object.assign(a.map.get(uploadIndex)[0],{upload:'previous',committing:true});
  await move(async()=>{});
  const requests=[];
  const result=await flush(id,b,async(path,_data,method)=>{
    requests.push([method,path]);
    throw Object.assign(Error('no receipt'),{status:404});
  });
  assert.equal(result.failed,1);
  assert.deepEqual(requests,[['GET','files/uploads/previous']]);
  assert.equal(b.map.get(uploadIndex)[0].committing,true);
});
test('rotation serializes with the active upload writer',async()=>{
  const a=memory(),b=memory();
  const events=[];
  const save=enqueue(id,a,null,[{name:'new',size:1,read:async()=>{events.push('read');return 'YQ==';}}]);
  await Promise.all([save,recoverSessionOutbox(old,next,(_,token)=>token===old.token?a:b,
    async()=>{events.push('published');})]);
  assert.deepEqual(events,['read','published']);
  assert.equal(b.map.get(uploadIndex)[0].name,'new');
});
