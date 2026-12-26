// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {busyRender,createRenderQueue} from './render-capacity.mjs';

test('render capacity rotates accounts, bounds waiting work and drains for large jobs',async()=>{
  const take=createRenderQueue({perOwner:2,limit:3});
  const next=(owner,size=10)=>take({owner,size},new EventEmitter());
  const a=next('a'),b=next('a');
  const order=[];
  const track=(req,name)=>req.then(release=>{order.push(name);return release;});
  const first=track(next('a'),'a1');
  const large=track(next('a',64*1024**2),'a2');
  assert.equal(next('a'),null);
  const other=track(next('b'),'b');
  assert.equal(next('c'),null);
  a();a();
  const freeOther=await other;
  assert.deepEqual(order,['b']);
  b();
  const freeFirst=await first;
  assert.deepEqual(order,['b','a1']);
  freeFirst();
  await Promise.resolve();
  assert.equal(order.length,2);
  freeOther();
  (await large)();
  assert.deepEqual(order,['b','a1','a2']);
  next('c')();
});
test('queue expiry, retained byte cap and closed requests relinquish reservations',async()=>{
  const take=createRenderQueue({slots:1,maxRetained:4,waitMs:15});
  const client=new EventEmitter();
  const row={owner:'owner',envelope:Buffer.alloc(4)};
  const release=take(row,client);
  const lost=take(row,client);
  assert.equal(take(row,client),null);
  client.emit('close');
  assert.equal(await lost,null);
  assert.equal(await take(row,client),null);
  assert.equal(client.listenerCount('close'),0);
  release();
  assert.equal(take(row,{destroyed:true}),null);
  take(row,client)();
});
test('saturation gives retry guidance without writing to closed clients',()=>{
  let header;
  const response={setHeader:(...pair)=>{header=pair;}};
  assert.equal(busyRender(response,code=>code),429);
  assert.deepEqual(header,['Retry-After','2']);
  response.writableEnded=true;
  busyRender(response,()=>assert.fail('stale response'));
});
