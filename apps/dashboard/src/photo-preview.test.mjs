import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadPhotoPreview,rememberPhoto} from './photo-preview.ts';
test('thumbnails evict the oldest entry on either limit without disturbing full size views',()=>{
  const tiles=Object.assign(new Map(),{tiles:true});
  const pages=new Map();
  for(let n=0;n<97;n++){
    rememberPhoto(tiles,String(n),{preview:'small'});
    rememberPhoto(pages,String(n),{preview:'large'});
  }
  assert.equal(tiles.size,96);
  assert.equal(pages.size,6);
  assert.equal(tiles.has('0'),false);
  assert.equal(pages.has('90'),false);
  rememberPhoto(tiles,'1',{preview:'updated'});
  rememberPhoto(tiles,'97',{preview:'small'});
  assert.equal(tiles.get('1').preview,'updated');
  assert.equal(tiles.has('2'),false);
  rememberPhoto(tiles,'98',{preview:'a'.repeat(3*1024*1024)});
  rememberPhoto(tiles,'99',{preview:'a'.repeat(3*1024*1024+1)});
  assert.deepEqual([...tiles.keys()],['98']);
  assert.deepEqual([...pages.keys()],['91','92','93','94','95','96']);
});
test('gallery keeps at most two thumbnail requests active and skips canceled work',async()=>{
  let running=0,peak=0;
  const controller=new AbortController();
  const load=async()=>{peak=Math.max(peak,++running);await new Promise(resolve=>setTimeout(resolve,10));running--;return 'photo';};
  const tasks=Array.from({length:8},(_,index)=>loadPhotoPreview(index===4?controller.signal:new AbortController().signal,load));
  controller.abort();
  const results=await Promise.allSettled(tasks);
  assert.equal(peak,2);assert.equal(results.filter(r=>r.status==='fulfilled').length,7);
});

test('offscreen thumbnails leave the queue promptly and full-size views keep priority',async()=>{
  const blocker=Promise.withResolvers(),order=[];
  const request=(id,full=false,signal=new AbortController().signal)=>
    loadPhotoPreview(signal,()=>{order.push(id);return blocker.promise;},full);
  const requests=[request('one'),request('two'),request('below'),request('open',true)];
  const offscreen=new AbortController();
  const canceled=request('hidden',false,offscreen.signal);
  offscreen.abort();
  try{
    await assert.rejects(canceled,/canceled/);
    assert.deepEqual(order,['one','two']);
  }finally{blocker.resolve();}
  await Promise.all(requests);
  assert.deepEqual(order,['one','two','open','below']);
});
