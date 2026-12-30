import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { handleInbox } from './mail-routes.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from './fixtures/database.mjs';
import { test } from 'node:test';
import nodemailer from 'nodemailer';
import { openMailStore } from './mail-store.mjs';
import { openEmailVerification } from './email-verification.mjs';
import { createInboundServer } from './smtp-inbound.mjs';

test('SMTP accepts registered destinations and aliases, rejects relay and isolates inboxes', async () => {
  const dir = mkdtempSync(join(tmpdir(),'authnjs-mail-'));
  const accountsPath = join(dir,'accounts.sqlite');
  const mailPath = join(dir,'mail.sqlite');
  const accounts = new DatabaseSync(accountsPath);
  accounts.exec("CREATE TABLE identity_profiles(owner TEXT,username TEXT); CREATE TABLE mailbox_aliases(local TEXT,owner TEXT,client TEXT,active INTEGER,created INTEGER); CREATE TABLE account_restrictions(owner TEXT,status TEXT); INSERT INTO identity_profiles VALUES ('alex-owner','alex');");
  accounts.close();
  const store = openMailStore({ accountsPath, mailPath, configuration:{
    legacyInboundDomains:{'old.example.org':'mail.xcenter.it','private.example.org':'hme.xcenter.it'},
    inboundDomains:['mail.xcenter.it','hme.xcenter.it'], supportAddresses:['support@id.xcenter.it','support@xcenter.it'],
    storageKey:randomBytes(32).toString('hex'),
  } });
  // TLS is deliberately disabled for this local synthetic test.
  const server = createInboundServer({ store,name:'mail.test',tls:{ disabledCommands:['STARTTLS','AUTH'] } });
  server.listen(0,'127.0.0.1');
  await once(server.server,'listening');
  const transport = nodemailer.createTransport({ host:'127.0.0.1',port:server.server.address().port,ignoreTLS:true });
  const send = (to) => transport.sendMail({from:'synthetic@example.test',to,subject:'Local test',text:'ciphertext check'});
  try {
    const alias = store.alias('alex-owner','test-client');
    assert.equal(store.resolveRecipient('alex@old.example.org'),'alex-owner');
    assert.equal(store.resolveRecipient('alex@private.example.org'),null);
    assert.equal(store.resolveRecipient(alias.split('@')[0]+'@private.example.org'),'alex-owner');
    assert.match(alias,/^[a-f0-9]{8}-[a-f0-9-]{27}@hme\.xcenter\.it$/);
    assert.equal(alias,store.alias('alex-owner','test-client'));
    await send('alex@mail.xcenter.it');
    await send(alias);
    const premium=store.premiumAlias('alex-owner','test-client');
    assert.match(premium,/^[a-z]+\.[a-z]+\.[a-f0-9]{6}@mail\.xcenter\.it$/);
    await send(premium);
    await assert.rejects(send('nobody@mail.xcenter.it'),{responseCode:550});
    await assert.rejects(send('someone@example.test'),{responseCode:550});
    const {messages} = store.page('alex-owner');
    assert.equal(messages.length,3);
    assert.ok(store.retrieve('alex-owner',messages[0].id).includes(Buffer.from('ciphertext check')));
    assert.equal(store.retrieve('different-owner',messages[0].id),null);
    assert.equal(store.remove('different-owner',messages[0].id),false);
    assert.equal(store.remove('alex-owner',messages[0].id),true);
    assert.equal(store.remove('alex-owner',messages[0].id),false);
    assert.equal(store.retrieve('alex-owner',messages[0].id),null);
    assert.equal(store.page('alex-owner').messages.length,2);
    assert.equal(store.aliases('alex-owner').length,2);
    assert.equal(store.aliases('different-owner').length,0);
    assert.equal(store.revokeAlias('different-owner',alias),false);
    assert.equal(store.resolveRecipient(alias),'alex-owner');
    assert.equal(store.revokeAlias('alex-owner',alias),true);
    assert.equal(store.resolveRecipient(alias),null);
    assert.equal(store.alias('alex-owner','test-client'),null);
    assert.equal(store.revokeAlias('alex-owner',premium),true);
    assert.equal(store.resolveRecipient(premium),null);
    await send('support@id.xcenter.it');
    await send('support@xcenter.it');
    await assert.rejects(send('alex@id.xcenter.it'),{responseCode:550});
    await assert.rejects(send('alex@xcenter.it'),{responseCode:550});
    assert.equal(store.listSupport().length,2);
    assert.ok(store.listSupport().every(item=>item.external));
    assert.equal((await store.readSupport(store.listSupport()[0].id)).canReply,true);
    assert.ok(!readFileSync(mailPath).includes(Buffer.from('ciphertext check')));
    for (let i=0;i<100;i++) assert.equal(store.receive(['alex@mail.xcenter.it'],Buffer.from('fixture')),true);
    const timestamps = new DatabaseSync(mailPath);
    timestamps.exec('UPDATE inbox SET received=1');
    timestamps.close();
    const first = store.page('alex-owner');
    assert.equal(first.messages.length,100);
    const [received,id] = first.nextCursor.split(':');
    assert.equal(store.remove('alex-owner',id),true);
    const next = store.page('alex-owner',{received:Number(received),id});
    assert.equal(next.messages.length,2);
    assert.equal(next.nextCursor,null);
    assert.ok(next.messages.every(row=>row.id>id));
    assert.deepEqual(store.page('different-owner',{received:Number(received),id}).messages,[]);
    const selected=next.messages.map(row=>row.id);
    assert.equal(store.removeMany('different-owner',selected),0);
    assert.equal(store.removeMany('alex-owner',selected),2);
    assert.equal(store.removeMany('alex-owner',selected),0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
    rmSync(dir,{recursive:true,force:true});
  }
});

test('email remains pending until the matching account uses its one-time verification link', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE verified_emails (owner TEXT,address TEXT PRIMARY KEY,verified INTEGER)');
  let sent, rejectDelivery;
  const service = openEmailVerification(db,{
    origin:'https://identity.example.test',
    send(message) { if(rejectDelivery)throw new Error('Fixture relay refused delivery'); sent = message; },
  });
  try {
    assert.deepEqual(await service.start('first','valid@example.test'),{ok:true});
    assert.equal(db.prepare('SELECT count(*) AS n FROM verified_emails').get().n,0);
    const link = new URL(sent.link);
    assert.equal(link.pathname,'/profile');
    assert.equal(service.pending('first').address,'valid@example.test');
    assert.equal(service.pending('second'),null);
    const token = new URLSearchParams(link.hash.slice(1)).get('verify-email');
    assert.equal(service.confirm('second',token),false);
    assert.equal(service.confirm('first',token),true);
    assert.equal(service.confirm('first',token),false);
    assert.equal(db.prepare('SELECT address FROM verified_emails').get().address,'valid@example.test');
    assert.equal(service.pending('first'),null);
    rejectDelivery=true;
    assert.equal((await service.start('second','other@example.test')).status,503);
    assert.equal(service.pending('second'),null);
  } finally { db.close(); }
});

test('inbox routes expose text and attachments to their owner and protect deletion', async (t) => {
  const id = '12345678-1234-1234-1234-123456789abc';
  const transport = nodemailer.createTransport({streamTransport:true, buffer:true});
  let {message} = await transport.sendMail({
    from:'sender@example.test',to:'reader@example.test',subject:'A document',
    html:'<p>Message text</p><img src="https://example.test/image.png" alt="">',
    attachments:[{filename:'report.txt',content:'document bytes'}],
  });
  const accounts = {
    current:req=>req.headers['x-test-account']?{owner:req.headers['x-test-account']}:null,
    allowsMutation:req=>req.headers.origin==='https://identity.example.test',
  };
  const mail = {
    page:(owner,cursor)=>({messages:owner==='reader'&&!cursor?[{id}]:[],nextCursor:owner==='reader'&&cursor?.id===id?'verified':null}),
    retrieve:owner=>owner==='reader'?message:null,
    remove:owner=>{if(owner==='reader')message=null;},
    removeMany:(owner,ids)=>{assert.deepEqual(ids,[id]);return owner==='reader'?1:0;},
  };
  const server = createServer((req,res)=>void handleInbox(req,res,new URL(req.url,'http://localhost').pathname,accounts,mail));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const root = 'http://127.0.0.1:'+server.address().port+'/account/inbox/'+id;
  const reader = {'X-Test-Account':'reader'};
  const list = root.slice(0,-id.length-1);
  const bulk=(owner,ids,origin='https://identity.example.test')=>fetch(list,{method:'DELETE',headers:{
    'X-Test-Account':owner,origin,'X-AuthNJS-Request':'account-consent','Content-Type':'application/json',
  },body:JSON.stringify({ids})});
  assert.equal((await bulk('reader',[id],'https://other.test')).status,403);
  assert.equal((await bulk('reader',Array(101).fill(id))).status,422);
  assert.equal((await bulk('reader',['malformed'])).status,422);
  assert.deepEqual(await (await bulk('reader',[id,id])).json(),{deleted:1});
  assert.deepEqual(await (await bulk('someone-else',[id])).json(),{deleted:0});
  assert.equal((await fetch(list+'?cursor=invalid',{headers:reader})).status,400);
  assert.deepEqual(await (await fetch(list+'?cursor=1:'+id,{headers:reader})).json(),{messages:[],nextCursor:'verified'});
  assert.equal((await fetch(root+'/view')).status,401);
  assert.equal((await fetch(root+'/view',{headers:{'X-Test-Account':'other'}})).status,404);
  const previews=await (await fetch(list,{headers:reader})).json();
  assert.deepEqual(previews.messages,[{id,subject:'A document',from:'sender@example.test',preview:'Message text'}]);
  assert.deepEqual((await (await fetch(list,{headers:{'X-Test-Account':'other'}})).json()).messages,[]);
  const response = await fetch(root+'/view',{headers:reader});
  assert.equal(response.headers.get('cache-control'),'no-store');
  const view = await response.json();
  assert.match(view.text,/Message text/);
  assert.equal(view.html,undefined);
  assert.deepEqual(view.formattedBody,{version:1,blocks:[{kind:'paragraph',runs:[{text:'Message text'}]}]});
  assert.deepEqual(view.badges,{admin:false,verified:false});
  assert.doesNotMatch(JSON.stringify(view.formattedBody),/image\.png/);
  assert.equal(view.attachments[0].name,'report.txt');
  assert.equal(view.attachments[0].sha256,createHash('sha256').update('document bytes').digest('hex'));
  assert.deepEqual(await (await fetch(root+'/attachments/0?metadata=1',{headers:reader})).json(),view.attachments[0]);
  const attachment = await fetch(root+'/attachments/0',{headers:reader});
  assert.equal(attachment.headers.get('content-disposition'),'attachment; filename="attachment-1"');
  assert.equal(await attachment.text(),'document bytes');
  assert.equal((await fetch(root,{method:'DELETE',headers:reader})).status,403);
  assert.equal((await fetch(root,{method:'DELETE',headers:{
    ...reader,Origin:'https://identity.example.test','X-AuthNJS-Request':'account-consent',
  }})).status,200);
  assert.equal((await fetch(root+'/view',{headers:reader})).status,404);
});

test('message previews and attachments recheck the session and a deleted message stays deleted',async t=>{
  const id='12345678-1234-1234-1234-123456789abc';
  const {message}=await nodemailer.createTransport({streamTransport:true,buffer:true}).sendMail({
    from:'sender@example.test',to:'reader@example.test',subject:'Private subject',html:'<strong>Private message</strong>',
    attachments:[{filename:'private.txt',content:'Private attachment'}],
  });
  let revoked=false,removed=false,revision=1;
  const accounts={current:()=>({owner:revoked?'different':'reader'})};
  const mail={
    page:()=>({messages:[{id}]}),
    mailboxRevision:()=>revision,
    retrieve:owner=>{assert.equal(owner,'reader');revoked=!removed;revision++;return message;},
    messageState:()=>removed?null:{id},
  };
  const server=createServer((req,res)=>void handleInbox(req,res,new URL(req.url,'http://localhost').pathname,accounts,mail));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const inbox='http://127.0.0.1:'+server.address().port+'/account/inbox';
  for(const deleted of [false,true]){
    removed=deleted;
    for(const path of [`/${id}/view`,`/${id}/attachments/0`,`/${id}/attachments/0?metadata=1`,'']){
      revoked=false;
      const response=await fetch(inbox+path);
      assert.equal(response.status,!removed?403:path?404:200,path);
      assert.equal(response.headers.get('cache-control'),'no-store');
      if(removed&&!path)assert.deepEqual((await response.json()).messages,[]);
      else assert.doesNotMatch(await response.text(),/private|sender@example/i);
    }
  }
});

test('outgoing formatting escapes markup and attachments use verified bytes', async () => {
  const { composeContent } = await import('./mail-compose.mjs');
  const text = '<strong>literal</strong> **bold** _italic_';
  const mail = composeContent(text,{formatted:true,attachment:{name:'example.txt',content:'YWJj'}});
  assert.equal(mail.text,text);
  assert.equal(mail.html,'&lt;strong&gt;literal&lt;/strong&gt; <strong>bold</strong> <em>italic</em>');
  assert.equal(mail.attachments[0].content.toString(),'abc');
  assert.equal(composeContent(text,{attachment:{name:'example.txt',content:'YWJj==='}}),null);
  assert.equal(composeContent(text,{attachment:{name:'unsafe/name',content:'YWJj'}}),null);
});

test('dashboard mailbox uses IMAP folders and flags, with account-scoped drafts and deletion',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'authnjs-mail-dashboard-'));
  const accountsPath=join(dir,'accounts.sqlite');
  const db=new DatabaseSync(accountsPath);
  db.exec("CREATE TABLE identity_profiles(owner TEXT,username TEXT); CREATE TABLE mailbox_aliases(local TEXT,owner TEXT,client TEXT,active INTEGER,created INTEGER); CREATE TABLE account_restrictions(owner TEXT,status TEXT); INSERT INTO identity_profiles VALUES ('reader','reader');");
  db.close();
  const mail=openMailStore({accountsPath,mailPath:join(dir,'mail.sqlite'),configuration:{inboundDomains:['mail.xcenter.it'],storageKey:randomBytes(32).toString('hex')}});
  t.after(()=>{mail.close();rmSync(dir,{recursive:true,force:true});});
  const transport=nodemailer.createTransport({streamTransport:true,buffer:true});
  const {message}=await transport.sendMail({from:'sender@example.test',to:'reader@mail.xcenter.it',subject:'Meeting files',text:'Agenda for Thursday',attachments:[{filename:'agenda.txt',content:'agenda'}]});
  assert.ok(mail.receive(['reader@mail.xcenter.it'],message,{verified:true}));
  const [{id}]=mail.imapList('reader','INBOX');
  const accounts={current:req=>({owner:req.headers['x-test-account']??'reader'}),allowsMutation:req=>req.headers.origin==='https://identity.example.test',
    username:owner=>owner,mailboxSender:(owner,from)=>from===owner+'@mail.xcenter.it'};
  const server=createServer((req,res)=>void handleInbox(req,res,new URL(req.url,'http://localhost').pathname,accounts,mail));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const root='http://127.0.0.1:'+server.address().port+'/account/inbox';
  async function request(path='',payload,method=payload?'POST':'GET',owner='reader'){
    const response=await fetch(root+path,{method,headers:{'X-Test-Account':owner,origin:'https://identity.example.test','Content-Type':'application/json','X-AuthNJS-Request':'account-consent'},body:payload?JSON.stringify(payload):undefined});
    return [response.status,await response.json()];
  }
  const [status,initial]=await request('?folder=INBOX&filter=attachments&q=thursday');
  assert.equal(status,200);
  assert.equal(initial.total,1);
  assert.equal(initial.messages[0].sha256,createHash('sha256').update(message).digest('hex'));
  assert.equal(initial.messages[0].badges.verified,true);
  assert.equal((await request('?folder=INBOX&filter=flagged'))[1].total,0);
  assert.deepEqual(await request('',{ids:[id],action:'flagged',enabled:true},'PATCH','other'),[200,{updated:0}]);
  assert.equal((await request('',{ids:[id],action:'constructor',enabled:true},'PATCH'))[0],422);
  assert.equal((await fetch(root,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:[id],action:'move',folder:'Trash'})})).status,403);
  assert.deepEqual(await request('',{ids:[id],action:'flagged',enabled:true},'PATCH'),[200,{updated:1}]);
  assert.equal((await request('?folder=INBOX&filter=flagged'))[1].total,1);
  assert.deepEqual(await request('',{ids:[id],action:'move',folder:'Archive'},'PATCH'),[200,{updated:1}]);
  assert.equal(mail.imapList('reader','INBOX').length,0);
  assert.equal(mail.imapList('reader','Archive')[0].flags.includes('\\Flagged'),true);
  assert.equal((await request(''))[1].messages.length,0);
  assert.deepEqual(await request('',{ids:[id],folder:'Trash'},'DELETE'),[200,{deleted:0}]);

  assert.deepEqual(await request('/folders',{action:'create',name:'Projects'}),[200,{ok:true}]);
  assert.deepEqual(await request('',{ids:[id],action:'move',folder:'Projects'},'PATCH'),[200,{updated:1}]);
  assert.equal((await request('/folders',{action:'delete',name:'Projects'}))[0],409);
  assert.deepEqual(await request('/folders',{action:'rename',name:'Projects',next:'Work'}),[200,{ok:true}]);
  assert.equal((await request('?folder=Work'))[1].messages[0].id,id);

  const [saved,draft]=await request('/drafts',{subject:'Note',text:'**Draft**',formatted:true});
  assert.equal(saved,201);
  assert.equal(mail.imapList('reader','Drafts')[0].flags.includes('\\Draft'),true);
  assert.equal((await request('?folder=Drafts&filter=unread'))[1].total,0);
  assert.equal((await request('?folder=Drafts'))[1].folders.find(f=>f.name==='Drafts').unread,0);
  assert.equal((await request('/'+draft.id+'/view'))[1].formatted,true);
  assert.equal((await request('/drafts',{id:draft.id,subject:'Other account'},'POST','other'))[0],409);
  const [updated,revision]=await request('/drafts',{id:draft.id,to:'sender@example.test',subject:'Revised note',text:'Ready'});
  assert.equal(updated,201);
  assert.equal((await request('?folder=Drafts&filter=read'))[1].messages[0].id,revision.id);
  assert.equal((await request('/'+revision.id+'/view'))[1].toAddress,'sender@example.test');
  assert.equal((await request('/'+draft.id+'/view'))[0],404);
  assert.equal(mail.saveSent('reader',message,revision.id),true);
  assert.equal(mail.imapList('reader','Drafts').length,0);
  assert.equal(mail.imapList('reader','Sent')[0].flags.includes('\\Seen'),true);

  assert.deepEqual(await request('',{ids:[id],action:'move',folder:'Trash'},'PATCH'),[200,{updated:1}]);
  assert.deepEqual(await request('',{ids:[id],folder:'Trash'},'DELETE'),[200,{deleted:1}]);
  assert.equal((await request('/'+id+'/view'))[0],404);
  assert.equal(mail.imapList('reader','Trash').length,0);
});
test('encrypted custom folder names preserve IMAP, dashboard moves, old labels and account boundaries',t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-folder-'));
  const accountsPath=join(dir,'accounts.sqlite'),mailPath=join(dir,'mail.sqlite');
  const accounts=new DatabaseSync(accountsPath);
  accounts.exec('CREATE TABLE identity_profiles(owner TEXT,username TEXT); CREATE TABLE mailbox_aliases(local TEXT,owner TEXT,client TEXT,active INTEGER,created INTEGER); CREATE TABLE account_restrictions(owner TEXT,status TEXT);');
  accounts.close();
  const configuration={storageKey:randomBytes(32).toString('hex'),inboundDomains:['mail.xcenter.it']};
  const open=sealFolderNames=>openMailStore({accountsPath,mailPath,configuration:{...configuration,sealFolderNames}});
  const legacy=open(false);
  assert.equal(legacy.imapCreate('alice','Existing'),true);
  legacy.close();
  let mail=open(true);
  const raw=new DatabaseSync(mailPath);
  t.after(()=>{raw.close();mail.close();rmSync(dir,{recursive:true,force:true});});
  const label='Sensitive client',next='Private project';
  for(const owner of ['alice','bob']){
    assert.ok(mail.imapCreate(owner,label));
    assert.equal(mail.imapCreate(owner,label),false);
    mail.imapSubscription(owner,label,true);
    assert.ok(mail.imapAppend(owner,label,Buffer.from('Subject: Example\r\n\r\nFixture')));
  }
  assert.ok(mail.imapCreate('alice',label+'/Invoices'));
  assert.equal(mail.imapFolderChange('alice',label,next),false);
  assert.ok(mail.imapFolderChange('alice',label+'/Invoices'));
  assert.deepEqual(mail.imapFolders('alice'),['Existing',label]);
  assert.ok(mail.imapFolderChange('alice',label,next));
  assert.deepEqual(mail.imapSubscriptions('alice'),{[next]:true});
  assert.equal(mail.imapFolderChange('alice',next),false);
  const [{id}]=mail.imapList('alice',next);
  assert.equal(mail.messageState('alice',id).folder,next);
  assert.equal(mail.messageState('bob',id),null);
  assert.equal(mail.updateMessages('alice',[id],{folder:'INBOX'}),1);
  assert.ok(mail.imapMove('alice',id,next));
  assert.equal(mail.updateMessages('alice',[id],{folder:next}),1);
  for(const table of ['mail_folders','mail_items','mail_folder_labels','mail_subscriptions']){
    assert.doesNotMatch(JSON.stringify(raw.prepare('SELECT * FROM '+table).all()),/Sensitive client|Private project|Invoices/);
  }
  mail.close();
  mail=open(false);
  assert.deepEqual(mail.imapFolders('alice'),['Existing',next]);
  assert.equal(mail.removeMany('alice',[id],next),1);
  assert.ok(mail.imapFolderChange('alice',next));
  assert.deepEqual(mail.imapSubscriptions('alice'),{});
  assert.deepEqual(mail.imapFolders('bob'),[label]);
  raw.exec("UPDATE mail_folder_labels SET envelope='corrupt' WHERE owner='bob'");
  assert.throws(()=>mail.imapFolders('bob'),/verified/);
});
