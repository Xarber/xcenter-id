// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoTileEdge,previewWindow} from './preview-window.ts';

test('a large album only refreshes nearby thumbnails while scrolling, jumping and rotating',()=>{
  const window=previewWindow(),visible=new Set();
  let calls=0;
  const release=Array.from({length:4000},(_,i)=>window.watch(Math.floor(i/4)*96,93,near=>{
    calls++;
    if(near)visible.add(i);else visible.delete(i);
  }));
  assert.equal(visible.size,0);
  calls=0;
  window.show(200,812);
  assert.ok(visible.size>=28&&visible.size<=48);
  assert.ok(visible.has(0));
  calls=0;
  window.show(192,812);
  assert.equal(calls,0);
  window.show(-95188,812);
  assert.ok(visible.has(3999));
  assert.ok(!visible.has(0));
  assert.ok(calls<96);
  window.show(-95188,320);
  assert.ok(!visible.has(3999));
  calls=0;
  release.forEach(stop=>stop());
  window.show(0,812);
  assert.equal(calls,0);
});

test('rows spanning multiple bands retain one subscription and react to layout changes',()=>{
  const window=previewWindow(),history=[];
  window.show(0,400);
  const stop=window.watch(880,640,value=>history.push(value));
  for (const y of [-700,-760,-1320,-1530,-2020])window.show(y,400);
  assert.deepEqual(history,[false,true,false]);
  stop();
  window.show(60,400);
  const again=window.watch(10,48,value=>history.push(value));
  window.show(60,0);
  window.show(NaN,100);
  assert.deepEqual(history,[false,true,false,true]);
  window.show(1200,400);
  assert.equal(history.at(-1),false);
  again();
});

test('thumbnail squares fit their row before any preview image resolves',()=>{
  assert.equal(photoTileEdge(0,true),72);
  for(const [width,compact,columns] of [[167,true,3],[250,true,4],[332,true,4],[590,false,5],[818,false,7]]){
    const edge=photoTileEdge(width,compact);
    assert.ok(edge>=44);
    const reserved=columns*edge+(columns-1)*3;
    assert.ok(reserved<=width&&width-reserved<columns);
  }
});
