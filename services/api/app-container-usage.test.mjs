// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {recordUsage,fileUsage,checkAppContainerUsage} from './app-container-usage.mjs';

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE app_records(client TEXT,owner TEXT,id TEXT,bytes INTEGER,PRIMARY KEY(client,owner,id));
    CREATE TABLE file_transfers(id TEXT PRIMARY KEY);
    CREATE TABLE app_files(id TEXT PRIMARY KEY REFERENCES file_transfers(id) ON DELETE CASCADE,
      client TEXT,owner TEXT,size INTEGER,browseable INTEGER);
    INSERT INTO app_records VALUES('a','~app','1',1024),('b','~app','1',2048),('a','u','1',512),('a','u','2',4096),('b','u','1',512);
    INSERT INTO file_transfers VALUES('a'),('b'),('c'),('d'),('e');
    INSERT INTO app_files VALUES('a','a','u',100,1),('b','b','u',30,0),('c','a','u',0,1),('d','a','~app',7,1);`);
  return {db,...recordUsage(db),...fileUsage(db)};
}

test('backfill keeps service and user capacities separate, including hidden and zero-byte files',t=>{
  const {db,serviceUsage,accountUsage,containers,aggregate,used}=fixture(t);
  checkAppContainerUsage(db);
  assert.deepEqual({...serviceUsage.get('a')},{used:1024,records:1});
  assert.deepEqual({...serviceUsage.get('none')},{used:0,records:0});
  assert.equal(accountUsage.get('u').used,5120);
  assert.deepEqual(containers.all('u').map(r=>({...r})),[{client:'a',bytes:4608,records:2},{client:'b',bytes:512,records:1}]);
  assert.equal(used('u',null),131);
  assert.equal(used('~app','a'),7);
  assert.equal(used('~app','b'),0);
  assert.deepEqual(aggregate.all('u').map(r=>({...r})),[
    {client:'a',files:2,bytes:101,browseable:2,visibleBytes:100},
    {client:'b',files:1,bytes:30,browseable:0,visibleBytes:0}
  ]);
});

test('record upserts, revisions, snapshot replacement, visibility, owner moves, cascade and rollback match full recounts',t=>{
  const {db,accountUsage,used}=fixture(t);
  const step=sql=>{db.exec(sql);checkAppContainerUsage(db);};
  step("INSERT INTO app_records VALUES('a','u','1',1234) ON CONFLICT(client,owner,id) DO UPDATE SET bytes=excluded.bytes");
  step("UPDATE app_records SET bytes=bytes WHERE client='a'");
  step("UPDATE app_records SET client='other',owner='second' WHERE client='a' AND owner='u'");
  step("DELETE FROM app_records WHERE owner='second'");
  assert.equal(accountUsage.get('u').used,512);
  step("BEGIN IMMEDIATE; INSERT INTO app_files VALUES('e','a','u',8,1); UPDATE app_files SET size=905,browseable=0 WHERE id='a'");
  assert.equal(used('u','a'),914);
  step("DELETE FROM file_transfers WHERE id='a'");
  assert.equal(used('u','a'),9);
  step('ROLLBACK');
  assert.equal(used('u','a'),101);
  step("DELETE FROM app_files WHERE owner='u'; INSERT INTO app_files VALUES('b','a','u',33,0)");
  step("DELETE FROM app_records; DELETE FROM file_transfers");
  assert.equal(used('u',null),0);
  assert.equal(accountUsage.get('u').used,0);
});

test('integrity checks notice extra rows, missing totals and missing triggers, reopening rebuilds a partial index',t=>{
  const {db}=fixture(t);
  db.exec("INSERT INTO app_records_usage VALUES('unknown','b',1,512)");
  assert.throws(()=>checkAppContainerUsage(db),/app_records/);
  db.exec("DELETE FROM app_records_usage");
  assert.throws(()=>db.exec("DELETE FROM app_records"),/Incomplete app usage/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM app_records').get().n,5);
  db.exec('DROP TRIGGER app_records_usage_update; DROP TRIGGER app_files_usage_delete');
  assert.throws(()=>checkAppContainerUsage(db),/app_records/);
  recordUsage(db);
  assert.throws(()=>checkAppContainerUsage(db),/app_files/);
  fileUsage(db);
  checkAppContainerUsage(db);
});

test('reading totals backfill, move, prune and roll back per item without scanning history',async t=>{
  const {db}=fixture(t);
  const {openTracking}=await import('./tracked-items.mjs');
  const open=()=>openTracking({db,key:Buffer.alloc(32,3)});
  db.exec(`CREATE TABLE tracked_history(owner TEXT,client TEXT,item TEXT,revision INTEGER,payload BLOB,
    PRIMARY KEY(owner,item,revision)) STRICT;
    INSERT INTO tracked_history VALUES
      ('u','a','bag',1,zeroblob(4)),('u','a','bag',2,zeroblob(8)),('u','b','keys',1,zeroblob(16)),
      ('v','a','bag',1,zeroblob(2));`);
  checkAppContainerUsage(db,{legacy:true});
  const tracker=open();
  const totals=(account='u')=>Object.fromEntries(tracker.totals(account).map(r=>[r.client,r.bytes]));
  assert.deepEqual(totals(),{a:12,b:16});
  assert.deepEqual(totals('v'),{a:2});
  const count=()=>db.prepare('SELECT count(*) n FROM tracked_history_usage').get().n;
  assert.equal(count(),3);
  const run=sql=>{db.exec(sql);checkAppContainerUsage(db);};
  run(`INSERT INTO tracked_photos VALUES('u','b','keys',zeroblob(256));
    INSERT INTO tracked_history VALUES('u','a','keys2',1,zeroblob(8));`);
  assert.equal(count(),4);
  assert.deepEqual(totals(),{a:20,b:272});
  run("BEGIN; UPDATE tracked_history SET owner='w',client='c',item='k',payload=zeroblob(42) WHERE item='keys2'");
  assert.deepEqual(totals('w'),{c:42});
  assert.deepEqual(totals(),{a:12,b:272});
  run("ROLLBACK; DELETE FROM tracked_history WHERE owner='u' AND item='bag' AND revision=1");
  assert.deepEqual(totals(),{a:16,b:272});
  assert.deepEqual(totals('w'),{});
  run("INSERT OR REPLACE INTO tracked_photos VALUES('u','b','keys',zeroblob(64))");
  assert.deepEqual(totals(),{a:16,b:80});
  tracker.remove('u','a');
  assert.deepEqual(totals(),{b:80});
  assert.deepEqual(totals('v'),{a:2});
  db.exec('DROP TRIGGER tracked_history_usage_insert');
  assert.throws(()=>checkAppContainerUsage(db,{legacy:true}),/tracked_history/);
  open();
  checkAppContainerUsage(db);
  assert.equal(count(),2);
  run("DELETE FROM tracked_history WHERE owner='u'; DELETE FROM tracked_photos WHERE owner='u'");
  assert.deepEqual(totals(),{});
  assert.equal(count(),1);
});
