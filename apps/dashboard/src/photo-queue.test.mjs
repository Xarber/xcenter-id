import test from 'node:test';
import assert from 'node:assert/strict';
import {viewerQueue,visibleFiles} from './photo-queue.ts';
const files=[{id:'one',favorite:true},{id:'two'},{id:'three',favorite:true}];
const local=file=>file.id!=='two';
test('ordinary bulk selection is independent of the standalone preview',()=>{
  assert.deepEqual(visibleFiles(files,false,true),files);
  assert.deepEqual(viewerQueue(files,false,null,false,local),[]);
  assert.deepEqual(viewerQueue(files,false,'three',false,local),[files[2]]);
});
test('offline paging skips unavailable slides without opening another item on expiry',()=>{
  const favorites=[files[0],files[2]];
  assert.deepEqual(visibleFiles(files,true,true),favorites);
  assert.deepEqual(viewerQueue(files,true,'one',true,local),favorites);
  assert.deepEqual(viewerQueue(files,true,'two',true,local),[]);
  assert.deepEqual(viewerQueue(files,true,'one',false,local),files);
});
