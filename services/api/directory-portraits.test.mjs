// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {randomBytes} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {davResources} from './dav-resources.mjs';
import {directoryPortraits} from './directory-portraits.mjs';
import {DirectoryBusy} from './directory-dashboard.mjs';
import {createRenderQueue} from './render-capacity.mjs';

function fixture(t,options={}){
  const db=new DatabaseSync(':memory:');
  const storage=davResources(db,randomBytes(32));
  const calls=[],writes=[];
  let time=0;
  const output=directoryPortraits({...storage,now:()=>time,...options,
    encrypt(...args){
      const encrypted=storage.encrypt(...args);
      writes.push(encrypted);
      assert.equal(encrypted.includes(Buffer.from(args[3])),false);
      return encrypted;
    },
    render:async(photo,thumb)=>{
      assert.equal(thumb,true);
      calls.push(photo);
      return options.render?options.render(photo):photo;
    }});
  function put(owner,name,value='first'){
    const text='BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Fixture\r\n'+
      (value?'PHOTO;ENCODING=b:/9j/'+Buffer.from(value).toString('base64')+'\r\n':'')+'END:VCARD\r\n';
    storage.put.run(owner,'contacts',name,storage.encrypt(owner,'contacts',name,text),'"same"',text.length,1);
  }
  t.after(()=>{output.close();storage.clear();db.close();});
  return {...output,storage,db,put,calls,writes,advance:elapsed=>time+=elapsed};
}

test('encrypted thumbnails are owner and source specific, including identical card names and tags',async t=>{
  const {storage,put,read,forget,calls,writes,advance}=fixture(t);
  put('a','1');put('b','1','other');
  const a=await read('a','1'),b=await read('b','1');
  assert.notEqual(a.photo,b.photo);
  assert.deepEqual(await read('a','1'),a);
  assert.equal(calls.length,2);
  assert.equal(writes.length,2);
  assert.equal(await read('c','1'),undefined);
  put('a','1','changed');
  assert.notEqual((await read('a','1')).photo,a.photo);
  forget('b');
  assert.deepEqual(await read('b','1'),b);
  assert.equal(calls.length,4);
  advance(30_001);
  assert.deepEqual(await read('b','1'),b);
  assert.equal(calls.length,5);
  put('a','1','');
  assert.equal(await read('a','1'),undefined);
  storage.remove.run('b','contacts','1');
  assert.equal(await read('b','1'),undefined);
});

test('one decode for concurrent subscribers, detach separately and reject overflow',async t=>{
  const block=Promise.withResolvers(),entered=Promise.withResolvers();
  const {put,read,calls}=fixture(t,{render:async photo=>{entered.resolve();await block.promise;return photo;}});
  put('a','1');
  const response=new EventEmitter();
  const first=read('a','1',response);
  await entered.promise;
  const rest=Array.from({length:31},()=>read('a','1'));
  await assert.rejects(read('a','1'),DirectoryBusy);
  response.emit('close');
  block.resolve();
  assert.equal(await first,undefined);
  assert.equal(response.listenerCount('close'),0);
  assert.equal((await Promise.all(rest)).every(v=>v.photo===calls[0]),true);
  assert.equal(calls.length,1);
});

test('a concurrent edit, purge or close cannot publish an obsolete portrait',async t=>{
  for(const action of ['edit','forget','close']){
    const block=Promise.withResolvers(),entered=Promise.withResolvers();
    const f=fixture(t,{render:async photo=>{entered.resolve();await block.promise;return photo;}});
    f.put('a','1');
    const pending=f.read('a','1');
    await entered.promise;
    if(action==='edit')f.put('a','1','new source');
    else f[action]('a');
    block.resolve();
    assert.equal(await pending,undefined);
    assert.equal(f.writes.length,0);
    if(action==='close')await assert.rejects(f.read('a','1'),DirectoryBusy);
    else assert.ok((await f.read('a','1')).photo);
  }
});

test('saturation and abandoned jobs release capacity, including decoder errors',async t=>{
  const reserve=createRenderQueue({slots:1,limit:1});
  const unlock=reserve({owner:'external'},{});
  let fail=true;
  const f=fixture(t,{reserve,render:photo=>{if(fail)throw Error('invalid image');return photo;}});
  f.put('a','1');f.put('a','2');
  const res=new EventEmitter(),pending=f.read('a','1',res);
  await assert.rejects(f.read('a','2'),DirectoryBusy);
  res.emit('close');
  await assert.rejects(pending,DirectoryBusy);
  assert.equal(f.calls.length,0);
  unlock();
  await assert.rejects(f.read('a','1'),/invalid image/);
  fail=false;
  assert.ok((await f.read('a','1')).photo);
  await assert.rejects(f.read('a','1',{destroyed:true}),DirectoryBusy);
});

test('cache size, count and encrypted source integrity are enforced',async t=>{
  for(const options of [{maxBytes:48},{maxEntries:1},{maxBytes:1},{maxEntries:0}]){
    const f=fixture(t,options);
    f.put('a','1');f.put('a','2');
    for(const id of ['1','2','1'])await f.read('a',id);
    assert.equal(f.calls.length,3);
    f.db.exec('UPDATE hosted_dav_objects SET encrypted=zeroblob(length(encrypted))');
    await assert.rejects(f.read('a','1'));
  }
});
