import test from 'node:test';
import assert from 'node:assert/strict';
import {resetFileScope} from './reset-file-scope.ts';

test('online Files requires positive reset confirmation',async()=>{
  await resetFileScope(async()=>({ok:true}));
  for(const response of [null,{}, {ok:false}]){
    await assert.rejects(resetFileScope(async()=>response),/Missing secure/);
  }
  const denied=Object.assign(new Error('Denied'),{status:403});
  await assert.rejects(resetFileScope(async()=>{throw denied}),error=>error===denied);
});

test('a stalled reset releases the navigation queue',async()=>{
  await assert.rejects(resetFileScope(signal=>new Promise((_,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason));
  }),5),{name:'AbortError'});
});

test('a transport ignoring abort cannot block later navigation',async()=>{
  await assert.rejects(resetFileScope(()=>new Promise(()=>{}),5),{name:'AbortError'});
  await resetFileScope(async()=>({ok:true}));
});

import {resetUnavailable,validOfflineSession} from './reset-file-scope.ts';
test('only unavailable transports can trigger ordinary cached Files',()=>{
  for(const status of [401,403,423,429])assert.equal(resetUnavailable(Object.assign(new Error(),{status})),false);
  assert.equal(resetUnavailable(new Error('Missing secure folder reset confirmation.')),false);
  assert.equal(resetUnavailable(new TypeError('Network request failed')),true);
  assert.equal(resetUnavailable(Object.assign(new Error(),{status:503})),true);
  assert.equal(resetUnavailable(Object.assign(new Error(),{name:'AbortError'})),true);
});
test('a late offline restore requires the original active unexpired session',()=>{
  assert.equal(validOfflineSession('a','a',101,100),true);
  for(const current of ['b',null])assert.equal(validOfflineSession('a',current,101,100),false);
  for(const end of [undefined,99,100,Infinity])assert.equal(validOfflineSession('a','a',end,100),false);
});
