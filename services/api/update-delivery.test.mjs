// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setImmediate as tick} from 'node:timers/promises';
import {updateDelivery} from './update-delivery.mjs';

test('release slots wait for both verified input and a settled socket, in either order',async()=>{
  for(const earlyClose of [true,false]){
    const {begin}=updateDelivery(1,{limit:1});
    const first=new EventEmitter(),second=new EventEmitter();
    const finish=await begin(first,true);
    let admitted=false;
    const queued=begin(second,false).then(done=>{admitted=true;return done;});
    if(earlyClose)first.emit('close');
    else finish();
    await tick();
    assert.equal(admitted,false);
    assert.equal(await begin(new EventEmitter(),true),null);
    if(earlyClose)finish();
    else first.emit('finish');
    const done=await queued;
    assert.equal(typeof done,'function');
    assert.equal(first.listenerCount('finish')+first.listenerCount('close'),0);
    second.destroyed=true;
    done();
    assert.equal(second.listenerCount('close'),0);
  }
});

test('burst backpressure frees cancelled and timed-out queue slots and alternates transfer types',async()=>{
  const {begin}=updateDelivery(1,{limit:2,waitMs:100});
  const first=new EventEmitter(),closed=new EventEmitter(),a=new EventEmitter(),m=new EventEmitter();
  const finish=await begin(first,false);
  const abandoned=begin(closed,false);
  closed.emit('close');
  assert.equal(await abandoned,null);
  assert.equal(await begin(new EventEmitter(),false),null);
  const order=[];
  const download=begin(a,false).then(done=>{order.push('asset');return done;});
  const check=begin(m,true).then(done=>{order.push('check');return done;});
  first.emit('finish');finish();
  const publish=await check;
  assert.deepEqual(order,['check']);
  publish();m.emit('finish');
  const sent=await download;
  sent();a.emit('close');
  assert.deepEqual(order,['check','asset']);
  assert.equal(await begin({destroyed:true},true),null);
  assert.equal(await updateDelivery(0).begin(new EventEmitter(),true),null);
  const race=new EventEmitter();
  const response=begin(race,true);
  race.closed=true;
  assert.equal(await response,null);
});

test('only concurrent checks inside one publication root share work, including verification failure',async()=>{
  const pool=updateDelivery(4);
  let reads=0;
  const read=async()=>++reads;
  assert.deepEqual(await Promise.all([pool.read('a',read),pool.read('a',read),pool.read('b',read),
    updateDelivery(4).read('a',read)]),[1,1,2,3]);
  assert.equal(await pool.read('a',read),4);
  const fail=()=>{throw Error('rejected update');};
  await Promise.all([assert.rejects(pool.read('a',fail),/rejected/),assert.rejects(pool.read('a',read),/rejected/)]);
  assert.equal(await pool.read('a',read),5);
});
