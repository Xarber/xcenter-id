import assert from 'node:assert/strict';
import test from 'node:test';

import {
  authorizedPlaybackQueue
} from '../src/audio-queue.ts';

const tracks=Object.freeze([
  Object.freeze({id:'a',favorite:true}),
  Object.freeze({id:'b',favorite:false}),
  Object.freeze({id:'c',favorite:true}),
  Object.freeze({id:'d'}),
  Object.freeze({id:'e',favorite:true})
]);

test('all tracks preserve authorized library order',()=>{
  const queue=authorizedPlaybackQueue(tracks,false);

  assert.deepEqual(
    queue.map(track=>track.id),
    ['a','b','c','d','e']
  );

  assert.notEqual(queue,tracks);
});

test('favorites queue excludes every nonfavorite track',()=>{
  assert.deepEqual(
    authorizedPlaybackQueue(
      tracks,true
    ).map(track=>track.id),
    ['a','c','e']
  );
});

test('empty favorites never expand into the full library',()=>{
  assert.deepEqual(
    authorizedPlaybackQueue(
      [{id:'b',favorite:false},{id:'d'}],
      true
    ),
    []
  );
});

test('missing authorized tracks cannot enter the queue',()=>{
  const authorized=[
    {id:'c',favorite:true},
    {id:'e',favorite:false}
  ];

  assert.deepEqual(
    authorizedPlaybackQueue(
      authorized,true
    ).map(track=>track.id),
    ['c']
  );
});
