// SPDX-License-Identifier: AGPL-3.0-only
// Run with Node 24. A lookup workload, not a simulator frame-rate measurement.
import assert from 'node:assert/strict';
import {downloadIndex} from '../src/download-catalog-view.ts';
import {offlineDownloadState} from '../src/offline-download-state.ts';

const owner='demo',folder='garden',now=10;
const rounds=7;
for(const size of [403,4096]){
  const files=Array.from({length:size},(_,i)=>({id:'local-'+i,size:i+1,sha256:'demo-'+i}));
  const tracks=files.map((entry,i)=>({
    ...entry,owner,folder:i%2?folder:null,leaseExpiresAt:i%11===0?now:now+1,
  }));
  const count=find=>files.reduce((sum,file)=>sum+Number(
    offlineDownloadState(find(file.id),file,now)==='downloaded'
  ),0);
  const scan=()=>count(id=>tracks.find(row=>row.id===id&&row.folder===folder&&
    row.owner===owner&&row.leaseExpiresAt>now));
  const indexed=()=>{
    const index=downloadIndex(tracks,owner,folder);
    return count(id=>index.find(id,now));
  };
  const expected=scan();
  assert.equal(indexed(),expected);
  const times=[[],[]];
  for(let trial=0;trial<rounds;trial++){
    for(const i of trial%2?[1,0]:[0,1]){
      const measure=i?indexed:scan;
      const begin=performance.now();
      const hits=measure();
      times[i].push(performance.now()-begin);
      assert.equal(hits,expected);
    }
  }
  const [scanMs,indexWithBuildMs]=times.map(samples=>
    +samples.sort((a,b)=>a-b)[Math.floor(rounds/2)].toFixed(3));
  console.log({size,verified:expected,rounds,scanMs,indexWithBuildMs});
}
