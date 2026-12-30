// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createOtaScheduler,otaRecheckMs,otaPreferences,otaRelease} from './native-ota.ts';

function client(){
  const env={at:0,online:'wifi',enabled:true,prefs:otaPreferences(null),status:'current',checks:0,fetches:0,
    now:()=>env.at,active:()=>env.enabled,preferences:()=>env.prefs,network:async()=>env.online,
    async check(){
      env.checks++;
      if(env.status==='error')throw new Error();
      return {isAvailable:env.status==='new',isRollBackToEmbedded:env.status==='rollback'};
    },
    async download(){env.fetches++;return {isNew:env.status==='new',isRollBackToEmbedded:env.status==='rollback'};}};
  return {env,run:createOtaScheduler(env)};
}
test('foreground checks are bounded, deduplicate concurrent callers and allow manual retry',async()=>{
  const {env,run}=client();
  const first=run('automatic');
  assert.equal(first,run('automatic'));
  assert.equal(await first,'current');
  assert.equal(await run('automatic'),'skipped');
  assert.equal(await run('check'),'current');
  env.at+=otaRecheckMs;
  assert.equal(await run('automatic'),'current');
  env.at=0;
  assert.equal(await run('automatic'),'current');
  assert.equal(env.checks,4);
});
test('offline reconnect, network choice and manual download after reading the notes',async()=>{
  const {env,run}=client();
  env.status='new';env.online='offline';
  assert.equal(await run('automatic'),'offline');
  env.online='other';
  assert.equal(await run('automatic'),'available');
  assert.equal(await run('automatic'),'skipped');
  assert.equal(env.fetches,0);
  env.online='wifi';
  assert.equal(await run('automatic'),'pending');
  assert.equal(env.fetches,1);
  env.prefs.automatic=false;
  assert.equal(await run('automatic'),'skipped');
  assert.equal(await run('check'),'available');
  assert.equal(env.fetches,1);
  assert.equal(await run('download'),'pending');
});
test('manual recovery, failure backoff, stopped automatic downloads',async()=>{
  const {env,run}=client();
  env.status='error';
  assert.equal(await run('automatic'),'failed');
  assert.equal(await run('automatic'),'skipped');
  env.status='rollback';env.at+=60000;env.prefs.download=false;
  assert.equal(await run('automatic'),'available');
  assert.equal(env.fetches,0);
  assert.equal(await run('download'),'pending');
  env.enabled=false;
  assert.equal(await run('automatic'),'skipped');
});
test('a change to cellular during a Wi-Fi check stops the download',async()=>{
  const {env,run}=client();
  env.status='new';
  let i=0;
  env.network=async()=>i++?'other':'wifi';
  assert.equal(await run('automatic'),'available');
  assert.equal(env.fetches,0);
});
test('settings and update descriptions use bounded, typed data',()=>{
  assert.deepEqual(otaPreferences('{'),{automatic:true,download:true,wifiOnly:true});
  assert.equal(otaPreferences('{"download":false}').download,false);
  const xcenterRelease={version:'1.2.3',bytes:46,features:[['cloud','Sync','Reconnect']]};
  const read=value=>otaRelease({extra:{xcenterRelease:value}});
  assert.deepEqual(read(xcenterRelease),xcenterRelease);
  for(const entry of [{version:42},{bytes:NaN},{bytes:-1},{features:[]},{features:['bad']},{features:[['x','y','z'.repeat(501)]]}]){
    assert.equal(read({...xcenterRelease,...entry}),null);
  }
  for(const bad of [{},{extra:null},null,1])assert.equal(otaRelease(bad),null);
});
