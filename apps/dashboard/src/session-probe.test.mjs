// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionProbe} from './session-probe.ts';

test('only explicit session denial invalidates cached access',async()=>{
  const revoked=[];
  for(const status of [401,403,502,503,504,429]){
    const failure=Object.assign(new Error('synthetic'),{status});
    await assert.rejects(sessionProbe(async()=>{throw failure;},async()=>revoked.push(status)),e=>e===failure);
  }
  assert.deepEqual(revoked,[401,403]);
  assert.equal(await sessionProbe(async()=>true,async()=>assert.fail()),true);
});
test('a stalled or cancelled session check cannot block or invalidate the current session',async()=>{
  const invalidate=async()=>assert.fail();
  await assert.rejects(sessionProbe(()=>new Promise(()=>{}),invalidate,undefined,5),{name:'AbortError'});
  const c=new AbortController();
  const request=sessionProbe(signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>{
    reject(Object.assign(new Error('old session'),{status:401}));
  })),invalidate,c.signal);
  c.abort();
  await assert.rejects(request,{name:'AbortError'});
  await assert.rejects(sessionProbe(()=>assert.fail(),invalidate,c.signal),{name:'AbortError'});
});
