import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {openMailCredentials} from './mail-credentials.mjs';
import {createHostedDav} from './hosted-dav.mjs';

test('hosted DAV discovers collections, isolates owners and shares revocable app passwords',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-dav-'));
  const database=join(dir,'accounts.sqlite');
  const db=new DatabaseSync(database);
  db.exec(`CREATE TABLE accounts(id);
    CREATE TABLE identity_profiles(username,owner);
    CREATE TABLE account_restrictions(owner);
    INSERT INTO accounts VALUES ('a'),('b');
    INSERT INTO identity_profiles VALUES ('alice','a'),('bob','b');`);
  const credentials=openMailCredentials(database);
  const a=credentials.create('a','Phone');
  const b=credentials.create('b','Laptop');
  const dav=createHostedDav({database,key:randomBytes(32)});
  const server=createServer((req,res)=>void dav.handle(req,res,req.url).catch(()=>res.writeHead(500).end()));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    dav.close();credentials.close();db.close();rmSync(dir,{recursive:true});
  });
  const call=(path,method,credential=a,user='alice',body,headers={})=>fetch('http://127.0.0.1:'+server.address().port+path,{
    method,body,redirect:'manual',headers:{Authorization:'Basic '+Buffer.from(user+'@mail.xcenter.it:'+credential.password).toString('base64'),...headers}
  });
  const discovery=await call('/.well-known/caldav','GET');
  assert.equal(discovery.status,308);
  assert.equal(discovery.headers.get('location'),'/dav/calendar/');
  assert.match(await (await call('/dav/calendar/','PROPFIND')).text(),/calendar-home-set/);
  const event='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:one\r\nSUMMARY:Lunch\r\nDTSTART:20260101T123000Z\r\nDTSTAMP:20260101T000000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const eventPath='/dav/calendar/default/one.ics';
  const created=await call(eventPath,'PUT',a,'alice',event,{'Content-Type':'text/calendar','If-None-Match':'*'});
  const account={owner:'a',kind:'caldav'};
  const read={name:'one.ics',method:'GET',limit:524288,stillAllowed:()=>true};
  assert.equal((await dav.transport(account,read)).body.toString(),event);
  assert.equal((await dav.transport({...account,owner:'b'},read)).status,404);
  assert.equal((await dav.transport(account,{...read,stillAllowed:()=>false})).status,403);
  const write={...read,method:'PUT',body:event,headers:{'Content-Type':'text/calendar','If-Match':'"stale"'}};
  assert.equal((await dav.transport(account,write)).status,412);
  assert.equal(created.status,201);
  assert.equal((await call(eventPath,'GET',b,'bob')).status,404);
  assert.equal(await (await call(eventPath,'GET')).text(),event);
  assert.equal((await call(eventPath,'PUT',a,'alice',event,{'Content-Type':'text/calendar','If-Match':'"stale"'})).status,412);
  assert.match(await (await call('/dav/calendar/default/','REPORT',a,'alice',
    '<c:calendar-multiget xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:d="DAV:"><d:prop><c:calendar-data/></d:prop><d:href>'+eventPath+'</d:href></c:calendar-multiget>')).text(),/UID:one/);
  const card='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:card\r\nFN:Alice\r\nEND:VCARD\r\n';
  assert.equal((await call('/dav/contacts/default/card.vcf','PUT',a,'alice',card,{'Content-Type':'text/vcard'})).status,201);
  assert.equal(dav.dashboard('a','calendar')[0].title,'Lunch');
  assert.equal(dav.dashboard('a','contacts')[0].title,'Alice');
  assert.deepEqual(dav.dashboard('b','contacts'),[]);
  const {parseAddressBook}=await import('./dav-friend-links.mjs');
  const book={owner:'a',kind:'carddav',endpoint:'https://example.test/dav/contacts/default/'};
  const cards=await dav.transport(book,{method:'REPORT',headers:{Depth:'1'},limit:524288,
    body:'<c:addressbook-query xmlns:c="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:prop><c:address-data/></d:prop><c:filter/></c:addressbook-query>',
    stillAllowed:()=>true});
  assert.equal(cards.status,207);
  assert.deepEqual(parseAddressBook(book,cards.body).contacts,[{name:'card.vcf',uid:'card',label:'Alice',ambiguous:false}]);
  assert.equal((await call('/dav/contacts/default/card.vcf','DELETE',a,'alice',undefined,{Origin:'https://example.test'})).status,403);
  assert.ok(credentials.revoke('a',a.id));
  assert.equal((await call(eventPath,'GET')).status,401);
  assert.equal((await call('/dav/contacts/default/card.vcf','GET')).status,401);
});
