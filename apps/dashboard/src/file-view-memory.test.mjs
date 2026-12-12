import assert from 'node:assert/strict';
import test from 'node:test';
import {FileViewMemory} from './file-view-memory.ts';

test('folder presentation state is independent and can be discarded on protection or account changes',()=>{
  const memory=new FileViewMemory();
  memory.update(null,{scroll:20});
  memory.update('regular',{scroll:260});
  memory.update('regular',{favoritesOnly:true});
  assert.deepEqual(memory.get('regular'),{scroll:260,favoritesOnly:true});
  assert.equal(memory.get(null).scroll,20);
  memory.discard('regular');
  assert.equal(memory.get('regular'),undefined);
  memory.clear();
  assert.equal(memory.get(null),undefined);
});

test('folder presentation memory retains a bounded recent history',()=>{
  const memory=new FileViewMemory();
  for(let index=0;index<=32;index++)memory.update(String(index),{scroll:index});
  assert.equal(memory.get('0'),undefined);
  assert.equal(memory.get('32').scroll,32);
});

test('draft recovery requires the fresh baseline and drops private folder state',()=>{
  const memory=new FileViewMemory();
  memory.writeDraft('ordinary','file','before','edited');
  assert.equal(memory.lastDraft('ordinary'),'file');
  assert.deepEqual(memory.restoreDraft('ordinary','file','before'),{text:'edited'});
  assert.deepEqual(memory.restoreDraft('ordinary','file','changed'),{conflict:true});
  assert.equal(memory.restoreDraft('ordinary','file','before'),undefined);
  memory.writeDraft('ordinary','file','before','edited again');
  memory.discard('ordinary');
  assert.equal(memory.lastDraft('ordinary'),undefined);
});
