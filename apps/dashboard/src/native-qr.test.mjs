// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {nativeQrFlow} from './native-qr.ts';

const challenge='c'.repeat(43),verifier='v'.repeat(43),request='r'.repeat(43),token='t'.repeat(43);
const display={code:'001428',image:'data:image/png;base64,QQ==',expires:180000};
const ready={state:'ready'},complete={state:'complete',token};
const started={state:'waiting',request,...display};

function fixture(answers){
  const queue=new Set(),calls=[],states=[],tokens=[];
  let time=0;
  const flow=nativeQrFlow({
    now:()=>time,
    proof:async()=>({challenge,verifier}),
    async send(body,signal){
      calls.push({body,signal});
      if(body.action==='cancel')return {state:'canceled'};
      const next=answers.shift();
      if(next instanceof Error)throw next;
      return next;
    },
    update:(state,value)=>states.push({state,value}),
    apply:async value=>{tokens.push(value);},
    schedule(fn,ms){
      const event={fn,time:ms+time};
      queue.add(event);
      return ()=>queue.delete(event);
    }
  });
  async function next(){
    const event=[...queue].sort((a,b)=>a.time-b.time)[0];
    assert.ok(event,'an action must be scheduled');
    queue.delete(event);
    time=event.time;
    event.fn();await tick();
    return time;
  }
  return {flow,calls,states,tokens,queue,next};
}

test('only the foreground app can finish and the UI receives no redeemable proof',async()=>{
  const {flow,next,queue,calls,states,tokens}=fixture([started,new TypeError('network'),{state:'waiting'},ready,complete]);
  await tick();
  assert.deepEqual(states,[{state:'waiting',value:display}]);
  assert.equal(await next(),1700);
  assert.equal(await next(),5900);
  flow.foreground(false);
  assert.equal(queue.size,1,'only expiration runs in background');
  flow.foreground(true);flow.foreground(true);await tick();
  assert.deepEqual(tokens,[token]);
  assert.deepEqual(calls.map(c=>c.body),[
    {action:'start',challenge},
    ...['check','check','check','finish'].map(action=>({action,request,verifier})),
  ]);
  assert.deepEqual(states[1],{state:'finishing',value:undefined});
  assert.equal(queue.size,0);
  flow.close();flow.foreground(true);
  assert.equal(calls.length,5);
});

test('back dismisses a pending poll, cancels once and ignores a late approval',async()=>{
  const pending=Promise.withResolvers();
  const {flow,next,queue,calls,states,tokens}=fixture([started,pending.promise,complete]);
  await tick();await next();
  flow.close();flow.close();
  assert.ok(calls[1].signal.aborted);
  assert.deepEqual(calls[2].body,{action:'cancel',request,verifier});
  pending.resolve(ready);await tick();
  assert.equal(calls.length,3);
  assert.equal(queue.size,0);
  assert.equal(states.length,1);
  assert.deepEqual(tokens,[]);
});

test('a backgrounded device expires without checking or completing',async()=>{
  const {flow,next,queue,calls,states,tokens}=fixture([started,ready,complete]);
  flow.foreground(false);
  await tick();
  assert.equal(await next(),display.expires);
  flow.foreground(true);await tick();
  assert.equal(states.at(-1).state,'expired');
  assert.equal(queue.size,0);
  assert.deepEqual(calls.map(c=>c.body.action),['start','cancel']);
  assert.deepEqual(tokens,[]);
});

test('a stalled transport releases the sign-in screen and never retries a redemption',async()=>{
  for(const finishing of [false,true]){
    const stall=Promise.withResolvers();
    const {next,calls,queue,states,tokens}=fixture(finishing?[started,ready,stall.promise]:[stall.promise]);
    await tick();
    if(finishing)await next();
    assert.equal(await next(),finishing?16700:15000);
    assert.ok(calls.at(-1).signal.aborted);
    stall.resolve(finishing?complete:started);await tick();
    assert.equal(states.at(-1).state,'failed');
    assert.deepEqual(tokens,[]);
    assert.equal(queue.size,0);
  }
});

test('denial, tampered displays and invalid or expired responses cannot select an account',async()=>{
  for(const [answers,expected] of [
    [[started,{state:'denied'}],'denied'],
    [[started,{state:'expired'}],'expired'],
    [[started,ready,{state:'complete',token:'bad'}],'expired'],
    [[{...started,expires:0}],'expired'],
    [[{...started,code:'12345'}],'failed'],
    [[{...started,image:'https://example.test/qr'}],'failed'],
    [[{...started,request:'bad'}],'failed'],
    [[started,complete],'failed'],
    [[null],'failed'],
  ]){
    const {next,queue,states,tokens}=fixture(answers);
    await tick();if(queue.size)await next();
    assert.equal(states.at(-1).state,expected);
    assert.equal(queue.size,0);
    assert.deepEqual(tokens,[]);
  }
});
