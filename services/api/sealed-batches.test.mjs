// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sealedBatches} from './sealed-batches.mjs';

test('sealed batches enforce owner binding, independent reads, age, size, LRU and shutdown',()=>{
  let now=0;
  const store=sealedBatches('test',{maxEntries:2,now:()=>now});
  const save=slot=>store.save('alice',slot,[{name:slot}]);
  const read=slot=>store.read('alice',slot)?.[0].name;
  assert.equal(store.closed,false);
  save('one');save('two');
  store.read('alice','one')[0].name='changed';
  save('three');
  assert.equal(read('one'),'one');
  assert.equal(read('two'),undefined);
  assert.equal(store.read('bob','three'),undefined);
  assert.equal(read('three'),undefined);
  now=30_000;
  assert.equal(read('one'),undefined);
  store.save('alice','large','x'.repeat(256*1024));
  assert.equal(store.read('alice','large'),undefined);
  save('last');
  store.close();save('after');
  assert.ok(store.closed);
  assert.equal(read('last'),undefined);
  assert.equal(read('after'),undefined);
});

test('ciphertext budget includes non-ASCII labels and repeated replacements',()=>{
  const store=sealedBatches('test',{maxBytes:600});
  for(const key of ['a','b','b','c'])store.save('owner',key,'é'.repeat(50));
  assert.equal(store.read('owner','a'),undefined);
  for(const key of ['b','c'])assert.equal(store.read('owner',key),'é'.repeat(50));
  store.close();
});
