// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {project,cameraFor,onScreen,spreadPins,translate,zoomCamera,visibleTiles} from './item-map-model.ts';
const point=(latitude,longitude)=>({latitude,longitude});
test('fit by shortest arc, including poles and the date line',()=>{
  const points=[point(12,179.75),point(12,-179.75)];
  const c=cameraFor(points,360,360);
  assert.ok(c.zoom>=8);
  for(const p of points){
    const pin=onScreen(p,c,360,360);
    assert.ok(pin.left>50&&pin.left<310);
    assert.equal(pin.top,180);
  }
  assert.equal(project(point(90,180)).y,0);
  assert.equal(project(point(-90,-180)).y,1);
  assert.deepEqual(project(point(0,180)),project(point(0,-180)));
  assert.equal(cameraFor([],0,0).zoom,1);
});
test('move and zoom keep the selected point anchored, and use only visible legal tiles',()=>{
  const item=point(45,12);
  const c=cameraFor([item],600,360);
  const moved=translate(c,80,40);
  assert.deepEqual(onScreen(item,moved,600,360),{left:380,top:220});
  assert.deepEqual(onScreen(item,zoomCamera(moved,1,80,40),600,360),{left:380,top:220});
  for(const pos of [c,zoomCamera(c,999),zoomCamera(c,-999),translate(c,1e9,1e8)]){
    assert.ok(pos.zoom>=0&&pos.zoom<=19);
    const tiles=visibleTiles(pos,600,360);
    assert.ok(tiles.length>0&&tiles.length<=12);
    for(const {left,top,path} of tiles){
      const [z,x,y]=path.slice(0,-4).split('/').map(Number);
      assert.ok(x>=0&&x<2**z&&y>=0&&y<2**z);
      assert.ok(left<600&&left+256>0&&top<360&&top+256>0);
    }
  }
});

test('coincident items keep unique hit targets without altering their locations',()=>{
  const keys={...point(42,1),id:'keys'},bag={...point(42,1),id:'bag'},bike={...point(45,2),id:'bike'};
  const pins=spreadPins([keys,bag,bike],pin=>pin.latitude+','+pin.longitude);
  assert.deepEqual(pins,[{...keys,offsetX:25,offsetY:0},{...bag,offsetX:-25,offsetY:0},{...bike,offsetX:0,offsetY:0}]);
  assert.equal('offsetX' in keys,false);
  const crowd=spreadPins(Array.from({length:100},()=>keys),()=>'*');
  assert.ok(crowd.every(p=>Math.max(Math.abs(p.offsetX),Math.abs(p.offsetY))<=96));
});
