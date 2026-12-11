// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  prepareDashboardSession,
  shouldBlockDashboardWorker,
  prepareLoopbackSessionForTest,
  shouldBlockLoopbackWorkerForTest
} from './web-bundle-session.mjs';

const origin='https://id.xcenter.it';

test('session preparation clears only specified origin storage and HTTP cache',async()=>{
  const operations=[];

  await prepareDashboardSession({
    async clearStorageData(options){
      operations.push([
        'storage',
        options
      ]);
    },

    async clearCache(){
      operations.push(['cache']);
    }
  });

  assert.deepEqual(operations,[
    [
      'storage',
      {
        origin,
        storages:[
          'serviceworkers',
          'cachestorage'
        ]
      }
    ],
    ['cache']
  ]);
});

test('failed storage cleanup prevents completion',async()=>{
  let cacheCleared=false;

  await assert.rejects(
    prepareDashboardSession({
      async clearStorageData(){
        throw new Error('Fixture cleanup failure');
      },

      async clearCache(){
        cacheCleared=true;
      }
    }),
    /Fixture cleanup failure/
  );

  assert.equal(cacheCleared,false);
});

test('failed HTTP cache cleanup prevents completion',async()=>{
  await assert.rejects(
    prepareDashboardSession({
      async clearStorageData(){},

      async clearCache(){
        throw new Error('Fixture cache failure');
      }
    }),
    /Fixture cache failure/
  );
});

test('legacy service worker entry point is blocked',()=>{
  assert.equal(
    shouldBlockDashboardWorker(
      origin+'/service-worker.js'
    ),
    true
  );
});

test('legacy worker cache-busting parameters are also blocked',()=>{
  assert.equal(
    shouldBlockDashboardWorker(
      origin+'/service-worker.js?revision=old'
    ),
    true
  );
});

test('account API and user file paths are not blocked',()=>{
  for(const path of [
    '/account/environment',
    '/account/files',
    '/account/files/service-worker.js',
    '/signin',
    '/interaction/example',
    '/assets/main.js',
    '/_expo/static/js/web/index.js'
  ]){
    assert.equal(
      shouldBlockDashboardWorker(origin+path),
      false
    );
  }
});

test('unrelated origins are not affected',()=>{
  for(const url of [
    'https://example.com/service-worker.js',
    'http://id.xcenter.it/service-worker.js',
    'https://id.xcenter.it.example.com/service-worker.js'
  ]){
    assert.equal(
      shouldBlockDashboardWorker(url),
      false
    );
  }
});

test('invalid request URLs do not become worker matches',()=>{
  for(const url of [
    null,
    undefined,
    '',
    'service-worker.js'
  ]){
    assert.equal(
      shouldBlockDashboardWorker(url),
      false
    );
  }
});

test('loopback preparation rejects external origins',()=>{
  for(const url of [
    origin,
    'http://example.com:1234',
    'http://localhost:1234',
    'http://127.0.0.1',
    'http://127.0.0.1:1234/path'
  ]){
    assert.throws(
      ()=>prepareLoopbackSessionForTest({},url),
      /Invalid loopback fixture origin/
    );
  }
});

test('loopback policy has the same restricted worker behavior',()=>{
  const fixture='http://127.0.0.1:1234';

  assert.equal(
    shouldBlockLoopbackWorkerForTest(
      fixture+'/service-worker.js',
      fixture
    ),
    true
  );

  assert.equal(
    shouldBlockLoopbackWorkerForTest(
      fixture+'/account/environment',
      fixture
    ),
    false
  );
});
