// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {saveThroughOutage} from './native-save-fallback.ts';

const id='0f8fad5b-d9cb-469f-a165-70867728950e',path='files/'+id;
const edit={text:'Keep my changes.',baseSha256:'8'.repeat(64)};
const call=[path,edit,'PATCH'];
const failure=status=>status?Object.assign(new Error('http'),{status}):new TypeError('no response');
test('a mid-save outage queues exactly one verified edit before changing views',async()=>{
  for(const status of [0,502,503,504]){
    const events=[];
    const save=saveThroughOutage(async()=>{events.push('remote');throw failure(status);},
      async(...args)=>{assert.deepEqual(args.slice(0,3),call);events.push('saved');return {queued:true};},
      file=>file===id?edit.baseSha256:undefined,async()=>events.push('offline'));
    assert.equal((await save(...call)).queued,true);
    assert.deepEqual(events,['remote','saved','offline']);
  }
});
test('a stale, protected, detached or unapproved edit cannot fall back to local success',async()=>{
  const reject=async(status,args=call,digest=edit.baseSha256)=>{
    const error=failure(status);
    await assert.rejects(saveThroughOutage(async()=>{throw error;},assert.fail,()=>digest,assert.fail)(...args),e=>e===error);
  };
  for(const status of [400,401,403,404,409,422,429,500])await reject(status);
  await reject(0,call,null);
  await reject(0,call,'b'.repeat(64));
  await reject(0,[...call,AbortSignal.abort()]);
  for(const args of [[path,edit,'DELETE'],[path,{text:'x'},'PATCH'],['files/secure',edit,'PATCH'],[path,{...edit,name:'x'},'PATCH']])
    await reject(0,args);
  const remote=async()=>{throw failure();};
  await assert.rejects(saveThroughOutage(remote,undefined,assert.fail,assert.fail)(...call),TypeError);
  await assert.rejects(saveThroughOutage(remote,async()=>{throw Error('expired');},()=>edit.baseSha256,assert.fail)(...call),/expired/);
  assert.equal(await saveThroughOutage(async()=>true,assert.fail,assert.fail,assert.fail)(...call),true);
});
