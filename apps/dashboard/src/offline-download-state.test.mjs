import assert from 'node:assert/strict';
import test from 'node:test';
import {offlineDownloadState} from './offline-download-state.ts';

test('a same-size change makes an offline copy stale even before its lease expires',()=>{
  const existing={sha256:'saved',size:10,leaseExpiresAt:200};
  assert.equal(offlineDownloadState(existing,{size:10,sha256:'saved'},100),'downloaded');
  assert.equal(offlineDownloadState(existing,{size:10,sha256:'replaced'},100),'stale');
  assert.equal(offlineDownloadState(existing,{size:5},100),'stale');
  assert.equal(offlineDownloadState(existing,{size:10},200),'expired');
  assert.equal(offlineDownloadState(undefined,{size:10},100),'missing');
});
