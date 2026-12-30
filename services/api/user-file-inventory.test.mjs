// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {checkFileInventory,ensureFileInventory} from './user-file-inventory.mjs';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'xid-inventory-'));
  const file=join(dir,'files.db');
  const db=new DatabaseSync(file);
  const writer=new DatabaseSync(file);
  t.after(()=>{writer.close();db.close();rmSync(dir,{recursive:true});});
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE user_files(id TEXT PRIMARY KEY,owner TEXT NOT NULL,created INTEGER NOT NULL,
      size INTEGER NOT NULL,envelope BLOB NOT NULL) STRICT;
    CREATE TABLE user_file_folders(file TEXT PRIMARY KEY REFERENCES user_files(id) ON DELETE CASCADE,
      folder TEXT NOT NULL) STRICT;
    INSERT INTO user_files VALUES ('a1','a',2,14,X'aa'),('a2','a',3,0,X'bb'),('b1','b',3,56,X'cc');
    INSERT INTO user_file_folders VALUES('a2','folder1');`);
  writer.exec('PRAGMA foreign_keys=ON');
  return {db,writer};
}

test('older Files databases backfill only with disk headroom and repair an incomplete set atomically',t=>{
  const {db}=fixture(t);
  assert.equal(ensureFileInventory(db,()=>false),false);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='user_root_files'").get().n,0);
  assert.equal(ensureFileInventory(db,()=>true),true);
  checkFileInventory(db);
  assert.equal(ensureFileInventory(db,()=>false),true);
  assert.deepEqual({...db.prepare("SELECT * FROM user_folder_totals WHERE folder='folder1'").get()},
    {owner:'a',folder:'folder1',files:1,bytes:0,charged:1});
  db.exec("DELETE FROM user_root_files WHERE file='b1'");
  assert.throws(()=>checkFileInventory(db),/user_root_files/);
  db.exec("DROP TRIGGER file_inventory_v1_attach");
  assert.throws(()=>checkFileInventory(db),/Missing file inventory trigger/);
  ensureFileInventory(db,()=>true);
  checkFileInventory(db);
  db.exec("UPDATE user_folder_totals SET charged=300");
  assert.throws(()=>checkFileInventory(db),/user_folder_totals/);
  db.exec("DROP TABLE user_folder_totals");
  ensureFileInventory(db,()=>true);
  checkFileInventory(db);
  db.exec("INSERT INTO user_root_files VALUES('a','b1')");
  assert.throws(()=>checkFileInventory(db),/user_root_files/);
});

test('direct totals match source across moves, overwrites, deletes, separate writers and rollback',t=>{
  const {db,writer}=fixture(t);
  ensureFileInventory(db,()=>true);
  const step=sql=>{writer.exec(sql);checkFileInventory(db);};
  step("INSERT INTO user_file_folders VALUES('a1','folder1')");
  step("UPDATE user_file_folders SET folder='folder2' WHERE file='a1'");
  step("UPDATE user_files SET size=123,envelope=X'ef' WHERE id='a2'");
  step("UPDATE user_files SET envelope=X'25' WHERE id='a1'");
  step("UPDATE user_files SET size=0 WHERE id='b1'");
  step("INSERT INTO user_files VALUES ('a3','a',4,90,X'ae')");
  step("UPDATE user_file_folders SET file='a3' WHERE file='a1'");
  step("DELETE FROM user_file_folders WHERE file='a2'");
  step("UPDATE user_files SET owner='b' WHERE id='a2'");
  step("BEGIN IMMEDIATE; DELETE FROM user_files; ROLLBACK;");
  assert.equal(db.prepare('SELECT sum(files) AS n FROM user_folder_totals').get().n,4);
  step("DELETE FROM user_files WHERE owner='a'");
  step("DELETE FROM user_files");
  assert.equal(db.prepare('SELECT count(*) AS n FROM user_folder_totals').get().n,0);
  step("INSERT INTO user_files VALUES ('new','b',6,1,X'aa')");
  db.exec("DELETE FROM user_folder_totals");
  assert.throws(()=>writer.exec("DELETE FROM user_files"),/Incomplete folder subtotal/);
  assert.ok(db.prepare("SELECT 1 FROM user_files WHERE id='new'").get());
});

test('inventory remains consistent during deterministic batches of random writes across accounts',t=>{
  const {db,writer}=fixture(t);
  ensureFileInventory(db,()=>true);
  let seed=8127;
  const pick=limit=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%limit;
  const add=writer.prepare('INSERT INTO user_files VALUES(?,?,0,?,zeroblob(32))');
  const change=writer.prepare('UPDATE user_files SET size=? WHERE id=?');
  const attach=writer.prepare('INSERT INTO user_file_folders VALUES(?,?) ON CONFLICT(file) DO UPDATE SET folder=excluded.folder');
  const detach=writer.prepare('DELETE FROM user_file_folders WHERE file=?');
  const remove=writer.prepare('DELETE FROM user_files WHERE id=?');
  const exists=writer.prepare('SELECT 1 FROM user_files WHERE id=?');
  for(let n=0;n<40;n++){
    writer.exec('BEGIN IMMEDIATE');
    for(let i=0;i<32;i++){
      const id='file-'+pick(80);
      if(!exists.get(id))add.run(id,'owner-'+pick(5),pick(60));
      else switch(pick(5)){
        case 0: remove.run(id);break;
        case 1: change.run(pick(512),id);break;
        case 2: detach.run(id);break;
        default: attach.run(id,'f'+pick(12));
      }
    }
    checkFileInventory(writer);
    writer.exec(n%5===0?'ROLLBACK':'COMMIT');
    checkFileInventory(db);
  }
});
