// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';

import {
  createInterceptionLifecycle
} from './web-bundle-lifecycle.mjs';

function fixture(t,options={}){
  const debug=new EventEmitter();
  const contents=new EventEmitter();

  const commands=[];
  const failures=[];

  let invalidations=0;
  let lifecycle;

  debug.sendCommand=async(command,parameters)=>{
    commands.push({command,parameters});
  };

  lifecycle=createInterceptionLifecycle({
    debug,
    contents,

    handle:event=>lifecycle.send(
      'Fetch.continueRequest',
      {requestId:event.requestId}
    ),

    onInvalidate(){
      invalidations++;
    },

    onFatal(reason){
      failures.push(reason);
    },

    ...options
  });

  t.after(()=>lifecycle.close());

  return {
    debug,
    contents,
    lifecycle,
    commands,
    failures,
    invalidations:()=>invalidations
  };
}

test('successful requests settle once and release admission',async t=>{
  const f=fixture(t);

  assert.equal(
    await f.lifecycle.dispatch({
      requestId:'one'
    }),
    true
  );

  assert.equal(f.commands.length,1);
  assert.equal(f.lifecycle.snapshot().pending,0);
  assert.equal(f.lifecycle.snapshot().state,'active');
});

test('unexpected debugger detachment invalidates the renderer once',t=>{
  const f=fixture(t);

  f.debug.emit('detach');
  f.debug.emit('detach');

  assert.deepEqual(
    f.failures,
    ['debugger-detached']
  );

  assert.equal(f.invalidations(),1);
  assert.equal(f.lifecycle.snapshot().state,'failed');
});

test('renderer crash invalidates interception',t=>{
  const f=fixture(t);

  f.contents.emit('render-process-gone');

  assert.deepEqual(
    f.failures,
    ['renderer-process-gone']
  );
});

test('renderer destruction invalidates interception',t=>{
  const f=fixture(t);

  f.contents.emit('destroyed');

  assert.deepEqual(
    f.failures,
    ['renderer-destroyed']
  );
});

test('normal shutdown removes lifecycle listeners',t=>{
  const f=fixture(t);

  f.lifecycle.close();
  f.debug.emit('detach');
  f.contents.emit('destroyed');

  assert.equal(f.invalidations(),1);
  assert.deepEqual(f.failures,[]);
  assert.equal(f.lifecycle.snapshot().state,'closed');

  assert.equal(
    f.debug.listenerCount('detach'),
    0
  );
});

test('unsettled request fails the lifecycle',async t=>{
  const f=fixture(t,{
    handle:async()=>{}
  });

  assert.equal(
    await f.lifecycle.dispatch({
      requestId:'one'
    }),
    false
  );

  assert.deepEqual(
    f.failures,
    ['request-not-settled']
  );
});

test('handler exception fails without automatic network retry',async t=>{
  const f=fixture(t,{
    async handle(){
      throw new Error('Fixture failure');
    }
  });

  await f.lifecycle.dispatch({
    requestId:'one'
  });

  assert.deepEqual(
    f.failures,
    ['interception-handler-failed']
  );

  assert.equal(f.commands.length,0);
});

test('failed terminal acknowledgement is never retried',async t=>{
  const f=fixture(t);

  f.debug.sendCommand=async()=>{
    f.commands.push('attempt');

    throw new Error('Acknowledgement lost');
  };

  await f.lifecycle.dispatch({
    requestId:'one'
  });

  assert.equal(f.commands.length,1);
  assert.equal(f.lifecycle.snapshot().state,'failed');
});

test('duplicate terminal response cannot reach Chromium',async t=>{
  let f;

  f=fixture(t,{
    async handle(event){
      const params={
        requestId:event.requestId
      };

      await f.lifecycle.send(
        'Fetch.continueRequest',
        params
      );

      await f.lifecycle.send(
        'Fetch.fulfillRequest',
        params
      );
    }
  });

  await f.lifecycle.dispatch({
    requestId:'one'
  });

  assert.equal(f.commands.length,1);
  assert.equal(f.lifecycle.snapshot().state,'failed');
});

test('pending requests cannot respond after invalidation',async t=>{
  let release;
  let f;

  const gate=new Promise(resolve=>{
    release=resolve;
  });

  f=fixture(t,{
    async handle(event){
      await gate;

      await f.lifecycle.send(
        'Fetch.continueRequest',
        {requestId:event.requestId}
      );
    }
  });

  const pending=f.lifecycle.dispatch({
    requestId:'one'
  });

  f.debug.emit('detach');

  release();

  assert.equal(await pending,false);
  assert.equal(f.commands.length,0);
  assert.equal(f.lifecycle.snapshot().pending,0);
});

test('duplicate outstanding request identity fails closed',async t=>{
  let release;

  const gate=new Promise(resolve=>{
    release=resolve;
  });

  const f=fixture(t,{
    handle:()=>gate
  });

  const first=f.lifecycle.dispatch({
    requestId:'one'
  });

  await f.lifecycle.dispatch({
    requestId:'one'
  });

  release();

  await first;

  assert.deepEqual(
    f.failures,
    ['invalid-or-duplicate-request']
  );
});

test('capacity exhaustion invalidates outstanding requests',async t=>{
  let release;

  const gate=new Promise(resolve=>{
    release=resolve;
  });

  const f=fixture(t,{
    maxPending:1,
    handle:()=>gate
  });

  const first=f.lifecycle.dispatch({
    requestId:'one'
  });

  await f.lifecycle.dispatch({
    requestId:'two'
  });

  release();

  await first;

  assert.deepEqual(
    f.failures,
    ['interception-capacity-exceeded']
  );
});

test('outstanding request timeout invalidates the lifecycle',async t=>{
  let release;

  const gate=new Promise(resolve=>{
    release=resolve;
  });

  const f=fixture(t,{
    timeoutMs:10,

    handle:()=>gate,

    onFatal(){
      release();
    }
  });

  const result=await f.lifecycle.dispatch({
    requestId:'one'
  });

  assert.equal(result,false);

  assert.equal(
    f.lifecycle.snapshot().reason,
    'interception-timeout'
  );
});

test('shutdown cannot abandon outstanding requests silently',async t=>{
  let release;

  const gate=new Promise(resolve=>{
    release=resolve;
  });

  const f=fixture(t,{
    handle:()=>gate
  });

  const pending=f.lifecycle.dispatch({
    requestId:'one'
  });

  f.lifecycle.close();

  release();

  await pending;

  assert.deepEqual(
    f.failures,
    ['shutdown-with-pending-requests']
  );
});
