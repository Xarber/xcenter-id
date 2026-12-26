// SPDX-License-Identifier: AGPL-3.0-only
// Runs only against the authenticated, isolated fixture spawned by measure-capacity.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';

export async function measureTransfers({root,runKey,signal,small,meta,maxResidentMiB}){
  assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
  const owners=small?2:8;
  const size=(small?1:8)*1024*1024+721;
  const round=n=>Number(n.toFixed(2));
  function call(n,path,method='GET',body,headers={}){
    return fetch(root+'/account/files/'+path,{method,signal:AbortSignal.timeout(30000),redirect:'error',
      headers:{'x-fixture-user':String(n),'x-fixture-key':runKey,origin:'https://capacity.invalid',
        'x-authnjs-request':'account-consent','content-type':'application/json',...headers},
      body:body&&JSON.stringify(body)});
  }
  async function write(n,path,method,body,status){
    const res=await call(n,path,method,body);
    assert.equal(res.status,status,method+' fixture upload returned '+res.status);
    return res.json();
  }
  const entries=[];
  async function measure(name,count,run){
    await signal('start');
    const start=performance.now(),samples=[];
    let bytes=0;
    await Promise.all(Array.from({length:owners},async(_,n)=>{
      for(let i=0;i<count;i++){
        const begin=performance.now();
        const length=await run(n,i);
        bytes+=length;
        samples.push(performance.now()-begin);
      }
    }));
    const elapsed=performance.now()-start;
    const resources=await signal('measure');
    samples.sort((a,b)=>a-b);
    const result={name,concurrency:owners,operations:samples.length,bytes,elapsedMs:round(elapsed),
      mibPerSecond:round(bytes/1048576*1000/elapsed),p50:round(samples[Math.ceil(.5*samples.length)-1]),
      p95:round(samples[Math.ceil(.95*samples.length)-1]),...resources};
    meta.results.push(result);
    console.error(name,owners,'p95',result.p95,'ms',result.mibPerSecond,'MiB/s','rss',result.rssMiB);
    assert.ok(result.rssMiB<=maxResidentMiB);
  }
  await measure('chunkUpload',1,async n=>{
    const {id,chunkSize}=await write(n,'uploads','POST',{name:'owner-'+n+'.pdf',size},201);
    assert.ok(id&&chunkSize>0&&chunkSize<size);
    const digest=createHash('sha256');
    for(let offset=0;offset<size;offset+=chunkSize){
      const bytes=Buffer.alloc(Math.min(chunkSize,size-offset),1+n+offset/chunkSize);
      if(!offset)bytes.write('%PDF-1.7\n');
      digest.update(bytes);
      const progress=await write(n,'uploads/'+id,'PUT',{position:offset,content:bytes.toString('base64')},200);
      assert.equal(progress.received,offset+bytes.length);
    }
    const result=await write(n,'uploads/'+id,'POST',{},201);
    assert.equal(result.id,id);
    entries[n]={id,chunkSize,sha256:digest.digest('hex')};
    return size;
  });
  const denied=await call(1,entries[0].id+'?media=1','GET',null,{range:'bytes=-4096'});
  assert.equal(denied.status,404);
  await denied.arrayBuffer();
  await measure('fullDownload',small?1:2,async n=>{
    const {id,sha256}=entries[n];
    const res=await call(n,id);
    assert.equal(res.status,200);
    const digest=createHash('sha256');
    for await(const bytes of res.body)digest.update(bytes);
    assert.equal(digest.digest('hex'),sha256);
    return size;
  });
  await measure('tailSeek',small?3:12,async(n,i)=>{
    const {id,chunkSize}=entries[n];
    const length=4096+i;
    const range=i%2?'bytes=-'+length:'bytes='+(size-length)+'-';
    const res=await call(n,id+'?media=1','GET',null,{range});
    assert.equal(res.status,206);
    assert.equal(res.headers.get('content-range'),'bytes '+(size-length)+'-'+(size-1)+'/'+size);
    const bytes=Buffer.from(await res.arrayBuffer());
    const expected=Buffer.alloc(length,1+n+Math.floor(size/chunkSize));
    expected.fill(n+Math.floor(size/chunkSize),0,length-size%chunkSize);
    assert.deepEqual(bytes,expected);
    return length;
  });
}
