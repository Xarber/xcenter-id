// SPDX-License-Identifier: AGPL-3.0-only
// In-memory fixture. Compare the old full-table read and both current formats.
// A zero-delay heartbeat measures how long an unrelated reader must wait.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from '../fixtures/database.mjs';
import {accountMetadata} from '../account-metadata.mjs';
import {stageUsernameRequests,usernameRequests} from '../username-requests.mjs';
import {createAdminSearch,matchAdminQuery} from '../admin-search.mjs';

const db=new DatabaseSync(':memory:');
const metadata=accountMetadata(randomBytes(32));
const count=32768,now=100;
const lookup=new URL('https://example.invalid/account/admin/search?section=usernames&q=name&page=20');
async function measure(label,searchAdminUsernameChanges){
  const search=createAdminSearch({accounts:{adminStatus:()=>200,current:()=>({hash:'fixture'}),searchAdminUsernameChanges}});
  let result,heartbeat,done=false,previous=performance.now(),longest=0,pulses=0;
  const start=previous;
  function tick(){
    const t=performance.now();
    longest=Math.max(longest,t-previous);
    previous=t;
    pulses++;
    if(done)heartbeat();
    else setImmediate(tick);
  }
  const finished=new Promise(resolve=>{heartbeat=resolve;setImmediate(tick);});
  await search({method:'GET'},{writeHead(status){
    assert.equal(status,200);
    return {end(body){result=JSON.parse(body).groups.usernames;}};
  }},lookup);
  done=true;
  const ms=performance.now()-start;
  await finished;
  assert.equal(result.total,count);
  assert.equal(result.items.length,10);
  assert.equal(result.items[0].id,'00190');
  console.log(JSON.stringify({label,count,ms:+ms.toFixed(2),longestWaitMs:+longest.toFixed(2),pulses}));
}
try{
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY);
    CREATE TABLE account_restrictions(owner TEXT PRIMARY KEY);
    CREATE TABLE username_change_requests(owner TEXT PRIMARY KEY REFERENCES accounts(id),
      id TEXT UNIQUE NOT NULL,previous TEXT NOT NULL,proposed TEXT NOT NULL,expires INTEGER NOT NULL,
      confirmed INTEGER NOT NULL DEFAULT 0) STRICT; BEGIN`);
  const add=db.prepare('INSERT INTO accounts VALUES(?)');
  const save=db.prepare('INSERT INTO username_change_requests VALUES(?,?,?,?,?,1)');
  for(let n=0;n<count;n++){
    const id=String(n).padStart(5,'0');
    add.run(id);
    save.run(id,id,'user'+id,'name'+id,now+1+Math.floor(n/256));
  }
  db.exec('COMMIT');
  const all=db.prepare(`SELECT id,previous,proposed FROM username_change_requests WHERE confirmed=1 AND expires>?
    AND owner NOT IN (SELECT owner FROM account_restrictions) ORDER BY expires,id`);
  await measure('materialized',query=>all.all(now)
    .filter(r=>matchAdminQuery(query,r.previous,r.proposed))
    .map(r=>({id:r.id,title:'@'+r.previous+' → @'+r.proposed,username:r.previous})));
  for(const format of ['legacy','sealed']){
    if(format==='sealed'){
      db.exec('BEGIN');
      assert.equal(stageUsernameRequests(db,metadata),count);
      db.exec('COMMIT');
    }
    const reader=usernameRequests(db,metadata);
    await measure(format,(query,aborted)=>reader.search(query,aborted,now));
  }
}finally{db.close();}
