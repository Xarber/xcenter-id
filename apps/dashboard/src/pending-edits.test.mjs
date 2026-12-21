import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conflictName,flushEdits,pendingEdits,queueEdit} from './pending-edits.ts';

const file='0f8fad5b-d9cb-469f-a165-70867728950e';
const other='1f8fad5b-d9cb-469f-a165-70867728950e';
const a='a'.repeat(64),b='b'.repeat(64);
function memory(){
  const rows=new Map();
  return {rows,id:()=>'x',get:async key=>rows.has(key)?structuredClone(rows.get(key)):null,
    put:async(key,value)=>{rows.set(key,structuredClone(value));},remove:async key=>{rows.delete(key);}};
}
const edit=(text,base=a,id=file)=>({file:id,name:'Plan.md',folder:null,baseSha256:base,text});

test('later offline saves keep the original base checksum',async()=>{
  const store=memory();
  await queueEdit('o',store,edit('one'),1);
  await queueEdit('o',store,edit('two',b),2);
  assert.deepEqual(await pendingEdits('o',store),[{...edit('two'),queued:2}]);
});

test('syncs with the base checksum and clears the queue',async()=>{
  const store=memory(),calls=[];
  await queueEdit('o',store,edit('hello'));
  const result=await flushEdits('o',store,async(...args)=>{calls.push(args);return {sha256:b};});
  assert.deepEqual(result,{completed:1,copies:0,failed:0,applied:[file]});
  assert.deepEqual(calls,[['files/'+file,{text:'hello',baseSha256:a,queuedOwner:'o',queuedFolder:null},'PATCH']]);
  assert.deepEqual(await pendingEdits('o',store),[]);
});

test('keeps a conflicting edit as a separate copy',async()=>{
  const store=memory(),calls=[];
  await queueEdit('o',store,{...edit('héllo'),folder:other});
  const result=await flushEdits('o',store,async(path,data,method)=>{
    calls.push([path,data,method]);
    if(method==='PATCH')throw Object.assign(new Error('changed'),{status:409});
    return {};
  });
  assert.deepEqual(result,{completed:1,copies:1,failed:0,applied:[]});
  assert.deepEqual(calls[1],['files',{name:'Plan (offline copy).md',folder:other,queuedOwner:'o',content:Buffer.from('héllo').toString('base64')},'POST']);
  assert.deepEqual(await pendingEdits('o',store),[]);
});

test('keeps edits queued when the network fails',async()=>{
  const store=memory();
  await queueEdit('o',store,edit('x'));
  const result=await flushEdits('o',store,async()=>{throw Object.assign(new Error('offline'),{status:503});});
  assert.deepEqual(result,{completed:0,copies:0,failed:1,applied:[]});
  assert.equal((await pendingEdits('o',store)).length,1);
});

test('refuses unreadable queues instead of treating them as empty',async()=>{
  const store=memory();
  store.rows.set('pending-edits-v1',{broken:true});
  await assert.rejects(queueEdit('o',store,edit('x')),/Unreadable/);
  await assert.rejects(flushEdits('o',store,async()=>({})),/Unreadable/);
});

test('bounds offline edits',async()=>{
  const store=memory();
  await assert.rejects(queueEdit('o',store,edit('x'.repeat(2*1024*1024+1))),/too large/);
  await assert.rejects(queueEdit('o',store,edit('x','nope')),/Could not save/);
});

test('names conflict copies beside the original',()=>{
  assert.equal(conflictName('notes.md'),'notes (offline copy).md');
  assert.equal(conflictName('deck.slides.md'),'deck (offline copy).slides.md');
  assert.equal(conflictName('README'),'README (offline copy)');
  assert.equal(conflictName('.env'),'.env (offline copy)');
});

test('edits whose folder is gone or whose text no longer fits are kept as copies, not retried forever',async()=>{
  const store=memory(),calls=[];
  await queueEdit('o',store,{...edit('gone'),folder:other});
  await queueEdit('o',store,{...edit('bad,"csv',a,other),name:'people.csv'});
  const result=await flushEdits('o',store,async(path,data,method)=>{
    calls.push([path,data?.folder,method]);
    if(method==='PATCH')throw Object.assign(new Error('x'),{status:path.endsWith(file)?404:422});
    if(data.folder)throw Object.assign(new Error('Folder unavailable'),{status:404});
    return {};
  });
  assert.deepEqual(result,{completed:2,copies:2,failed:0,applied:[]});
  assert.deepEqual(calls.filter(call=>call[2]==='POST').map(call=>call[1]),[other,null,null]);
  assert.deepEqual(await pendingEdits('o',store),[]);
});

test('two viewers of the same offline file cannot silently replace a newer draft',async()=>{
  const store=memory();
  await queueEdit('o',store,edit('one'),1,{});
  await assert.rejects(queueEdit('o',store,edit('two'),1,{}),/Another window/);
  await queueEdit('o',store,edit('three'),2,{previous:'one'});
  await assert.rejects(queueEdit('o',store,edit('four'),3,{previous:'one'}),/Another window/);
  assert.equal((await pendingEdits('o',store))[0].text,'three');
});

test('a protected destination never spills an offline conflict into root',async()=>{
  for(const firstStatus of [403,409]){
    const store=memory(),calls=[];
    await queueEdit('o',store,{...edit('keep me'),folder:other});
    const result=await flushEdits('o',store,async(path,data,method)=>{
      calls.push([method,data.folder]);
      throw Object.assign(new Error('protected'),{status:method==='PATCH'?firstStatus:403});
    });
    assert.equal(result.failed,1);
    assert.deepEqual(calls,firstStatus===403?[['PATCH',undefined]]:[['PATCH',undefined],['POST',other]]);
    assert.equal((await pendingEdits('o',store))[0].text,'keep me');
  }
});
