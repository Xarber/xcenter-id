import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enqueue,flush} from './pending-uploads.ts';

function fixture(){
  const data=new Map();
  return {data,id:()=>String(data.size),get:async k=>structuredClone(data.get(k)),
    put:async(k,v)=>data.set(k,structuredClone(v)),remove:async k=>data.delete(k)};
}
test('interruption resumes the same reservation at server offset and concurrent drains commit once',async()=>{
  const storage=fixture();
  const bytes=Buffer.alloc(524301,9);
  await enqueue('account',storage,'target',[{name:'item.txt',size:bytes.length,read:async(i,n)=>bytes.subarray(i,i+n).toString('base64')}]);
  let received=0,reserved=0,commits=0,interrupt=true;
  const request=async(path,data,method)=>{
    if(method==='GET')return {size:bytes.length,received,chunkSize:524288};
    assert.equal(data.queuedOwner,'account');
    if(path==='files/uploads'){
      reserved++;
      assert.equal(data.folder,'target');
      return {id:'upload',chunkSize:524288};
    }
    assert.equal(path,'files/uploads/upload');
    if(method==='PUT'){
      assert.equal(data.position,received);
      received+=Buffer.from(data.content,'base64').length;
      if(interrupt){interrupt=false;throw new Error('offline');}
    }else commits++;
  };
  assert.equal((await flush('account',storage,request)).failed,1);
  await Promise.all([flush('account',storage,request),flush('account',storage,request)]);
  assert.deepEqual([reserved,received,commits],[1,bytes.length,1]);
  assert.equal(storage.data.size,1);
});
test('failed persistence is reported and the source is released',async()=>{
  let released=false;
  await assert.rejects(enqueue('account',{...fixture(),put:async()=>{}},null,[
    {size:1,name:'file',read:async()=>'YQ==',dispose:()=>released=true}
  ]),/Could not save/);
  assert.equal(released,true);
});

test('expired partial uploads restart once and an uncertain commit never duplicates data',async()=>{
  const storage=fixture();
  await enqueue('account',storage,null,[{name:'a.txt',size:1,read:async()=>'YQ=='}]);
  let starts=0,phase='partial';
  const request=async(path,data,method)=>{
    if(path==='files/uploads')return {id:String(++starts),chunkSize:524288};
    if(method==='GET'){
      if(phase==='confirmed')return {committed:true};
      if(path.endsWith('/1')&&phase==='expired'||phase==='unknown')
        throw Object.assign(new Error('missing'),{status:404});
      return {size:1,received:0,chunkSize:524288};
    }
    if(phase==='partial'||method==='POST')throw new Error('disconnected');
  };
  const drain=()=>flush('account',storage,request);
  assert.equal((await drain()).failed,1);
  phase='expired';
  assert.equal((await drain()).failed,1);
  assert.equal(starts,2);
  phase='unknown';
  assert.equal((await drain()).failed,1);
  assert.equal(starts,2);
  phase='confirmed';
  assert.equal((await drain()).completed,1);
  assert.equal(storage.data.size,1);
});

test('lost local confirmation retains queued bytes for a later replay',async()=>{
  for(const transient of [true,false]){
    const storage=fixture();
    const get=storage.get;
    let failures=transient?1:2;
    storage.get=async key=>{
      if(key==='pending-uploads-v1'&&storage.data.get(key)?.length&&failures-->0)throw Error('interrupted');
      return get(key);
    };
    const pending=enqueue('account',storage,null,[{name:'item.txt',size:1,read:async()=>'YQ=='}]);
    if(transient)assert.equal(await pending,1);
    else await assert.rejects(pending);
    storage.get=get;
    const sent=[];
    const result=await flush('account',storage,async(path,data,method)=>{
      if(path==='files/uploads')return {id:'upload',chunkSize:524288};
      if(method==='GET')return {id:'upload',size:1,received:0,chunkSize:524288};
      if(method==='PUT')sent.push(data.content);
    });
    assert.equal(result.completed,1);
    assert.deepEqual(sent,['YQ==']);
  }
});

test('wrong upload receipt never discards the queued source',async()=>{
  const storage=fixture();
  await enqueue('account',storage,null,[{name:'item.txt',size:1,read:async()=>'YQ=='}]);
  const outcome=await flush('account',storage,async path=>path==='files/uploads'
    ?{id:'one',chunkSize:524288}:{id:'two',committed:true});
  assert.equal(outcome.failed,1);
  assert.equal(storage.data.size,2);
});

test('unpublished chunks are reclaimed on the next drain without discarding a published sibling',async()=>{
  const store=fixture();
  const file={name:'one',size:1,read:async()=>'YQ=='};
  await enqueue('account',store,null,[file]);
  const put=store.put;
  store.put=async(k,v)=>{
    if(k==='pending-uploads-v1')throw Error('full');
    await put(k,v);
  };
  await assert.rejects(enqueue('account',store,null,[{...file,name:'two'}]));
  assert.equal(store.data.size,4);
  store.put=put;
  const result=await flush('account',store,async()=>{throw Error('offline');});
  assert.equal(result.failed,1);
  assert.equal(store.data.size,2);
  assert.equal(store.data.get('pending-uploads-v1')[0].name,'one');
});

test('missing index never authorizes removal and interrupted cleanup retries',async()=>{
  const store=fixture();
  store.data.set('pending-transition-v1',{key:'queued-test',size:3});
  store.data.set('queued-test-0','YWJj');
  const drain=()=>flush('owner',store,async()=>assert.fail());
  await assert.rejects(drain());
  assert.equal(store.data.size,2);
  store.data.set('pending-uploads-v1',[]);
  const remove=store.remove;
  store.remove=async()=>{throw Error('interrupted');};
  await assert.rejects(drain());
  store.remove=remove;
  await drain();
  assert.equal(store.data.size,1);
});

test('short or malformed local reads never publish and damaged blocks never reach the server',async()=>{
  for(const block of ['YQ==','Y*I=','YWJj','']){
    const store=fixture();
    await assert.rejects(enqueue('owner',store,null,[{name:'two',size:2,read:async()=>block}]),/Incomplete/);
    assert.deepEqual(store.data.get('pending-uploads-v1'),[]);
    assert.equal(store.data.size,1);
  }
  const store=fixture();
  await enqueue('owner',store,null,[{name:'two',size:2,read:async()=>'YWI='}]);
  store.data.set(store.data.get('pending-uploads-v1')[0].key+'-0','YQ==');
  const sent=[];
  const result=await flush('owner',store,async(path,data,method)=>{
    if(path==='files/uploads')return {id:'upload',chunkSize:524288};
    if(method==='GET')return {size:2,received:0,chunkSize:524288};
    sent.push(method);
  });
  assert.deepEqual(sent,[]);
  assert.equal(result.failed,1);
  assert.equal(store.data.get('pending-uploads-v1').length,1);
});
