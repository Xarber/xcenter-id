// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {openMailStore} from './mail-store.mjs';
import {mailboxPage,standardMailFolders} from './mailbox-views.mjs';
import {createMailPreviewCache} from './mail-preview-cache.mjs';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'xid-inventory-'));
  const accountsPath=join(dir,'accounts.sqlite'),mailPath=join(dir,'mail.sqlite');
  const db=new DatabaseSync(accountsPath);
  db.exec('CREATE TABLE identity_profiles(owner TEXT,username TEXT);');
  db.close();
  const configuration={storageKey:randomBytes(32).toString('hex'),inboundDomains:['mail.xcenter.it'],sealFolderNames:true};
  const inspect=new DatabaseSync(mailPath);
  let store;
  const open=()=>store=openMailStore({accountsPath,mailPath,configuration});
  const reopen=()=>{store.close();return open();};
  t.after(()=>{store?.close();inspect.close();rmSync(dir,{recursive:true,force:true});});
  return {store:open(),inspect,reopen};
}

test('reopening a mailbox preserves UIDNEXT and only backfills missing legacy UIDs',t=>{
  const {store,inspect,reopen}=fixture(t);
  for(let i=0;i<6;i++)assert.equal(store.notice('a',Buffer.from('fixture '+i)),true);
  const old=store.imapList('a','INBOX');
  const validity=store.imapValidity();
  const expected=store.imapNext();
  assert.equal(reopen().imapNext(),expected);
  inspect.exec("DELETE FROM mail_metadata WHERE name='itemsIndexed'; DELETE FROM mail_items WHERE uid IN (2,4)");
  const restored=reopen();
  assert.equal(restored.imapNext(),expected+2);
  assert.equal(restored.imapValidity(),validity);
  const after=restored.imapList('a','INBOX');
  assert.deepEqual(after.slice(0,4),old.filter(r=>![2,4].includes(r.uid)));
  assert.deepEqual(after.map(r=>r.id).sort(),old.map(r=>r.id).sort());
  assert.equal(reopen().imapNext(),expected+2);
});

test('inbox queries stay on indexed owner and message identifiers for pages and folder deletes',t=>{
  const prepare=t.mock.method(DatabaseSync.prototype,'prepare');
  const {inspect}=fixture(t);
  const queries=prepare.mock.calls.map(c=>c.arguments[0]).filter(sql=>
    sql.includes('ORDER BY i.received DESC,i.id LIMIT 101')||sql.startsWith('DELETE FROM inbox WHERE owner=? AND id=? AND'));
  prepare.mock.restore();
  assert.equal(queries.length,3);
  for(const sql of queries){
    const plan=inspect.prepare('EXPLAIN QUERY PLAN '+sql).all(...Array(sql.split('?').length-1).fill('sample')).map(p=>p.detail).join(' ');
    assert.doesNotMatch(plan,/\bSCAN\b|USE TEMP B-TREE/);
    assert.match(plan,/SEARCH m .*USING (?:COVERING )?INDEX .*\(id=\?\)/);
    if(sql.startsWith('SELECT'))assert.match(plan,/COVERING INDEX inbox_delivery/);
  }
});

test('sealed folders and inbox totals stay owner-scoped across moves, flags and deletes',async t=>{
  const {store}=fixture(t);
  for(const owner of ['a','b']){
    assert.ok(store.imapCreate(owner,'Receipts'));
    for(const folder of ['INBOX','Receipts','Archive']){
      assert.ok(store.imapAppend(owner,folder,Buffer.from('Subject: '+owner+' '+folder+'\r\n\r\nExample text')));
    }
  }
  const [{id}]=store.imapList('a','Receipts');
  assert.equal(store.imapFlags('b',id,['\\Seen']),false);
  assert.equal(store.imapFlags('a',id,['\\Seen']),true);
  const read=()=>mailboxPage(store,'a',new URLSearchParams('folder=*'));
  const first=await read();
  assert.equal(first.total,3);
  assert.equal(first.messages.every(m=>m.subject==='a '+m.folder),true);
  assert.deepEqual(first.folders.find(f=>f.name==='Receipts'),{name:'Receipts',total:1,unread:0});
  assert.equal(store.removeMany('a',[id],'INBOX'),0);
  assert.equal(store.removeMany('b',[id],'Receipts'),0);
  assert.ok(store.imapMove('a',id,'INBOX'));
  assert.equal(store.page('a').messages.length,2);
  assert.equal(store.removeMany('a',[id],'Receipts'),0);
  assert.equal(store.removeMany('a',[id],'INBOX'),1);
  const inventory=store.mailboxIndex('a',standardMailFolders);
  assert.equal(inventory.find(i=>i.name==='Receipts').rows.length,0);
  assert.equal((await read()).total,2);
  assert.equal(store.imapList('b','Receipts').length,1);
});
test('preview reuse cannot return deleted, inaccessible, modified or corrupted mail',async t=>{
  const {store,inspect}=fixture(t);
  const raw=Buffer.from('From: a@example.test\r\nSubject: Example summary\r\n\r\nSearch body');
  store.notice('a',raw,{verified:true});
  const [{id}]=store.imapList('a','INBOX');
  const query=new URLSearchParams('folder=*&q=search%20body');
  const read=async()=> (await mailboxPage(store,'a',query)).messages;
  const [message]=await read();
  assert.equal(message.subject,'Example summary');
  assert.equal(message.badges.verified,true);
  assert.equal(Object.hasOwn(message,'text'),false);
  assert.equal(store.preview('b',id),null);
  store.imapFlags('a',id,['\\Seen']);
  inspect.prepare('DELETE FROM inbox_trust WHERE id=?').run(id);
  const [updated]=await read();
  assert.equal(updated.badges.verified,false);
  assert.deepEqual(updated.flags,['\\Seen']);
  const bytes=inspect.prepare('SELECT envelope FROM inbox WHERE id=?').get(id).envelope;
  bytes[bytes.length-1]^=1;
  inspect.prepare('UPDATE inbox SET envelope=? WHERE id=?').run(bytes,id);
  await assert.rejects(read());
  assert.equal(store.remove('a',id),true);
  assert.deepEqual(await read(),[]);
  assert.equal(store.preview('a',id),null);
});

test('preview parser work is shared, owner-bound, expiring, size and entry limited',async()=>{
  let count=0,time=0;
  const cache=createMailPreviewCache({maxEntries:2,maxBytes:1500,now:()=>time,parse:async raw=>{
    count++;return {subject:raw.toString(),text:'Example'};
  }});
  const read=(id,owner='a',body='sample')=>cache.read(owner,id,Buffer.from(body));
  const result=await Promise.all([read('1'),read('1'),read('1')]);
  assert.equal(count,1);
  result[0].subject='changed';
  assert.equal((await read('1')).subject,'sample');
  await read('1','b');
  assert.equal(count,2);
  await read('1','a','other');await read('1');
  assert.equal(count,4);
  time+=120001;
  await read('1');await read('1');
  assert.equal(count,5);
  for(let i=0;i<2;i++)await read('2','a','a'.repeat(2000));
  assert.equal(count,7);
  cache.close();
});
