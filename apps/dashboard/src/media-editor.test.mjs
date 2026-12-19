import assert from 'node:assert/strict';
import test from 'node:test';
import {applyAspectPreset,clampCrop,clampTrimRange,presetRatio,updateCropByHandle,updateTrimHandle} from './media-editor.ts';
import {encodeWav,isLibraryKind,libraryAccept,libraryLabel} from './media-library.ts';
import {setAccountLanguage} from './account-locale.ts';

test('crop gestures clamp bounds, preserve minimum size, and respect aspect presets', () => {
  const initial = {x: 0.2, y: 0.2, width: 0.5, height: 0.5};
  assert.deepEqual(updateCropByHandle(initial, 'move', 0.6, -0.5), {x: 0.5, y: 0, width: 0.5, height: 0.5});
  assert.deepEqual(updateCropByHandle(initial, 'nw', -0.5, -0.5), {x: 0, y: 0, width: 0.7, height: 0.7});
  const shrunk = updateCropByHandle(initial, 'se', -0.9, -0.9);
  assert.equal(shrunk.width, 0.05);
  assert.equal(shrunk.height, 0.05);
  assert.equal(shrunk.x, 0.2);
  assert.equal(shrunk.y, 0.2);

  const squareRatio = presetRatio('1:1', 16 / 9);
  assert.ok(squareRatio !== null && Math.abs(squareRatio - 9 / 16) < 0.001);
  const square = applyAspectPreset(initial, squareRatio);
  assert.ok(Math.abs(square.width / square.height - squareRatio) < 0.001);
  const resizedSquare = updateCropByHandle(square, 'se', 0.1, 0.02, squareRatio);
  assert.ok(Math.abs(resizedSquare.width / resizedSquare.height - squareRatio) < 0.002);
  assert.ok(resizedSquare.x + resizedSquare.width <= 1.0001);
  assert.ok(resizedSquare.y + resizedSquare.height <= 1.0001);

  assert.deepEqual(clampCrop({x: -1, y: 2, width: 0, height: 4}), {x: 0, y: 0, width: 0.05, height: 1});
  assert.deepEqual(clampCrop({x: -1, y: 2, width: 0, height: -1}), {x: 0, y: 0.95, width: 0.05, height: 0.05});
});

test('trim handles enforce valid segments and move the playhead within bounds', () => {
  const initial = clampTrimRange({start: 1, end: 5}, 10);
  assert.deepEqual(initial, {start: 1, end: 5});

  const movedStart = updateTrimHandle(initial, 'start', 6, 10, 2);
  assert.deepEqual(movedStart.range, {start: 4.9, end: 5});
  assert.equal(movedStart.playhead, 4.9);

  const movedEnd = updateTrimHandle(initial, 'end', -6, 10, 2);
  assert.deepEqual(movedEnd.range, {start: 1, end: 1.1});
  assert.equal(movedEnd.playhead, 1.1);

  const scrubbed = updateTrimHandle(initial, 'playhead', 8, 10, 2);
  assert.equal(scrubbed.playhead, 5);
  assert.deepEqual(scrubbed.range, initial);
});

test('library metadata and WAV voice encoder produce valid headers and labels', () => {
  const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1]), 16000);
  assert.equal(Buffer.from(wav.subarray(0, 4)).toString('ascii'), 'RIFF');
  assert.equal(Buffer.from(wav.subarray(8, 12)).toString('ascii'), 'WAVE');
  assert.equal(wav.length, 44 + 8);
  assert.equal(isLibraryKind('library'), true);
  assert.equal(isLibraryKind('recordings'), true);
  assert.equal(isLibraryKind('regular'), false);
  // Library names follow the account language; pin it so the machine locale doesn't matter.
  setAccountLanguage('en');
  assert.equal(libraryLabel('music'), 'Music library');
  setAccountLanguage('it');
  assert.equal(libraryLabel('music'), 'Libreria musicale');
  setAccountLanguage('system');
  assert.equal(libraryAccept('library'), undefined);
  assert.match(libraryAccept('pdfs') ?? '', /application\/pdf/);
});
