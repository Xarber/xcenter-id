// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRenderQueue} from './render-capacity.mjs';
import {thumbnailWork} from './thumbnail-work.mjs';

function fixture(options={}){
  let time=0,count=0;
  const queue=thumbnailWork({now:()=>time,...options});
  const row={owner:'a',id:'file',size:10,created:123,envelope:Buffer.alloc(10)};
  const read=(args={})=>queue.read({
    row,kind:'photos',revision:'source',response:new EventEmitter(),allowed:()=>true,
    render:async()=>({preview:String(++count)}),...args
  });
  return {row,read,queue,advance:ms=>time+=ms,count:()=>count};
}

test('one rendition per owner, encrypted source, file, creation time and renderer within the short window',async()=>{
  const {row,read,count,advance,queue}=fixture();
  const results=await Promise.all(Array.from({length:32},()=>read()));
  assert.ok(results.every(x=>x.data.preview==='1'));
  assert.equal(count(),1);
  assert.deepEqual(await read({allowed:()=>false}),{});
  assert.equal((await read()).data.preview,'1');
  for(const options of [{row:{...row,owner:'b'}},{row:{...row,id:'other'}},{row:{...row,created:456}},
    {row:{...row,size:20}},{kind:'notes'},{revision:'replacement'}])assert.notEqual((await read(options)).data.preview,'1');
  assert.equal(count(),7);
  queue.forget('b');
  assert.equal((await read()).data.preview,'1');
  assert.equal((await read({row:{...row,owner:'b'}})).data.preview,'8');
  advance(30000);
  assert.equal((await read()).data.preview,'9');
});

test('a disconnect cancels only its own response while another viewer remains eligible',async()=>{
  const {read}=fixture();
  const started=Promise.withResolvers(),finish=Promise.withResolvers();
  const response=new EventEmitter();
  const leader=read({response,render:signal=>{started.resolve(signal);return finish.promise;}});
  let permission=true;
  const revoked=read({allowed:()=>permission});
  const follower=read();
  const signal=await started.promise;
  permission=false;
  response.emit('close');
  assert.ok(!signal.destroyed);
  finish.resolve({preview:'joined'});
  assert.deepEqual(await leader,{});
  assert.deepEqual(await revoked,{});
  assert.equal((await follower).data.preview,'joined');
  assert.equal(response.listenerCount('close'),0);
  assert.equal((await read()).data.preview,'joined');
});

test('revocation, disconnect and account removal during decode all discard the pending preview',async()=>{
  for(const reason of ['permission','disconnect','remove']){
    const {queue,read}=fixture();
    const started=Promise.withResolvers(),finish=Promise.withResolvers();
    const response=new EventEmitter();
    let active=true;
    const result=read({response,allowed:()=>active,render:signal=>{started.resolve(signal);return finish.promise;}});
    const signal=await started.promise;
    if(reason==='permission')active=false;
    if(reason==='disconnect')response.emit('close');
    if(reason==='remove')queue.forget('a');
    if(reason!=='permission')assert.equal(signal.destroyed,true);
    finish.resolve({preview:'discard'});
    assert.deepEqual(await result,{});
    assert.equal((await read()).data.preview,'1');
  }
});

test('last waiter cancels the queued render, and admission checks run again before decode',async()=>{
  const reserve=createRenderQueue({slots:1,limit:1});
  const {read,row,count}=fixture({reserve});
  const release=reserve(row,new EventEmitter());
  const response=new EventEmitter();
  const first=read({response});
  assert.deepEqual(await read({revision:'other'}),{busy:true});
  response.emit('close');
  assert.deepEqual(await first,{});
  let active=true;
  const waiting=read({allowed:()=>active});
  active=false;
  release();
  assert.deepEqual(await waiting,{});
  assert.equal(count(),0);
  assert.equal((await read()).data.preview,'1');
});

test('viewer and inline byte limits shed requests, release on failures and never retain errors',async()=>{
  for(const limits of [{maxFollowers:1},{maxBytes:10}]){
    const {read}=fixture(limits);
    const finish=Promise.withResolvers();
    const a=read({render:()=>finish.promise}),b=read();
    assert.deepEqual(await read(),{busy:true});
    finish.reject(Error('decoder stopped'));
    await Promise.all([assert.rejects(a,/decoder stopped/),assert.rejects(b,/decoder stopped/)]);
    const pair=await Promise.all([read(),read()]);
    assert.equal(pair[1].data.preview,'1');
  }
});

test('large results are returned once without populating the sealed cache',async()=>{
  const {read}=fixture();
  const large='x'.repeat(160*1024+1);
  assert.equal((await read({render:async()=>({preview:large})})).data.preview,large);
  assert.equal((await read()).data.preview,'1');
});
