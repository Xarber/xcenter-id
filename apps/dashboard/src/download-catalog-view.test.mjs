// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogReader,downloadIndex} from './download-catalog-view.ts';

test('a lookup is scoped to the current account and folder, including the root and exact expiry',()=>{
  const root={owner:'a',id:'file',folder:null,leaseExpiresAt:80};
  const other={...root,owner:'b',leaseExpiresAt:20};
  const child={...root,folder:'child',leaseExpiresAt:40};
  const index=downloadIndex([root,other,child],'a',null);
  assert.equal(index.expires,80);
  assert.equal(index.find('file',79),root);
  assert.equal(index.find('file',80),undefined);
  assert.equal(index.find('unknown',10),undefined);
  assert.equal(downloadIndex([root,other,child],'a','child').find('file',30),child);
  assert.equal(downloadIndex([other,child],'a',null).expires,Infinity);
});

test('multiple background changes coalesce and still apply after local changes',async()=>{
  const results=[];
  let reads=0;
  const reader=catalogReader(async()=>++reads,value=>results.push(value));
  await reader.refresh();
  const finish=reader.hold();
  await Promise.all([reader.refresh(),reader.refresh()]);
  assert.equal(reads,1);
  finish();
  finish();
  await Promise.resolve();
  await reader.refresh();
  assert.deepEqual(results,[1,2,3]);
});

test('a scan started before a change cannot erase a newly kept copy or restore a removed one',async()=>{
  const initial=Promise.withResolvers(),results=[];
  let reads=0;
  const reader=catalogReader(()=>++reads===1?initial.promise:Promise.resolve(['new']),rows=>results.push(rows));
  const pending=reader.refresh();
  const done=reader.hold();
  done();
  initial.resolve(['removed']);
  await pending;
  assert.deepEqual(results,[['new']]);
  assert.equal(reads,2);
});

test('failed reads can retry and a closed screen ignores late results',async()=>{
  const initial=Promise.withResolvers(),results=[];
  let reads=0;
  const reader=catalogReader(async()=>{
    if(++reads===1)throw Error('interrupted');
    return reads===2?['retry']:initial.promise;
  },value=>results.push(value));
  await reader.refresh();
  await reader.refresh();
  const pending=reader.refresh();
  await reader.refresh();
  reader.close();
  initial.resolve(['old folder']);
  await pending;
  await reader.refresh();
  assert.equal(reads,3);
  assert.deepEqual(results,[['retry']]);
});
