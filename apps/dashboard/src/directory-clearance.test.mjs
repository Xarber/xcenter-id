// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {directoryShift,editorShift} from './directory-clearance.ts';

test('notes clear the keyboard with a gap and stay put after reopening',()=>{
  assert.equal(editorShift(184,538,618,90),182);
  assert.equal(editorShift(184,538,365,90),0);
  assert.equal(editorShift(184,538,511,90),75);
  assert.equal(editorShift(184,538,436,90),0);
});

test('after rotation reveal content hidden above the title without scrolling through a tall field',()=>{
  assert.equal(editorShift(44,183,10,90),-46);
  assert.equal(editorShift(44,183,56,90),0);
  assert.equal(editorShift(0,691-336,1246-918,92),77);
  assert.equal(editorShift(0,358-219,764-779,92),-27);
  assert.equal(editorShift(0,358-219,791-779,92),0);
  assert.equal(editorShift(44,142,40,90),-8);
  assert.equal(editorShift(44,130,38,100),0);
  assert.equal(editorShift(44,130,98,100),54);
  assert.equal(editorShift(44,44,10,90),0);
  assert.equal(editorShift(44,183,NaN,90),0);
});

test('docked keyboard keeps actions on tall screens and fits the label in landscape',()=>{
  assert.equal(directoryShift(355,328,92),133);
  assert.equal(directoryShift(355,195,92),0);
  assert.equal(directoryShift(355,195,154),62);
  assert.equal(directoryShift(139,-15,92),-47);
  assert.equal(directoryShift(139,32,92),0);
  assert.equal(directoryShift(99,-13,92),-16.5);
  assert.equal(directoryShift(82,-6,92),0);
});
