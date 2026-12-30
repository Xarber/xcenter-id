// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {serviceWriteBatch} from './service-write-batch.mjs';

function setup(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('CREATE TABLE entries(id INTEGER PRIMARY KEY)');
  const insert=db.prepare('INSERT INTO entries VALUES(?)');
  const values=()=>db.prepare('SELECT id FROM entries ORDER BY id').all().map(row=>row.id);
  let commits=0;
  const group=serviceWriteBatch({
    exec(sql){db.exec(sql);if(sql==='COMMIT')commits++;},
    get isTransaction(){return db.isTransaction;},
  });
  return {db,values,commits:()=>commits,write:id=>{insert.run(id);},...group};
}

test('one commit per turn and app, at most eight writes, with no early acknowledgement',async t=>{
  const {db,submit,commits,values,write,flush}=setup(t);
  const saves=Array.from({length:7},(_,i)=>submit('a',()=>write(i)).then(()=>assert.ok(!db.isTransaction)));
  assert.deepEqual(values(),[]);
  saves.push(submit('a',()=>write(7)));
  assert.equal(commits(),1);
  saves.push(submit('a',()=>write(8)),submit('b',()=>write(9)));
  assert.equal(commits(),2);
  flush();
  await Promise.all(saves);
  assert.equal(commits(),3);
  assert.equal(values().length,10);
});

test('one conflicting revision or revoked credential rolls back only its own effects',async t=>{
  const {submit,commits,values,write}=setup(t);
  let approved=true;
  const outcomes=Promise.allSettled([
    submit('a',()=>write(1)),
    submit('a',()=>{write(2);write(1);}),
    submit('a',()=>{if(!approved)throw Error('revoked');write(3);}),
    submit('a',()=>write(4)),
  ]);
  approved=false;
  const result=await outcomes;
  assert.deepEqual(result.map(r=>r.status),['fulfilled','rejected','rejected','fulfilled']);
  assert.match(result[2].reason.message,/revoked/);
  assert.deepEqual(values(),[1,4]);
  assert.equal(commits(),1);
});

test('failed durable commit rejects the whole batch and permits a later retry',async t=>{
  const {db,submit,values,write}=setup(t);
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE child(id REFERENCES entries(id) DEFERRABLE INITIALLY DEFERRED)');
  const outcomes=await Promise.allSettled([submit('a',()=>write(1)),submit('a',()=>{db.exec('INSERT INTO child VALUES(2)');})]);
  assert.ok(outcomes.every(row=>row.status==='rejected'));
  assert.equal(db.isTransaction,false);
  assert.deepEqual(values(),[]);
  await submit('a',()=>write(1));
  assert.deepEqual(values(),[1]);
});
