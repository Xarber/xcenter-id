// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileActions,friendBatch,shareCandidates} from './file-toolbar.ts';
test('offline menus offer only a queued upload to a known ordinary location',()=>{
  const flags=fileActions(true,true,[{}],2);
  assert.deepEqual(flags,{canSelect:false,all:false,upload:true,download:false,share:false,keep:false,move:false,delete:false});
  assert.equal(fileActions(true,false,[],0).upload,false);
  assert.equal(fileActions(false,true,[],0).canSelect,false);
});
test('mixed, hidden and secure entries retain their restrictions in selection mode',()=>{
  const folder=fileActions(false,true,[{}, {folder:true}],2);
  assert.equal(folder.all,true);
  assert.equal(folder.delete,true);
  assert.equal(folder.move,true);
  for(const op of ['download','share','keep'])assert.equal(folder[op],false);
  for(const flag of ['hidden','secure']){
    const state=fileActions(false,true,[{folder:true,[flag]:true}],2);
    assert.equal(state.delete,false);
    assert.equal(state.move,false);
    assert.equal(state.all,false);
  }
  const inside=fileActions(false,false,[{}],1);
  assert.equal(inside.share,false);
  assert.equal(inside.keep,false);
  assert.equal(inside.download,true);
  assert.equal(inside.upload,true);
  const normal=fileActions(false,true,[{},{}],2);
  assert.ok(Object.values(normal).every(Boolean));
});
test('share recipients match before paging and stop after one lookahead',()=>{
  let reads=0;
  const rows=Array.from({length:2000},(_,i)=>({id:i,get username(){reads++;return 'Garden.'+i;}}));
  const page=shareCandidates(rows,'gard',friendBatch);
  assert.equal(reads,friendBatch+1);
  assert.equal(page.matches.length,friendBatch);
  assert.equal(page.more,true);
  const result=shareCandidates(rows,'  @GARDEN.1999 ',friendBatch);
  assert.deepEqual(result,{matches:[rows.at(-1)],more:false});
  assert.equal(shareCandidates(rows.slice(0,friendBatch),'',friendBatch).more,false);
  assert.deepEqual(shareCandidates(rows,'absent',friendBatch),{matches:[],more:false});
});
