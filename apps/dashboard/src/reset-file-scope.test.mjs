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
