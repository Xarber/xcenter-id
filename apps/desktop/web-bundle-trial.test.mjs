// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';

import {
  startDashboardWithTrial
} from './web-bundle-trial.mjs';

const incoming={
  digest:'a'.repeat(64)
};

const previous={
  digest:'b'.repeat(64)
};

function fixture(){
  const events=[];
  const windows=[];

  let current=null;
  let quitting=false;
  let healthy=true;
  let currentHealth=true;
  let failConfirmation=false;
  let fallbackAvailable=true;
  let failInstall=false;
  let confirmCount=0;
  let rejectCount=0;

  const runtime={
    async confirmTrial(digest,{assertHealthy}){
      events.push('confirm');

      assert.equal(digest,incoming.digest);

      if(failConfirmation||!assertHealthy())
        throw new Error('Confirmation refused');

      confirmCount++;

      return {
        mode:'local',
        trial:false,
        backendVerified:true,
        candidate:incoming
      };
    },

    async rejectTrial(digest){
      events.push('reject');

      assert.equal(digest,incoming.digest);

      rejectCount++;

      return fallbackAvailable
        ?{
          mode:'local',
          trial:false,
          backendVerified:true,
          candidate:previous
        }
        :{
          mode:'hosted',
          trial:false,
          backendVerified:false
        };
    }
  };

  function createWindow(options){
    const target=new EventEmitter();

    target.destroyed=false;
    target.options=options;
    target.webContents={};

    target.isDestroyed=()=>target.destroyed;

    target.destroy=()=>{
      if(target.destroyed)return;

      target.destroyed=true;

      events.push('destroy');

      if(current===target)
        current=null;
    };

    target.show=()=>{
      events.push('show');

      target.emit('show');
    };

    target.loadURL=async value=>{
      events.push('load:'+value);
    };

    events.push(
      options.deferLoad
        ?'create-local'
        :'create-hosted'
    );

    windows.push(target);
    current=target;

    return target;
  }

  const options={
    prepared:{
      candidate:incoming,
      trial:true,
      runtime
    },

    url:'https://id.xcenter.it/',
    hidden:false,
    createWindow,

    async install({candidate}){
      events.push(
        candidate===incoming
          ?'install-trial'
          :'install-baseline'
      );

      if(candidate===incoming&&failInstall)
        throw new Error('Installation refused');

      return {
        digest:candidate.digest
      };
    },

    isQuitting:()=>quitting,

    canReplace:target=>
      !current||current===target,

    onRecoveryState(active){
      events.push('recovery:'+active);
    },

    async waitForHealth(){
      events.push('health');

      return healthy
        ?{digest:incoming.digest}
        :null;
    },

    healthIsCurrent(){
      return currentHealth;
    }
  };

  return {
    options,
    events,
    windows,

    run(){
      return startDashboardWithTrial(options);
    },

    counts(){
      return {
        confirmCount,
        rejectCount
      };
    },

    unhealthy(){
      healthy=false;
    },

    stale(){
      currentHealth=false;
    },

    backendChanged(){
      failConfirmation=true;
    },

    noFallback(){
      fallbackAvailable=false;
    },

    failInstall(){
      failInstall=true;
    },

    quit(){
      quitting=true;
    }
  };
}

test('healthy trial is confirmed before window display',async()=>{
  const f=fixture();

  const target=await f.run();

  assert.equal(target,f.windows[0]);
  assert.equal(f.windows.length,1);

  assert.deepEqual(f.counts(),{
    confirmCount:1,
    rejectCount:0
  });

  assert.ok(
    f.events.indexOf('health')<
    f.events.indexOf('confirm')
  );

  assert.ok(
    f.events.indexOf('confirm')<
    f.events.indexOf('show')
  );
});

test('unhealthy trial is destroyed before rejection and baseline startup',async()=>{
  const f=fixture();

  f.unhealthy();

  const target=await f.run();

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);
  assert.equal(target,f.windows[1]);

  assert.deepEqual(f.counts(),{
    confirmCount:0,
    rejectCount:1
  });

  assert.ok(
    f.events.indexOf('destroy')<
    f.events.indexOf('reject')
  );

  assert.ok(
    f.events.indexOf('reject')<
    f.events.indexOf('install-baseline')
  );

  assert.equal(
    f.events.includes('create-hosted'),
    false
  );
});

test('stale health cannot confirm a trial',async()=>{
  const f=fixture();

  f.stale();

  await f.run();

  assert.equal(f.counts().confirmCount,0);
  assert.equal(f.counts().rejectCount,1);
});

test('backend confirmation failure restores verified fallback',async()=>{
  const f=fixture();

  f.backendChanged();

  await f.run();

  assert.equal(f.counts().confirmCount,0);
  assert.equal(f.counts().rejectCount,1);
  assert.ok(f.events.includes('install-baseline'));
});

test('failed installation rejects pending trial',async()=>{
  const f=fixture();

  f.failInstall();

  await f.run();

  assert.equal(f.counts().rejectCount,1);
  assert.equal(f.windows[0].destroyed,true);
  assert.ok(f.events.includes('install-baseline'));
});

test('unavailable compatible baseline falls back to hosted',async()=>{
  const f=fixture();

  f.unhealthy();
  f.noFallback();

  await f.run();

  assert.equal(f.windows.length,2);

  assert.ok(f.events.includes('create-hosted'));

  assert.equal(
    f.events.includes('install-baseline'),
    false
  );
});

test('shutdown during health assessment does not start fallback window',async()=>{
  const f=fixture();

  f.options.waitForHealth=async()=>{
    f.quit();

    return null;
  };

  await f.run();

  assert.equal(f.windows.length,1);
  assert.equal(f.counts().confirmCount,0);
  assert.equal(f.counts().rejectCount,1);
});

test('ordinary non-trial startup skips trial confirmation',async()=>{
  const f=fixture();

  f.options.prepared={
    candidate:previous,
    trial:false
  };

  await f.run();

  assert.equal(f.windows.length,1);

  assert.deepEqual(f.counts(),{
    confirmCount:0,
    rejectCount:0
  });

  assert.equal(
    f.events.includes('health'),
    false
  );
});

test('health loss during backend verification prevents confirmation',async()=>{
  const f=fixture();

  f.options.prepared.runtime.confirmTrial=
    async(_digest,{assertHealthy})=>{
      f.stale();

      assert.equal(assertHealthy(),false);

      throw new Error('Document changed');
    };

  await f.run();

  assert.equal(f.counts().rejectCount,1);
  assert.equal(f.windows[0].destroyed,true);
});

test('failure after successful activation uses ordinary hosted recovery',async()=>{
  const f=fixture();

  const original=f.options.install;

  let fail;

  f.options.install=async config=>{
    fail=config.destroy;

    return original(config);
  };

  await f.run();

  fail('fixture-detachment');

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);
  assert.ok(f.events.includes('create-hosted'));
  assert.equal(f.counts().rejectCount,0);
});
