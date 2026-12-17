// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {shadeMaterial} from './model-material.ts';

test('unlit colors preserve linear RGB and ignore illumination',()=>{
  const surface={unlit:true,metal:1,rough:0,emissive:[1,1,1]};
  assert.deepEqual(shadeMaterial([.5,0,1,.4],surface,[0,0,0],0),[188,0,255]);
});
test('surface highlights respond to roughness and emission stays in range',()=>{
  const lit={unlit:false,metal:1,rough:0,emissive:[0,0,1]};
  const color=rough=>shadeMaterial([.5,0,.7],{...lit,rough},[.2,.45,1.86],1);
  assert.ok(color(0)[0]>color(1)[0]);
  assert.equal(color(0)[2],255);
  assert.equal(color(1)[1],0);
});
