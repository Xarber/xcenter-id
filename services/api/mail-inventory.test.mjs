// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
import {handleInbox} from './mail-routes.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {openMailStore} from './mail-store.mjs';
import {mailboxPage,standardMailFolders} from './mailbox-views.mjs';
import {createMailPreviewCache} from './mail-preview-cache.mjs';
import {MailboxBusy} from './mail-preview-batches.mjs';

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
    sql.includes('ORDER BY i.received DESC,i.id LIMIT 10')||sql.startsWith('DELETE FROM inbox WHERE owner=? AND id=? AND'));
  prepare.mock.restore();
  assert.equal(queries.length,4);
  for(const sql of queries){
    const plan=inspect.prepare('EXPLAIN QUERY PLAN '+sql).all(...Array(sql.split('?').length-1).fill('sample')).map(p=>p.detail).join(' ');
    assert.doesNotMatch(plan,/\bSCAN\b|USE TEMP B-TREE/);
    assert.match(plan,/SEARCH m .*USING (?:COVERING )?INDEX .*\(id=\?\)/);
    if(sql.startsWith('SELECT'))assert.match(plan,/COVERING INDEX inbox_delivery/);
  }
});

test('a concurrent final deletion restarts the projection before it returns any mail',async t=>{
  const {store}=fixture(t);
  store.notice('a',Buffer.from('Subject: Before deletion\r\n\r\nBody'));
  const original=store.previewBatch;
  store.previewBatch=async(owner,rows)=>{
    const data=await original(owner,rows);
    assert.equal(store.remove(owner,rows[0].id),true);
    return data;
  };
  const page=await mailboxPage(store,'a',new URLSearchParams('folder=INBOX'));
  assert.equal(page.total,0);
  assert.deepEqual(page.messages,[]);
  assert.equal(page.folders[0].total,0);
});

test('a busy inbox provides a retry time and a revoked session cannot receive previews',async t=>{
  const {store}=fixture(t);
  store.notice('a',Buffer.from('Subject: Private subject\r\n\r\nBody'));
  let session={owner:'a'};
  const read=async()=>{
    const req={method:'GET',url:'/account/inbox?folder=INBOX'};
    const res={setHeader(key,value){this[key]=value;},writeHead(status){this.status=status;return this;},
      end(body){this.body=body;}};
    await handleInbox(req,res,'/account/inbox',{current:()=>session},store);
    assert.doesNotMatch(res.body,/Private subject/);
    return res;
  };
  const original=store.previewBatch;
  store.previewBatch=()=>{throw new MailboxBusy();};
  const busy=await read();
  assert.equal(busy.status,429);
  assert.equal(busy['Retry-After'],'2');
  store.previewBatch=async(...args)=>{
    const result=await original(...args);
    session=null;
    return result;
  };
  assert.equal((await read()).status,403);
});

test('page pressure is bounded before expanding rows and disconnected readers stop waiting',async t=>{
  const {store}=fixture(t);
  for(let n=0;n<26;n++)store.notice('a',Buffer.from('Subject: Example '+n+'\r\n\r\nBody'));
  const gate=Promise.withResolvers(),entered=Promise.withResolvers();
  const scan=t.mock.method(store,'mailboxIndex');
  let started=0;
  const original=store.previewBatch;
  store.previewBatch=async(...args)=>{
    if(++started===16)entered.resolve();
    await gate.promise;
    return original(...args);
  };
  const params=new URLSearchParams('folder=INBOX');
  const read=(res={})=>mailboxPage(store,'a',params,res);
  const responses=Array.from({length:16},()=>new EventEmitter());
  const active=responses.map(read);
  await entered.promise;
  const waiting=Array.from({length:40},()=>new EventEmitter());
  const aborted=waiting.map(res=>assert.rejects(read(res),MailboxBusy));
  await assert.rejects(read(),MailboxBusy);
  assert.equal(scan.mock.callCount(),16);
  for(const res of waiting)res.emit('close');
  await Promise.all(aborted);
  const recovered=read();
  responses[0].destroyed=true;
  const disconnected=assert.rejects(active[0],MailboxBusy);
  gate.resolve();
  await disconnected;
  assert.equal((await recovered).total,26);
  assert.equal((await Promise.all(active.slice(1))).length,15);
  assert.equal(started,33);
  assert.equal(scan.mock.callCount(),17);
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

test('one burst reuses raw inventory only until the next turn or a local or external write',async t=>{
  const {store,inspect}=fixture(t);
  const raw=Buffer.from('Subject: Example\r\n\r\nBody');
  for(const name of ['a','b'])store.notice(name,raw);
  const statement=inspect.prepare('SELECT 1');
  const prototype=Object.getPrototypeOf(statement);
  const all=t.mock.method(prototype,'all'),iterate=t.mock.method(prototype,'iterate');
  const reads=()=>[...all.mock.calls,...iterate.mock.calls].filter(call=>call.this.source.includes('SELECT m.uid,m.folder,m.flags')).length;
  const get=owner=>store.mailboxIndex(owner,standardMailFolders)[0].rows[0];
  const first=get('a');
  first.flags.push('fake');
  first.id='mutated';
  const original=get('a');
  assert.deepEqual(original.flags,[]);
  assert.notEqual(original.id,first.id);
  assert.equal(reads(),1);
  assert.notEqual(get('b').id,original.id);
  assert.equal(reads(),2);
  store.imapFlags('a',original.id,['\\Seen']);
  assert.deepEqual(get('a').flags,['\\Seen']);
  assert.equal(reads(),3);
  inspect.prepare('UPDATE mail_items SET flags=? WHERE id=?').run('[]',original.id);
  assert.deepEqual(get('a').flags,[]);
  assert.equal(reads(),4);
  await new Promise(resolve=>setImmediate(resolve));
  get('a');
  assert.equal(reads(),5);
});

test('one visible-page badge query checks membership separately from preview reuse',async t=>{
  const {store,inspect}=fixture(t);
  const raw=Buffer.from('Subject: Example\r\n\r\nBody');
  for(let n=0;n<55;n++)store.notice('a',raw,{verified:true,admin:n%2===0});
  store.notice('b',raw,{admin:true});
  const get=()=>mailboxPage(store,'a',new URLSearchParams());
  const single=t.mock.method(store,'trust');
  const page=await get();
  assert.equal(page.messages.length,50);
  assert.equal(single.mock.callCount(),0);
  assert.ok(page.messages.every(item=>item.badges.verified));
  const other=store.imapList('b','INBOX')[0].id;
  assert.equal(store.pageTrust('a',[other]).size,0);
  const id=page.messages[0].id;
  inspect.prepare('DELETE FROM inbox_trust WHERE id=?').run(id);
  assert.deepEqual((await get()).messages[0].badges,{verified:false,admin:false});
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

function draftSync(store,mutation,owner='a',allowed=true,endpoint='draft-sync',method='POST'){
  const req=Readable.from([Buffer.from(JSON.stringify(mutation))]);
  req.headers={'content-type':'application/json','x-authnjs-request':'account-consent'};
  req.url='/account/inbox/'+endpoint;
  req.method=method;
  const session={current:()=>({owner}),allowsMutation:()=>allowed,username:()=>owner,
    mailboxSender:(account,from)=>from===account+'@mail.xcenter.it'};
  const result={};
  const res={writeHead(code){result.status=code;return this;},end(text){result.body=JSON.parse(text);}};
  return handleInbox(req,res,req.url,session,store).then(()=>result);
}
const pendingDraft=()=>({owner:'a',operation:randomUUID(),issued:Date.now(),action:'create',subject:'Plan for tomorrow',to:'',
  formatted:true,text:'**Keep this content in a draft**',attachment:{name:'notes.txt',content:'SGk='}});

test('draft sync is owner-bound, idempotent after a lost response and never re-creates sent or deleted mail',async t=>{
  const {store,inspect,reopen}=fixture(t);
  const draft=pendingDraft();
  const saved=await draftSync(store,draft);
  assert.equal(saved.status,201);
  assert.equal(saved.body.operation,draft.operation);
  assert.equal(saved.body.owner,draft.owner);
  const next=reopen();
  assert.deepEqual(await draftSync(next,draft),saved);
  assert.equal(next.imapList('a','Drafts').length,1);
  assert.deepEqual(next.imapList('a','Drafts')[0].flags.sort(),['\\Draft','\\Seen']);
  // Retrying a confirmed save must not undo a subsequent user flag change.
  assert.ok(next.imapFlags('a',saved.body.id,['\\Draft']));
  assert.deepEqual(await draftSync(next,draft),saved);
  assert.deepEqual(next.imapList('a','Drafts')[0].flags,['\\Draft']);
  assert.equal(next.imapList('a','INBOX').length,0);
  assert.equal(next.imapList('a','Sent').length,0);
  assert.equal((await draftSync(next,{...draft,text:'substitution'})).status,412);
  assert.equal((await draftSync(next,{...draft,attachment:{name:'other',content:'AA=='}})).status,412);
  assert.equal((await draftSync(next,draft,'b')).status,403);
  const change={...pendingDraft(),action:'update',subject:'Revised',id:saved.body.id};
  const replaced=await draftSync(next,change);
  assert.equal(replaced.status,201);
  assert.deepEqual(next.imapList('a','Drafts')[0].flags.sort(),['\\Draft','\\Seen']);
  assert.notEqual(replaced.body.id,saved.body.id);
  assert.deepEqual(await draftSync(next,draft),saved);
  assert.deepEqual(await draftSync(next,change),replaced);
  assert.equal((await draftSync(next,{...change,operation:randomUUID()})).status,412);
  assert.equal(next.imapList('a','Drafts').length,1);
  assert.ok(next.saveSent('a',Buffer.from('From: a@example.invalid\r\n\r\nSent copy'),replaced.body.id));
  assert.deepEqual(await draftSync(next,change),replaced);
  assert.equal(next.imapList('a','Drafts').length,0);
  assert.equal(next.imapList('a','Sent').length,1);
  const receipts=()=>inspect.prepare('SELECT * FROM mail_draft_receipts').all();
  assert.equal(receipts().length,2);
  assert.ok(!JSON.stringify(receipts()).includes(draft.subject));
  next.removeAccount('a');
  assert.equal(receipts().length,0);
});

test('queued drafts reject invalid ownership, origin, sender, operation, dates, attachments and unsupported methods',async t=>{
  const {store,inspect}=fixture(t);
  const draft=pendingDraft();
  assert.equal((await draftSync(store,draft,'a',false)).status,403);
  assert.equal((await draftSync(store,draft,'a',true,'draft-sync','GET')).status,405);
  for(const change of [{operation:''},{action:'delete'},{id:randomUUID()},{text:0},{from:'b@mail.xcenter.it'},
    {subject:'line\nbreak'},{attachment:{name:'abc',content:'?'}}])
    assert.equal((await draftSync(store,{...draft,...change})).status,422);
  for(const issued of [Date.now()-91*86400000,Date.now()+2*86400000])
    assert.equal((await draftSync(store,{...draft,issued})).status,412);
  assert.equal(store.imapList('a','Drafts').length,0);
  assert.equal((await draftSync(store,{subject:'Online',text:'Hi'},'a',true,'drafts')).status,201);
  assert.equal(inspect.prepare('SELECT count(*) n FROM mail_draft_receipts').get().n,0);
});
