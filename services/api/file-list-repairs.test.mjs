// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileListRepairs,FileListBusy} from './file-list-repairs.mjs';

const yes=()=>true;
function setup(rows,patch={}){
  const groups=[],deferred=[];
  let writing=false;
  const prepare=fileListRepairs({
    index:{needsWork:()=>rows.length>0,missing:()=>rows},
    transaction(work){
      assert.equal(writing,false);
      writing=true;
      groups.push([]);
      try{assert.equal(work(),undefined);}
      finally{writing=false;}
    },
    inline(owner,id,size,folder){
      assert.equal(writing,true);
      groups.at(-1).push([owner,id,size,folder]);
      return id!=='transfer';
    },
    async describe(owner,id,folder){
      assert.equal(writing,false);
      deferred.push([owner,id,folder]);
    },
    mayPersist:yes,...patch
  });
  return {groups,deferred,read:(owner='a',folder=null,allowed=yes,res={})=>prepare(owner,folder,allowed,res)};
}

test('one cold repair per account and folder, with reader limits and no persistent shared result',async()=>{
  const gate=Promise.withResolvers();
  const {groups,read}=setup([{id:'file',size:5}]);
  const active=Array.from({length:64},()=>read('a',null,()=>gate.promise));
  await assert.rejects(read(),FileListBusy);
  await read('a','nested');
  await read('b');
  assert.deepEqual(groups,[[['a','file',5,'nested']],[['b','file',5,null]]]);
  gate.resolve(true);
  await Promise.all(active);
  assert.equal(groups.length,3);
  await read();
  assert.equal(groups.length,4);
});

test('bulk repair limits both bytes and rows, yields between groups and keeps transfers outside transactions',async()=>{
  const rows=Array.from({length:33},(_,id)=>({id,size:1}));
  rows.push({id:'m',size:1048576},{id:'large',size:1048577},{id:'transfer',size:25});
  const {read,groups,deferred}=setup(rows);
  let checks=0;
  await read('z','album',()=>++checks);
  assert.equal(checks,5);
  assert.deepEqual(groups.map(g=>g.length),[32,1,1,1]);
  assert.deepEqual(deferred,[['z','large','album'],['z','transfer','album']]);
  const low=setup(rows.slice(0,2),{mayPersist:()=>false});
  await low.read();
  assert.equal(low.groups.length,0);
  assert.equal(low.deferred.length,2);
});

test('a disconnect, revoked session or failure releases capacity and never poisons later results',async()=>{
  let releases=0;
  const {read,groups}=setup(Array.from({length:50},(_,id)=>({id,size:2})),{reserve:()=>()=>releases++});
  await read('a',null,yes,{destroyed:true});
  let checks=0;
  await read('a',null,()=>++checks===1);
  assert.equal(groups.length,1);
  await assert.rejects(read('a',null,()=>{throw Error('interrupted');}),/interrupted/);
  await read();
  assert.equal(groups.length,3);
  assert.equal(releases,4);
  assert.equal(await setup([],{reserve:()=>null}).read(),undefined);
  await assert.rejects(setup([{id:'a',size:1}],{reserve:()=>null}).read(),FileListBusy);
});
