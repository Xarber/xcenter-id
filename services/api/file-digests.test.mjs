import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {openFileDigests} from './file-digests.mjs';

test('file digests coalesce streamed reads, survive reopening and are encrypted at rest',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE user_files(id TEXT PRIMARY KEY,envelope BLOB); INSERT INTO user_files VALUES ('old-file',x'66')");
  const key=randomBytes(32);
  const digests=openFileDigests(db,key,'user_files');
  const block=Buffer.alloc(512*1024,9);
  const row={id:'old-file',owner:'fixture',size:block.length*18,envelope:Buffer.from('f')};
  const hash=createHash('sha256');
  for(let i=0;i<18;i++)hash.update(block);
  const expected=hash.digest('hex');
  let runs=0;
  function* chunks(){
    runs++;
    for(let i=0;i<18;i++)yield block;
  }
  assert.deepEqual(await Promise.all([
    digests.get(row,chunks,()=>true),
    digests.get(row,chunks,()=>true),
  ]),[expected,expected]);
  assert.equal(runs,1);
  const envelope=Buffer.from(db.prepare('SELECT envelope FROM file_content_digests').get().envelope);
  assert.equal(envelope.length,60);
  assert.equal(envelope.includes(Buffer.from(expected,'hex')),false);
  assert.equal(await openFileDigests(db,key,'user_files').get(row,chunks,()=>true),expected);
  assert.equal(runs,1);
  await assert.rejects(digests.get({...row,owner:'another'},chunks,()=>true));
  db.prepare('DELETE FROM user_files WHERE id=?').run(row.id);
  assert.equal(db.prepare('SELECT count(*) AS total FROM file_content_digests').get().total,0);
});
test('a concurrent replacement cannot publish a digest for the previous contents',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE user_files(id TEXT PRIMARY KEY,envelope BLOB); INSERT INTO user_files VALUES ('entry',x'61')");
  const digests=openFileDigests(db,randomBytes(32),'user_files');
  const row={id:'entry',owner:'fixture',size:1,envelope:Buffer.from('a')};
  let checked=0;
  assert.equal(await digests.get(row,()=>[row.envelope],()=>{
    if(checked++)return false;
    db.exec("UPDATE user_files SET envelope=x'62'");
    return true;
  }),null);
  assert.equal(db.prepare('SELECT count(*) n FROM file_content_digests').get().n,0);
  const updated={...row,envelope:Buffer.from('b')};
  assert.equal(await digests.get(updated,()=>[updated.envelope],()=>true),createHash('sha256').update('b').digest('hex'));
});
