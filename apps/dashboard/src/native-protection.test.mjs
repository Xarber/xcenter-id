// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openProtectedScreen} from './native-protection.ts';

function fixture(overrides={}){
  const events=[],run=new AbortController(),proof='A'.repeat(43);
  const event=(name,value)=>{events.push(name);if(overrides.abort===name)run.abort();return value;};
  const host={supported:()=>!overrides.unavailable,
    challenge:async()=>event('challenge',overrides.proof??proof),
    present:async(...args)=>{assert.deepEqual(args,[]);return event('screen',!overrides.fail);},
    lock:()=>events.push('lock')};
  run.signal.addEventListener('abort',host.lock);
  const request=async(path,data)=>{
    if(path==='session/access'){assert.equal(data,undefined);return event('session',{confirmed:overrides.recent});}
    assert.equal(path,'protected-vault/bind');
    assert.deepEqual(data,{challenge:proof});return event('bind',{ok:!overrides.denied});
  };
  return {events,open:()=>openProtectedScreen(host,request,async()=>event('confirm',!overrides.cancel),run.signal)};
}

test('the holder generates the public challenge after confirmation and the screen receives no arguments',async()=>{
  for(const recent of [true,false]){
    const f=fixture({recent});
    assert.equal(await f.open(),true);
    assert.deepEqual(f.events,['session',...(recent?[]:['confirm']),'challenge','bind','screen']);
  }
});
test('no hardware or no consent means no challenge',async()=>{
  for(const options of [{unavailable:true},{cancel:true}]){
    const f=fixture(options);assert.equal(await f.open(),false);
    assert.equal(f.events.includes('challenge'),false);
  }
});
test('navigation or account change cancels all remaining steps',async()=>{
  for(const abort of ['session','confirm','challenge','bind','screen']){
    const f=fixture({abort});assert.equal(await f.open(),false);assert.equal(f.events.at(-1),'lock');
  }
});
test('bad handoff locks the native host and cannot turn an error into a successful unlock',async()=>{
  for(const options of [{denied:true},{fail:true},{proof:'broken'}]){
    const f=fixture(options);await assert.rejects(f.open());assert.equal(f.events.at(-1),'lock');
    if(!options.fail)assert.ok(!f.events.includes('screen'));
    if(options.proof)assert.ok(!f.events.includes('bind'));
  }
});
