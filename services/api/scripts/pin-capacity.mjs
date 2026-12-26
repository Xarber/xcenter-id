// SPDX-License-Identifier: AGPL-3.0-only
// Test valid concurrent unlocks by independent synthetic owners over loopback.
import assert from 'node:assert/strict';
import {randomInt} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';

const round=n=>Number(n.toFixed(2));
export async function measurePins({root,runKey,signal,meta,maxResidentMiB,pulse}){
  const owners=meta.fixture.active-1;
  const inputs=Array.from({length:owners},()=>({pin:String(randomInt(100000,1000000))}));
  async function post(n,path,data,status){
    const res=await fetch(root+'/account/files/'+path,{method:'POST',body:JSON.stringify(data),redirect:'error',
      signal:AbortSignal.timeout(30000),headers:{'x-fixture-user':String(n),'x-fixture-key':runKey,
        origin:'https://capacity.invalid','x-authnjs-request':'account-consent','content-type':'application/json'}});
    assert.equal(res.status,status,path+' fixture returned '+res.status);
    return res.json();
  }
  for(const name of ['pin-create','pin-unlock']){
    const samples=[],pulses=[];
    let finished=false;
    await signal('start');
    const start=performance.now();
    const load=Promise.all(inputs.map(async(entry,n)=>{
      const time=performance.now();
      if(name==='pin-create'){
        entry.folder=(await post(n,'folders',{name:'Private',secure:{method:'pin',pin:entry.pin}},201)).id;
        assert.ok(entry.folder);
      }else assert.equal((await post(n,'secure/unlock',entry,200)).ok,true);
      samples.push(performance.now()-time);
    })).finally(()=>{finished=true;});
    const read=async()=>{
      do{
        await delay(4);
        const before=performance.now();
        await pulse();
        pulses.push(performance.now()-before);
      }while(!finished);
    };
    await Promise.all([load,read()]);
    const metrics=await signal('measure');
    samples.sort((a,b)=>a-b);
    const result={name,concurrency:owners,requests:owners,errors:0,elapsedMs:round(performance.now()-start),
      concurrentReads:pulses.length,maxReadMs:round(Math.max(...pulses)),p95:round(samples[Math.ceil(.95*owners)-1]),...metrics};
    meta.results.push(result);
    console.error(name,result.p95,'ms p95,',pulses.length,'device reads max',result.maxReadMs,'ms, rss',result.rssMiB);
    assert.ok(result.rssMiB<=maxResidentMiB);
  }
}
