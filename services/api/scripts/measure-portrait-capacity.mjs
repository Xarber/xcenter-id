// SPDX-License-Identifier: AGPL-3.0-only
// In-process workload. Only disposable encrypted DAV fixtures, never HTTP or user data.
import {strict as assert} from 'node:assert';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import sharp from 'sharp';
import {createHostedDav} from '../hosted-dav.mjs';

const budgets=JSON.parse(readFileSync(new URL('../../../config/performance-budgets.json',import.meta.url),'utf8')).api.isolatedCapacity;
const check=process.argv.includes('--check');
assert.ok(process.argv.slice(2).every(arg=>arg==='--check'),'Use --check or no arguments.');
const root=mkdtempSync(join(tmpdir(),'xid-portraits-'));
const dav=createHostedDav({database:join(root,'isolated.sqlite'),key:randomBytes(32)});
const samples=[];
const count=budgets.concurrency;
try{
  for(let i=0;i<count;i++){
    const owner='fixture-'+i%4;
    const id=Math.floor(i/4)+'.vcf';
    const photo=await sharp({create:{width:1600,height:1200,channels:3,background:{r:i*8,g:35,b:124}}})
      .jpeg().toBuffer();
    const body=['BEGIN:VCARD','VERSION:3.0','UID:'+i,'FN:Fixture '+i,
      'PHOTO;ENCODING=b;TYPE=JPEG:'+photo.toString('base64'),'END:VCARD',''].join('\r\n');
    const reply=await dav.transport({owner,kind:'carddav'},{name:id,method:'PUT',body,
      limit:524288,stillAllowed:()=>true,headers:{'content-type':'text/vcard','if-none-match':'*'}});
    assert.equal(reply.status,201);
    samples.push({owner,id,tag:reply.headers.etag});
  }
  async function run(name,unique,rounds){
    const lags=monitorEventLoopDelay({resolution:1});
    lags.enable();
    const times=[],seen=new Set();
    const started=performance.now(),cpu=process.cpuUsage();
    for(let n=0;n<rounds;n++){
      await Promise.all(Array.from({length:count},async(_,i)=>{
        const {owner,id,tag}=samples[i%unique];
        const when=performance.now();
        const value=await dav.portrait(owner,id);
        times.push(performance.now()-when);
        assert.equal(value.tag,tag);
        assert.ok(value.photo.startsWith('/9j/'));
        seen.add(value.photo);
      }));
    }
    const elapsed=performance.now()-started,used=process.cpuUsage(cpu);
    lags.disable();
    assert.equal(seen.size,unique);
    times.sort((a,b)=>a-b);
    const round=n=>+n.toFixed(2);
    const p95=round(times[Math.ceil(times.length*.95)-1]);
    console.log(JSON.stringify({name,concurrency:count,reads:times.length,p95,
      elapsedMs:round(elapsed),cpuMs:round((used.user+used.system)/1000),maxDelay:round(lags.max/1e6),
      peakMiB:round(process.resourceUsage().maxRSS/1024)}));
    if(check&&!(p95<=budgets.portraitP95Ms[name]&&process.resourceUsage().maxRSS/1024<=budgets.maxResidentMiB)){
      console.error('Portrait budget exceeded',name);
      process.exitCode=1;
    }
  }
  await run('same-card',1,1);
  await run('distinct-cards',count,1);
  await run('reopen',count,6);
}finally{
  dav.close();
  rmSync(root,{recursive:true,force:true});
}
