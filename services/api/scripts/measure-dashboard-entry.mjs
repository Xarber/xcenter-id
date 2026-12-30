// SPDX-License-Identifier: AGPL-3.0-only
// Only public, local export files. The client always targets its own loopback
// server and never sends cookies. Use after verifying the signed dashboard.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Agent,createServer,request} from 'node:http';
import {join,resolve} from 'node:path';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {createDashboardAssets} from '../dashboard-assets.mjs';

assert.equal(process.argv.length,3,'Provide the local signed export web directory.');
const root=resolve(process.argv[2]);
const revision=readFileSync(join(root,'revision.txt'),'utf8').trim();
assert.match(revision,/^[a-f0-9]{40}$/);
const files=['index.html','service-worker.js','manifest.webmanifest','offline.html','authnjs-192.png'];
const routes=['/','/signin','/files','/dashboard',...files.slice(1).map(file=>'/'+file)];
const entries=new Map(routes.map(path=>{
  const file=files.includes(path.slice(1))?path.slice(1):'index.html';
  return [path,readFileSync(join(root,file))];
}));
const dashboard=createDashboardAssets(root);
const server=createServer((req,res)=>dashboard(req,res,req.url)).listen(0,'127.0.0.1');
await once(server,'listening');
const agent=new Agent({keepAlive:true,maxSockets:128});
const call=(path,headers)=>new Promise((resolve,reject)=>{
  const req=request({host:'127.0.0.1',port:server.address().port,path,headers,agent},res=>{
    const chunks=[];
    res.on('data',bytes=>chunks.push(bytes));
    res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
    res.on('error',reject);
  });
  req.setTimeout(5000,()=>req.destroy(Error('Local read timed out')));
  req.on('error',reject).end();
});
const report={revision,node:process.version,resources:{},requests:[]};
try{
  const variants=new Map();
  for(const [path,original] of entries){
    report.resources[path]={};
    for(const coding of ['gzip','identity','br']){
      const response=await call(path,{'accept-encoding':coding});
      const encoding=response.headers['content-encoding'];
      assert.equal(response.status,200);
      assert.equal(response.headers['cache-control'],'no-cache');
      assert.deepEqual(encoding==='br'?brotliDecompressSync(response.bytes):
        encoding==='gzip'?gunzipSync(response.bytes):response.bytes,original);
      report.resources[path][coding]=response.bytes.length;
      variants.set(path+coding,response);
    }
  }
  for(const concurrency of [1,32,128]){
    const requests=concurrency===1?512:2048;
    const durations=[];
    let next=0,bytes=0,revalidated=0;
    const start=performance.now();
    async function client(){
      while(next<requests){
        const i=next++;
        const path=routes[i%routes.length],coding=i%3?'br':'gzip';
        const expected=variants.get(path+coding);
        const headers={'accept-encoding':coding};
        if(Math.floor(i/routes.length)%2&&expected.headers.etag)headers['if-none-match']=expected.headers.etag;
        const begin=performance.now();
        const response=await call(path,headers);
        durations.push(performance.now()-begin);
        if(headers['if-none-match']){
          assert.equal(response.status,304);
          assert.equal(response.bytes.length,0);
          revalidated++;
        }else{
          assert.equal(response.status,200);
          assert.deepEqual(response.bytes,expected.bytes);
        }
        bytes+=response.bytes.length;
      }
    }
    await Promise.all(Array.from({length:concurrency},client));
    const elapsed=performance.now()-start;
    durations.sort((a,b)=>a-b);
    report.requests.push({concurrency,requests,bytes,revalidated,rps:Math.round(requests*1000/elapsed),
      p95:+durations[Math.ceil(requests*.95)-1].toFixed(2)});
  }
  console.log(JSON.stringify(report,null,2));
}finally{
  agent.destroy();
  server.closeAllConnections();
  server.close();
}
