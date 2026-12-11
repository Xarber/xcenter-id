import assert from 'node:assert/strict';
import test from 'node:test';
import { playbackStep, shufflePlaybackQueue } from './audio-queue.ts';

test('shuffle preserves the current track and every authorized queue entry', () => {
  const tracks = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const shuffled = shufflePlaybackQueue(tracks, 'c', () => 0);
  assert.deepEqual(shuffled.map(track => track.id), ['c', 'b', 'd', 'a']);
  assert.deepEqual(tracks.map(track => track.id), ['a', 'b', 'c', 'd']);
});

test('repeat modes distinguish automatic advancement from manual skipping', () => {
  assert.equal(playbackStep(1, 2, 1, 'none', true), null);
  assert.equal(playbackStep(1, 2, 1, 'all', true), 0);
  assert.equal(playbackStep(0, 2, -1, 'all', false), 1);
  assert.equal(playbackStep(0, 2, 1, 'single', true), 0);
  assert.equal(playbackStep(0, 2, 1, 'single', false), 1);
  assert.equal(playbackStep(-1, 0, 1, 'all', true), null);
});
