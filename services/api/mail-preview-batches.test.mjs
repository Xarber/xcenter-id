// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {createPreviewBatches,MailboxBusy,previewBatchSize} from './mail-preview-batches.mjs';

function fixture(t,options={},parse){
  const dir=mkdtempSync(join(tmpdir(),'xid-mail-batches-'));
  const file=join(dir,'mail.db');
  const db=new DatabaseSync(file);
  const external=new DatabaseSync(file);
  db.exec(`CREATE TABLE inbox(id TEXT PRIMARY KEY, owner TEXT, body TEXT);
    CREATE INDEX by_owner ON inbox(owner);
    INSERT INTO inbox VALUES('a1','a','hello'),('a2','a','test'),('b1','b','other');`);
  let reads=0;
  const get=db.prepare('SELECT body AS text FROM inbox WHERE owner=? AND id=?');
  const reader=createPreviewBatches(db,async(owner,id)=>{
    reads++;
    const value=get.get(owner,id);
    if(parse)await parse();
    return value?{text:value.text}:null;
  },options);
  t.after(()=>{reader.close();db.close();external.close();rmSync(dir,{recursive:true});});
  const read=(owner='a',ids=['a1'])=>reader.read(owner,ids.map(id=>({id,size:1})));
  return {read,db,external,reader,reads:()=>reads};
}

test('repeated previews share parsing but never a mutable result, account or message order',async t=>{
  const {read,reads,external,db,reader}=fixture(t);
  const [a,b]=await Promise.all([read(),read()]);
  a[0].text='changed';
  assert.equal(b[0].text,'hello');
  assert.equal((await read())[0].text,'hello');
  assert.equal(reads(),1);
  external.exec("INSERT INTO inbox VALUES('b2','b','different')");
  db.exec("UPDATE inbox SET body='another' WHERE id='b1'");
  assert.equal((await read())[0].text,'hello');
  assert.equal(reads(),1);
  assert.deepEqual(await read('b',['a1']),[null]);
  assert.deepEqual(await read('a',['a2','a1']),[{text:'test'},{text:'hello'}]);
  assert.deepEqual(await read('a',['a1','a2']),[{text:'hello'},{text:'test'}]);
  db.exec('BEGIN IMMEDIATE');
  await assert.rejects(read(),MailboxBusy);
  db.exec('ROLLBACK');
  await assert.rejects(read('a',[]),MailboxBusy);
  await assert.rejects(read('a',Array(previewBatchSize+1).fill('a1')),MailboxBusy);
  reader.close();
  await assert.rejects(read(),MailboxBusy);
});

test('same and second-connection changes invalidate only matching MIME, even on owner change and ID reuse',async t=>{
  const {read,db,external,reads}=fixture(t);
  await read();
  external.exec("UPDATE inbox SET body='replacement' WHERE id='a1'");
  assert.equal((await read())[0].text,'replacement');
  db.exec("BEGIN; UPDATE inbox SET body='abort' WHERE id='a1'; ROLLBACK;");
  assert.equal((await read())[0].text,'replacement');
  assert.equal(reads(),2);
  external.exec("UPDATE inbox SET owner='b' WHERE id='a1'");
  assert.deepEqual(await read(),[null]);
  assert.equal((await read('b',['a1']))[0].text,'replacement');
  db.exec("DELETE FROM inbox WHERE owner='b'");
  assert.deepEqual(await read('b',['a1']),[null]);
  assert.equal(db.prepare("SELECT count(*) n FROM mail_content_epoch WHERE owner='b'").get().n,0);
  db.exec("INSERT INTO inbox VALUES('a1','a','new')");
  assert.equal((await read())[0].text,'new');
});

test('removing the final legacy message never resurrects its original epoch',async t=>{
  const {read,reader,external}=fixture(t);
  const initial=reader.current('b');
  assert.equal((await read('b',['b1']))[0].text,'other');
  external.exec("DELETE FROM inbox WHERE owner='b'");
  assert.notEqual(reader.current('b'),initial);
  assert.deepEqual(await read('b',['b1']),[null]);
});

test('time, bytes and entry limits bound reuse and overloaded work is rejected',async t=>{
  let time=0;
  const {read,reads}=fixture(t,{now:()=>time,maxEntries:1});
  await read();await read();
  assert.equal(reads(),1);
  time+=30_001;
  await read();await read('a',['a2']);await read();
  assert.equal(reads(),4);
  const tiny=fixture(t,{maxBytes:1});
  await tiny.read();await tiny.read();
  assert.equal(tiny.reads(),2);
  const busy=fixture(t,{reserve:()=>null});
  await assert.rejects(busy.read(),MailboxBusy);
  assert.equal(busy.reads(),0);
});

test('slow parsing cannot fill an unbounded reader list or cache after replacement',async t=>{
  const gate=Promise.withResolvers(),entered=Promise.withResolvers();
  const {read,reads,external}=fixture(t,{},()=>{entered.resolve();return gate.promise;});
  const active=Array.from({length:64},()=>read());
  await entered.promise;
  await assert.rejects(read(),MailboxBusy);
  external.exec("UPDATE inbox SET body='new' WHERE id='a1'");
  gate.resolve();
  await Promise.all(active);
  assert.equal((await read())[0].text,'new');
  assert.equal(reads(),2);
});
