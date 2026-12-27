import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadPhotoPreview} from './photo-preview.ts';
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
