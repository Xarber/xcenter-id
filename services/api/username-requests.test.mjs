// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from './fixtures/database.mjs';
import {accountMetadata,profileEnvelope} from './account-metadata.mjs';
import {stageMetadata} from './stage-account-metadata.mjs';
import {createAccounts} from './accounts.mjs';
import {usernameRequests} from './username-requests.mjs';
import {createAdminSearch} from './admin-search.mjs';

const legacy=`CREATE TABLE username_change_requests(owner TEXT PRIMARY KEY REFERENCES accounts(id),
  id TEXT UNIQUE NOT NULL,previous TEXT NOT NULL,proposed TEXT NOT NULL,expires INTEGER NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0) STRICT`;
const change={owner:'a',id:'change-one',previous:'original',proposed:'new.handle',expires:4321,confirmed:0};

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY);
    CREATE TABLE account_restrictions(owner TEXT PRIMARY KEY);
    INSERT INTO accounts VALUES('a'),('b')`);
  const metadata=accountMetadata(randomBytes(32));
  const service=usernameRequests(db,metadata);
  return {db,service,metadata};
}

test('new requests bind both names, owner, identifier, expiry and confirmation in the same envelope',t=>{
  const {db,service}=fixture(t);
  service.save(change,1000);
  const stored=db.prepare('SELECT * FROM username_change_requests').get();
  assert.ok(!JSON.stringify(stored).includes(change.previous));
  assert.ok(!JSON.stringify(stored).includes(change.proposed));
  assert.deepEqual(service.find(change.id,1000),change);
  assert.equal(service.pending('a',change.expires),null);
  assert.deepEqual(service.reviews(1000),[]);
  assert.throws(()=>usernameRequests(db,accountMetadata(randomBytes(32))).pending('a',1000));
  for(const sql of ["owner='b'","id='two'","sealed_names='plain'","expires=5432","confirmed=1"]){
    db.exec('BEGIN; UPDATE username_change_requests SET '+sql);
    assert.throws(()=>service.pending(sql.startsWith('owner')?'b':'a',1000));
    db.exec('ROLLBACK');
  }
  service.save({...change,confirmed:1},1000);
  assert.notEqual(db.prepare('SELECT sealed_names FROM username_change_requests').get().sealed_names,stored.sealed_names);
  assert.deepEqual(service.reviews(1000),[{id:change.id,previous:change.previous,proposed:change.proposed,expires:change.expires}]);
  db.exec("INSERT INTO account_restrictions VALUES('a')");
  assert.deepEqual(service.reviews(1000),[]);
  service.save({...change,owner:'b',id:'other',expires:7000},5000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM username_change_requests').get().n,1);
});

test('confirmed search is ordered, bounded, abortable, and drops results when admin rights change',async t=>{
  const {db,service}=fixture(t);
  for(let n=0;n<280;n++){
    const id=String(n).padStart(3,'0');
    db.prepare('INSERT INTO accounts VALUES(?)').run(id);
    service.save({...change,id,owner:id,confirmed:n===50?0:1,expires:n===40?1000:1001},999);
  }
  db.exec("INSERT INTO account_restrictions VALUES('010')");
  const rows=await Array.fromAsync(service.search('new.h',()=>false,1000));
  assert.equal(rows.length,277);
  assert.equal(new Set(rows.map(r=>r.id)).size,277);
  assert.deepEqual(rows.slice(0,100).map(row=>row.id),service.reviews(1000).map(row=>row.id));
  assert.equal(rows.at(-1).id,'279');
  assert.equal((await Array.fromAsync(service.search('original',()=>true,1000))).length,128);
  let allowed=true,response;
  const search=createAdminSearch({accounts:{
    adminStatus:()=>allowed?200:403,current:()=>({hash:'synthetic'}),
    searchAdminUsernameChanges:(query,aborted)=>{
      setImmediate(()=>{allowed=false;});
      return service.search(query,aborted,1000);
    }
  }});
  await search({method:'GET'},{writeHead(status){return {end(body){response={status,...JSON.parse(body)};}};}},
    new URL('https://example.test/?section=usernames&q=new.h'));
  assert.equal(response.status,403);
  assert.equal(response.groups,undefined);
});

test('staging protects legacy names only in the verified copy, checks every row on repeat, and rejects damaged envelopes',async t=>{
  const root=mkdtempSync(join(tmpdir(),'xid-usernames-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const database=join(root,'source.sqlite'),key=randomBytes(32),metadata=accountMetadata(key);
  createAccounts({database,profileKey:key,origin:'https://example.test'});
  const db=new DatabaseSync(database);
  db.exec("INSERT INTO accounts VALUES('a','fixture',0); DROP TABLE username_change_requests;"+legacy);
  db.prepare("INSERT INTO identity_profiles VALUES('a','original',?,'','')").run(profileEnvelope(key,'a','original',{}));
  const source=usernameRequests(db,metadata);
  source.save(change,1000);
  assert.deepEqual({...source.find(change.id,1000)},change);
  assert.equal(db.prepare('SELECT proposed FROM username_change_requests').get().proposed,change.proposed);
  db.close();
  const before=readFileSync(database);
  const staged=join(root,'sealed'),file=join(staged,'accounts.sqlite');
  const settings={sealUsernameRequests:true};
  assert.equal((await stageMetadata(database,staged,key,settings)).usernameRequests,1);
  assert.deepEqual(readFileSync(database),before);
  assert.equal(readFileSync(file).includes(change.proposed),false);
  assert.equal((await stageMetadata(file,join(root,'again'),key,settings)).usernameRequests,0);
  const reopened=new DatabaseSync(file);
  assert.deepEqual(usernameRequests(reopened,metadata).find(change.id,1000),change);
  reopened.exec('UPDATE username_change_requests SET confirmed=1');
  reopened.close();
  const rejected=join(root,'invalid');
  await assert.rejects(stageMetadata(file,rejected,key,settings));
  assert.equal(existsSync(join(rejected,'accounts.sqlite')),false);
});
