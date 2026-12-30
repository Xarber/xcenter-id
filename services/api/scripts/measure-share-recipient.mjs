// SPDX-License-Identifier: AGPL-3.0-only
// Synthetic relationships. Alternate full-list and single-recipient lookups
// against the same SQLite connections, without dispatching real shares.
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {selectedFriend} from '../friend-directory.mjs';
import {friendDirectoryFixture} from './friend-directory-fixture.mjs';

const fixture=friendDirectoryFixture();
try {
  const {friends}=fixture;
  const variants={
    list:id=>friends.list('demo').find(row=>row.id===id),
    selected:id=>selectedFriend(friends,'demo',id)
  };
  const durations={list:[],selected:[]};
  for(let i=0;i<101;i++){
    await setImmediate();
    const n=i%100+1;
    const order=Object.keys(variants);
    if(i%2)order.reverse();
    for(const mode of order){
      const start=performance.now();
      const recipient=variants[mode]('link'+n);
      const duration=performance.now()-start;
      assert.equal(recipient.owner,'friend'+n);
      if(i)durations[mode].push(duration);
    }
  }
  for(const [mode,times] of Object.entries(durations)){
    times.sort((a,b)=>a-b);
    console.log(JSON.stringify({mode,count:times.length,
      medianMs:+times[49].toFixed(4),p95Ms:+times[94].toFixed(4)}));
  }
} finally {
  fixture.close();
}
