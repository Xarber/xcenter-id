// SPDX-License-Identifier: AGPL-3.0-only
// Only used by the private loopback fixture. Two event calendars and two
// address books with inline image payloads at the per-account object limit.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';

const round=n=>Number(n.toFixed(2));
const kinds=['calendar','contacts','calendar','contacts'];
export async function fillDirectories(dav,users,small){
  const count=small?80:2000;
  const inlineImage=Buffer.alloc(small?4096:12288,65).toString('base64');
  for(const [index,kind] of kinds.entries()){
    const user=users[index];
    const contact=kind==='contacts';
    for(let i=0;i<count;i++){
      const label=user.username+' item '+i;
      const body=(contact?
        ['BEGIN:VCARD','VERSION:3.0','UID:'+i,'FN:'+label,'EMAIL:user'+i+'@example.invalid',
         'PHOTO;ENCODING=b;TYPE=JPEG:'+inlineImage,'END:VCARD','']:
        ['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:'+i,'SUMMARY:'+label,'LOCATION:Sample',
         'DESCRIPTION:Fixture '+i,'DTSTART:20270101T120000Z','DTEND:20270101T123000Z',
         'END:VEVENT','END:VCALENDAR','']).join('\r\n');
      const response=await dav.transport({owner:user.owner,kind:contact?'carddav':'caldav'},{
        name:i+(contact?'.vcf':'.ics'),method:'PUT',body,limit:64*1024,stillAllowed:()=>true,
        headers:{'content-type':contact?'text/vcard':'text/calendar','if-none-match':'*'}});
      assert.equal(response.status,201);
    }
  }
  return count;
}

export async function measureDirectories({root,runKey,signal,meta,maxResidentMiB,pulse}){
  const count=meta.fixture.directorySize;
  for(const [name,repeats] of [['directory-cold',1],['directory-repeat',4]]){
    const pulses=[],times=[];
    await signal('start');
    const start=performance.now();
    const reads=Array.from({length:repeats*kinds.length},async(_,i)=>{
      const begin=performance.now(),index=i%kinds.length;
      const response=await fetch(root+'/'+kinds[index],{redirect:'error',signal:AbortSignal.timeout(30000),
        headers:{'x-fixture-user':String(index),'x-fixture-key':runKey}});
      assert.equal(response.status,200);
      const data=await response.json();
      assert.equal(data.length,count);
      assert.equal(new Set(data.map(row=>row.id)).size,count);
      assert.ok(data.every(item=>item.title.startsWith('user'+index+' item ')));
      times.push(performance.now()-begin);
    });
    let done=false;
    const watch=async()=>{
      do{
        await delay(5);
        const before=performance.now();
        await pulse();
        pulses.push(performance.now()-before);
      }while(!done);
    };
    await Promise.all([Promise.all(reads).finally(()=>{done=true;}),watch()]);
    const elapsedMs=round(performance.now()-start),metrics=await signal('measure');
    assert.ok(metrics.rssMiB<maxResidentMiB);
    const result={name,elapsedMs,concurrentReads:pulses.length,maxReadMs:round(Math.max(...pulses)),
      requests:times.length,maxMs:round(Math.max(...times)),...metrics};
    meta.results.push(result);
    console.error(name,elapsedMs,'ms',result.concurrentReads,'reads max',result.maxReadMs,'ms',metrics.rssMiB,'MiB');
  }
}
