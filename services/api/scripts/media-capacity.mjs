// SPDX-License-Identifier: AGPL-3.0-only
// Only the spawned loopback fixture accepts the generated key and synthetic users.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import sharp from 'sharp';

export async function measureMedia({root,runKey,signal,small,meta,maxResidentMiB}){
  assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
  async function call(n,path,method='GET',body){
    return fetch(root+'/account/files/'+path,{method,signal:AbortSignal.timeout(30000),redirect:'error',
      headers:{'x-fixture-user':String(n),'x-fixture-key':runKey,origin:'https://capacity.invalid',
        'x-authnjs-request':'account-consent','content-type':'application/json'},
      body:body&&JSON.stringify(body)});
  }
  async function write(n,path,method,body,status){
    const res=await call(n,path,method,body);
    assert.equal(res.status,status,method+' fixture upload returned '+res.status);
    return res.json();
  }
  const owners=small?2:8,perOwner=small?3:4,items=[];
  // Each image has a different owner color, checked after the concurrent fetches.
  for(let n=0;n<owners;n++){
    const r=16+n*28;
    const jpeg=await sharp({create:{width:small?600:3600,height:small?400:2400,channels:3,
      background:{r,g:112,b:147}}}).jpeg({quality:90}).toBuffer();
    const {id:folder}=await write(n,'folders','POST',{kind:'photos',name:'Synthetic photos'},201);
    for(let i=0;i<perOwner;i++){
      const {id,chunkSize}=await write(n,'uploads','POST',{folder,name:'sample-'+i+'.jpg',size:jpeg.length},201);
      assert.ok(id&&chunkSize>0);
      for(let offset=0;offset<jpeg.length;offset+=chunkSize)
        await write(n,'uploads/'+id,'PUT',{position:offset,content:jpeg.subarray(offset,offset+chunkSize).toString('base64')},200);
      await write(n,'uploads/'+id,'POST',{},201);
      items.push({n,id,r});
    }
  }
  const denied=await call(1,items[0].id+'?preview=1');
  assert.equal(denied.status,404);
  await denied.arrayBuffer();
  const round=n=>Number(n.toFixed(2));
  // Measure simultaneous opens separately from returning to a warm gallery.
  for(const [name,kind,images] of [
    ['photoOverlap','1',items.map(()=>items[0])],
    ['photoGrid','1',items],
    ['photoReopen','1',items],
    ['photoFull','full',items]
  ]){
    const samples=[],statuses={};
    await signal('start');
    const start=performance.now();
    const rendered=await Promise.all(images.map(async({n,id,r})=>{
      const begin=performance.now();
      const response=await call(n,id+'?preview='+kind);
      const data=await response.json();
      statuses[response.status]=(statuses[response.status]??0)+1;
      samples.push(performance.now()-begin);
      return {data,r};
    }));
    const elapsed=performance.now()-start;
    const resources=await signal('measure');
    samples.sort((a,b)=>a-b);
    const result={name,concurrency:images.length,elapsedMs:round(elapsed),statuses,
      errors:images.length-(statuses[200]??0),p95:round(samples[Math.ceil(.95*samples.length)-1]),...resources};
    meta.results.push(result);
    console.error(result.name,JSON.stringify(statuses),'p95',result.p95,'ms','rss',result.rssMiB);
    if(result.errors)process.exitCode=1;
    assert.ok(result.rssMiB<=maxResidentMiB);
    for(const {data,r} of rendered){
      if(!data.preview)continue;
      const image=sharp(Buffer.from(data.preview,'base64'));
      const {width}=await image.metadata();
      assert.equal(width,kind==='1'?320:small?600:2048);
      const pixel=await image.resize(1,1).raw().toBuffer();
      assert.ok(Math.abs(pixel[0]-r)<=5);
    }
    assert.equal(rendered.filter(entry=>entry.data.preview).length,statuses[200]??0);
  }
}
