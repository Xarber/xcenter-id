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
