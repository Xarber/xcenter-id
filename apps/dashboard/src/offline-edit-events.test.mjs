import {test} from 'node:test';
import assert from 'node:assert/strict';
import {offlineEditsSynced,onOfflineEditsSynced} from './offline-edit-events.ts';

test('open viewers hear which offline edits synced until they stop listening',()=>{
  const heard=[];
  const stop=onOfflineEditsSynced(files=>heard.push(files));
  onOfflineEditsSynced(()=>{throw new Error('a broken listener does not stop the others');});
  offlineEditsSynced(['a']);
  stop();
  offlineEditsSynced(['b']);
  assert.deepEqual(heard,[['a']]);
});
