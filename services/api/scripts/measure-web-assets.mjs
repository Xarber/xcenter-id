// SPDX-License-Identifier: AGPL-3.0-only
// Only measures a local build directory. Never accepts a URL or production data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {createServer,request} from 'node:http';
import {join,resolve} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createDashboardAssets} from '../dashboard-assets.mjs';

const [directory]=process.argv.slice(2);
if(!directory||process.argv.length!==3||directory.includes('://'))throw Error('Provide a local dashboard export directory.');
const root=resolve(directory);
const js=join(root,'_expo/static/js/web');
const [file]=readdirSync(js).filter(f=>/^index-[\w-]+\.js$/.test(f));
if(!file||statSync(join(js,file)).size>16*1024**2)throw Error('Missing or oversized local dashboard entry.');
const path='/_expo/static/js/web/'+file;
const original=readFileSync(join(js,file));
const start=performance.now();
const serve=createDashboardAssets(root);
const prepareMs=performance.now()-start;
const server=createServer((req,res)=>serve(req,res,req.url)).listen(0,'127.0.0.1');
await once(server,'listening');
const n=32;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const ms=value=>Math.round(value*100)/100;

function get(coding){
  const start=performance.now();
  return new Promise((ok,fail)=>{
    request({hostname:'127.0.0.1',port:server.address().port,path,headers:{'accept-encoding':coding}},async response=>{
      try{
        assert.equal(response.statusCode,200);
        assert.equal(response.headers['content-encoding']??'identity',coding);
        const h=createHash('sha256');
        let bytes=0;
        for await(const chunk of response){
          h.update(chunk);
          bytes+=chunk.length;
        }
        assert.equal(Number(response.headers['content-length']),bytes);
        const digest=h.digest('base64url');
        assert.equal(response.headers.etag,'"'+digest+'"');
        ok({elapsed:performance.now()-start,bytes,digest});
      }catch(error){fail(error);}
    }).on('error',fail).end();
  });
}

try{
  const variants=[];
  for(const coding of ['identity','gzip','br']){
    const response=await fetch('http://127.0.0.1:'+server.address().port+path,{headers:{'accept-encoding':coding}});
    assert.equal(response.status,200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),original);
    const cpu=process.cpuUsage();
    const since=performance.now();
    const rows=await Promise.all(Array.from({length:n},()=>get(coding)));
    const duration=performance.now()-since;
    const time=process.cpuUsage(cpu);
    const [sample]=rows;
    assert.ok(rows.every(row=>row.digest===sample.digest&&row.bytes===sample.bytes));
    variants.push({coding,bytes:sample.bytes,transferredMiB:ms(sample.bytes*n/1024**2),
      p95Ms:ms(rows.map(row=>row.elapsed).sort((a,b)=>a-b)[Math.ceil(.95*n)-1]),
      durationMs:ms(duration),combinedCpuMs:ms((time.system+time.user)/1000)});
  }
  // Estimate the cost of recompressing identical bytes on each request.
  // This is a local zlib measurement, not a production proxy benchmark.
  const since=performance.now();
  let gzip;
  for(let i=0;i<n;i++)gzip=gzipSync(original,{level:3});
  const compressionMs=performance.now()-since;
  assert.deepEqual(gunzipSync(gzip),original);
  console.log(JSON.stringify({version:1,requests:n,source:sha(original),prepareMs:ms(prepareMs),
    gzip3Repeated:{bytes:gzip.length,compressionMs:ms(compressionMs)},variants},null,2));
}finally{
  server.close();
  server.closeAllConnections();
}
