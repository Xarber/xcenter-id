// SPDX-License-Identifier: AGPL-3.0-only
// GET /account/friends including authorization and serialization, excluding network.
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {friendDirectoryFixture} from './friend-directory-fixture.mjs';

const fixture=friendDirectoryFixture();
try {
  for(const [name,count] of [['private',0],['public',100],['half withdrawn',50]]){
    fixture.db.prepare(`UPDATE account_flags SET public_fields=CASE
      WHEN owner LIKE 'friend%' AND CAST(substr(owner,7) AS INTEGER)<=? THEN '["picture"]'
      ELSE '[]' END`).run(count);
    const times=[];
    let bytes;
    for(let i=0;i<=50;i++){
      await setImmediate();
      const start=performance.now();
      const {status,body}=await fixture.get();
      times.push(performance.now()-start);
      assert.equal(status,200);
      const {friends}=JSON.parse(body);
      assert.equal(friends.length,100);
      assert.equal(friends.filter(row=>row.avatar).length,count);
      bytes=Buffer.byteLength(body);
    }
    const first=times.shift();
    times.sort((a,b)=>a-b);
    console.log(JSON.stringify({name,bytes,firstMs:+first.toFixed(3),
      medianMs:+times[24].toFixed(3),p95Ms:+times[47].toFixed(3)}));
  }
} finally {
  fixture.close();
}
