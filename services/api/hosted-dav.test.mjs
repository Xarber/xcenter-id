import {accountMetadata} from './account-metadata.mjs';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {stageDavResources} from './dav-resources.mjs';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {openMailCredentials} from './mail-credentials.mjs';
import {openDavAccounts} from './dav-accounts.mjs';
import {createDelegatedDavRoutes} from './dav-delegated.mjs';
import {createHostedDav} from './hosted-dav.mjs';
import {identityDomain} from './service-domains.mjs';

test('hosted DAV discovers collections, isolates owners and shares revocable app passwords',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-dav-'));
  const database=join(dir,'accounts.sqlite');
  const db=new DatabaseSync(database);
  db.exec(`CREATE TABLE accounts(id);
    CREATE TABLE identity_profiles(username,owner);
    CREATE TABLE account_restrictions(owner);
    INSERT INTO accounts VALUES ('a'),('b');
    INSERT INTO identity_profiles VALUES ('alice','a'),('bob','b');`);
  const credentials=openMailCredentials(database,accountMetadata(randomBytes(32)));
  const a=credentials.create('a','Phone');
  const b=credentials.create('b','Laptop');
  const davKey=randomBytes(32);
  const dav=createHostedDav({database,key:davKey});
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
  await t.test('empty calendar discovery follows a distinct principal, writable default calendar and supported reports',async()=>{
    const props=(path,names,Depth='0')=>call(path,'PROPFIND',a,'alice',
      '<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:custom="urn:client:test"><D:prop>'+names+'</D:prop></D:propfind>',{Depth});
    const root=await call('/','OPTIONS');
    assert.equal(root.status,204);
    assert.equal(root.headers.get('DAV'),'1, calendar-access, addressbook');
    assert.equal(root.headers.get('Allow'),'GET, HEAD, OPTIONS, PROPFIND');
    assert.equal(root.headers.get('Access-Control-Allow-Origin'),null);
    assert.equal(root.headers.get('Cache-Control'),'no-store');
    assert.equal((await call('/unknown','OPTIONS')).status,404);
    const options=await call('/dav/calendar/','OPTIONS');
    assert.match(options.headers.get('dav'),/calendar-access/);
    const home=await props('/dav/calendar/','<D:current-user-principal/><D:resourcetype/>');
    assert.equal(home.status,207);
    assert.match(home.headers.get('dav'),/calendar-access/);
    const start=await home.text();
    assert.doesNotMatch(start,/displayname|<d:principal\/>|<c:calendar\/>/);
    const principalPath=start.match(/<d:current-user-principal><d:href>([^<]+)/)[1];
    assert.equal(principalPath,'/dav/');
    const who=await (await props(principalPath,'<D:principal-URL/><D:resourcetype/><C:calendar-home-set/><C:calendar-user-address-set/><custom:missing/>')).text();
    assert.match(who,/<d:principal-URL><d:href>\/dav\//);
    assert.match(who,/<d:principal\/>/);
    assert.match(who,/<d:href>mailto:alice@mail\.xcenter\.it<\/d:href>/);
    assert.match(who,/<p:missing xmlns:p="urn:client:test"\/><\/d:prop><d:status>HTTP\/1.1 404/);
    const path=who.match(/<c:calendar-home-set><d:href>([^<]+)/)[1];
    const children=await (await props(path,'<D:displayname/><D:owner/><D:resourcetype/><D:current-user-privilege-set/>'+
      '<C:supported-calendar-component-set/><D:supported-report-set/><D:sync-token/>','1')).text();
    const [parent,calendar,reminders]=children.split('<d:response>').slice(1);
    assert.ok(reminders.includes('<d:href>/dav/calendar/reminders/</d:href>'));
    assert.match(reminders,/<c:comp name="VTODO"\/>/);
    assert.doesNotMatch(reminders,/name="VEVENT"/);
    assert.doesNotMatch(calendar,/name="VTODO"/);
    assert.notEqual(calendar.match(/<d:sync-token>([^<]+)/)[1],reminders.match(/<d:sync-token>([^<]+)/)[1]);
    assert.doesNotMatch(parent,/<c:calendar\/>|<d:bind\/>/);
    assert.match(calendar,/<d:collection\/><c:calendar\/>/);
    assert.match(calendar,/<d:owner><d:href>\/dav\//);
    assert.match(calendar,/<c:comp name="VEVENT"\/>/);
    for(const name of ['read','bind','unbind','sync-collection'])assert.ok(calendar.includes('<d:'+name+'/>'));
    const target=calendar.match(/<d:href>([^<]+)/)[1];
    assert.equal(target,'/dav/calendar/default/');
    const empty=await (await props(target.slice(0,-1),'<D:getetag/>','1')).text();
    assert.equal(empty.split('<d:response>').length,2);
    assert.equal((await props('/dav/','<custom:a/>'.repeat(520))).status,400);
  });
  await t.test('Internet Accounts discovers and edits encrypted calendar and contact display properties atomically',async()=>{
    const calendar='/dav/calendar/default/';
    const contacts='/dav/contacts/default/';
    const prefix=' xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="urn:ietf:params:xml:ns:carddav" xmlns:I="http://apple.com/ns/ical/"';
    const find=async(path,client=a,user='alice')=>(await call(path,'PROPFIND',client,user,
      '<D:propfind'+prefix+'><D:prop><D:resource-id/><D:displayname/><C:calendar-description/><I:calendar-color/><I:calendar-order/>'+
      '<A:addressbook-description/><D:current-user-privilege-set/></D:prop></D:propfind>',{Depth:'0'})).text();
    const update=(items,operation='set')=>'<D:propertyupdate'+prefix+' xml:lang="it"><D:'+operation+'><D:prop>'+items+'</D:prop></D:'+operation+'></D:propertyupdate>';
    const patch=(path,items,headers={},op)=>call(path,'PROPPATCH',a,'alice',update(items,op),headers);
    const color='<I:calendar-color>#E66D2AFF</I:calendar-color>';
    const title='<D:displayname>Promemoria &amp; prove</D:displayname>';
    assert.match((await call(calendar,'OPTIONS')).headers.get('Allow'),/PROPPATCH/);
    const original=await find(calendar);
    const id=xml=>xml.match(/<d:resource-id><d:href>([^<]+)/)?.[1];
    assert.match(id(original),/^urn:xid:dav:[\w-]{43}$/);
    assert.notEqual(id(original),id(await find(contacts)));
    assert.notEqual(id(original),id(await find(calendar,b,'bob')));
    assert.match(original,/<i:calendar-color>#[A-F0-9]{8}<\/i:calendar-color>/);
    assert.match(original,/<d:write-properties\/>/);
    assert.match(original,/<d:write\/>/);
    assert.equal((await patch(calendar,color,{Origin:'https://example.test'})).status,403);
    assert.equal((await patch('/dav/calendar/',title)).status,405);
    assert.equal((await dav.transport({owner:'a',kind:'caldav'},{method:'PROPPATCH',body:update(title),limit:9000,stillAllowed:()=>true})).status,403);
    const denied=await patch(calendar,title+'<D:owner/>');
    assert.equal(denied.status,207);
    assert.match(await denied.text(),/403 Forbidden/);
    assert.match(await (await patch(calendar,title+'<I:calendar-color>invalid</I:calendar-color>')).text(),/424 Failed Dependency/);
    assert.match(await (await patch(calendar,'<D:displayname>'+'a'.repeat(257)+'</D:displayname>')).text(),/409 Conflict/);
    assert.equal(await find(calendar),original);
    assert.equal((await patch(calendar,title+color+'<I:calendar-order>2</I:calendar-order><C:calendar-description>Una prova</C:calendar-description>')).status,207);
    const edited=await find(calendar);
    assert.match(edited,/<d:displayname xml:lang="it">Promemoria &amp; prove<\/d:displayname>/);
    assert.match(edited,/<c:calendar-description xml:lang="it">Una prova</);
    assert.match(edited,/<i:calendar-order>2</);
    assert.match(edited,/<i:calendar-color>#E66D2AFF</);
    assert.equal(id(edited),id(original));
    assert.doesNotMatch(await find(calendar,b,'bob'),/Promemoria|E66D2AFF/);
    assert.doesNotMatch(await find(contacts),/Promemoria|E66D2AFF/);
    assert.match(await (await patch(contacts,'<A:addressbook-description>Rubrica personale</A:addressbook-description>')).text(),/200 OK/);
    assert.match(await find(contacts),/>Rubrica personale</);
    const rows=db.prepare('SELECT encrypted FROM hosted_dav_preferences').all();
    assert.equal(rows.length,2);
    for(const saved of rows)assert.doesNotMatch(Buffer.from(saved.encrypted).toString(),/Promemoria|Una prova|Rubrica personale/);
    assert.equal((await patch(calendar,'<D:displayname/><C:calendar-description/><I:calendar-color/><I:calendar-order/>',{},'remove')).status,207);
    assert.equal(await find(calendar),original);
    const tasks='/dav/calendar/reminders/';
    assert.equal((await patch(tasks,title)).status,207);
    assert.equal((await patch(calendar,color)).status,207);
    assert.match(await find(tasks),/Promemoria/);
    assert.doesNotMatch(await find(tasks),/E66D2AFF/);
    assert.doesNotMatch(await find(calendar),/Promemoria/);
    assert.notEqual(id(original),id(await find(tasks)));
    dav.removeOwner('a');
    assert.equal(db.prepare('SELECT count(*) n FROM hosted_dav_preferences').get().n,0);
  });
  await t.test('independent task collection shares Internet Accounts credentials, isolates changes and preserves alarms',async()=>{
    const tasks='/dav/calendar/reminders/',file=tasks+'one.ics';
    const headers={'Content-Type':'text/calendar'};
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VTODO','UID:one','SUMMARY:Bring postcards','X-APPLE-SORT-ORDER:15',
      'DUE:20261226T143000Z','DESCRIPTION:Line 1\\nLine 2','BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT15M',
      'DESCRIPTION:Keep this alarm','END:VALARM','END:VTODO','END:VCALENDAR',''];
    const todo=lines.join('\r\n');
    const raw=async()=>await (await call(file,'GET')).text();
    const cards=async()=>JSON.parse(await dav.dashboardJson('a','reminders'));
    const sync=async folder=>(await (await call(folder,'PROPFIND')).text()).match(/<d:sync-token>([^<]+)/)[1];
    const before=await sync(tasks),events=await sync('/dav/calendar/default/');
    const putTask=body=>call(file,'PUT',a,'alice',body,headers);
    assert.equal((await putTask(todo.replaceAll('VTODO','VEVENT'))).status,422);
    assert.equal((await putTask(todo.replace('END:VTODO','END:VEVENT'))).status,422);
    assert.equal((await putTask(todo.replace('END:VCALENDAR','BEGIN:VEVENT\r\nUID:two\r\nEND:VEVENT\r\nEND:VCALENDAR'))).status,422);
    assert.equal((await call('/dav/calendar/default/one.ics','PUT',a,'alice',todo,headers)).status,422);
    assert.equal((await putTask(todo)).status,201);
    assert.equal((await call(file,'GET',b,'bob')).status,404);
    assert.equal(await raw(),todo);
    const [first]=await cards();
    assert.equal(first.title,'Bring postcards');
    assert.equal(first.due,'20261226T143000Z');
    assert.equal(first.notes,'Line 1\nLine 2');
    assert.equal(first.completed,false);
    const store=openDavAccounts(database,randomBytes(32),'https://'+identityDomain);
    const [calendar,contacts,reminders]=store.list('a');
    assert.equal(calendar.id,'00000000-0000-4000-8000-000000000001');
    assert.equal(contacts.id,'00000000-0000-4000-8000-000000000002');
    const scopes=new Set(['calendars_read','calendars_write']);
    const delegated=createDelegatedDavRoutes({store,accounts:{linkedGrant:()=>'active'},authorize:async()=>({owner:'a',client:'fixture',grant:'active',scopes}),transport:dav.transport});
    const client=async(suffix='')=>delegated({headers:{authorization:'Bearer '+('t'.repeat(24))},method:'GET'},
      {writeHead:status=>({end:json=>({status,...JSON.parse(json)})})},'/v1/dav/collections'+suffix);
    const path='/'+reminders.id+'/resources';
    store.setGrant('a',calendar.id,'fixture','active',true,true);
    assert.deepEqual((await client()).collections.map(c=>c.component),['VEVENT']);
    assert.equal((await client(path)).status,404);
    store.setGrant('a',reminders.id,'fixture','active',true,false);
    assert.deepEqual((await client()).collections.map(c=>c.component),['VEVENT','VTODO']);
    assert.equal((await client(path)).resources[0].name,'one.ics');
    assert.equal((await client(path+'/one.ics')).content,todo);
    store.revokePermissions('a','fixture',['calendars_read']);
    assert.equal((await client(path+'/one.ics')).status,404);
    store.close();
    assert.equal(await dav.dashboardJson('b','reminders'),'[]');
    assert.equal(await dav.dashboardJson('a','calendar'),'[]');
    assert.equal(await sync('/dav/calendar/default/'),events);
    assert.notEqual(await sync(tasks),before);
    const query=async(start,end)=>(await call(tasks,'REPORT',a,'alice',
      '<c:calendar-query xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:d="DAV:"><d:prop><d:getetag/><c:calendar-data/></d:prop>'+
      '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VTODO"><c:time-range start="'+start+'" end="'+end+'"/>'+
      '</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>',{Depth:'1'})).text();
    assert.match(await query('20261226T000000Z','20261226T143000Z'),/Bring postcards/);
    assert.doesNotMatch(await query('20261226T143000Z','20261227T000000Z'),/one\.ics/);
    const save=(data,allow=true)=>dav.saveDashboard('a','reminders',data,()=>allow);
    const check={id:first.id,tag:first.tag,action:'update',completed:true};
    assert.equal(await save(check,false),403);
    assert.equal(await save({...check,completed:1}),422);
    assert.equal(await save(check),204);
    assert.equal(await save(check),412);
    const [done]=await cards();
    assert.equal(done.completed,true);
    const checked=await raw();
    for(const text of ['STATUS:COMPLETED','PERCENT-COMPLETE:100','X-APPLE-SORT-ORDER:15','UID:one','DESCRIPTION:Keep this alarm','TRIGGER:-PT15M'])assert.ok(checked.includes(text));
    assert.match(checked,/\r\nCOMPLETED:\d{8}T\d{6}Z/);
    assert.equal(await save({...check,tag:done.tag,completed:false,title:'Updated',due:'20261228'}),204);
    const opened=await raw();
    assert.match(opened,/STATUS:NEEDS-ACTION/);
    assert.match(opened,/DUE;VALUE=DATE:20261228/);
    assert.doesNotMatch(opened,/\r\nCOMPLETED:/);
    assert.equal(await save({action:'delete',id:first.id,tag:(await cards())[0].tag}),204);
    assert.equal(await dav.dashboardJson('a','reminders'),'[]');
    for(const bad of [{due:'20260229'},{due:'20261230\nUID:other'},{title:'\nBEGIN:VALARM'},{due:false}]){
      assert.equal(await save({action:'create',title:'Trip',...bad}),422);
    }
    assert.equal(await save({action:'create',title:'A new task',due:'20261227'}),201);
    const [added]=await cards();
    assert.equal(added.title,'A new task');
    assert.equal(added.due,'20261227');
    assert.equal((await call(tasks+added.id,'GET')).status,200);
    assert.equal(await save({action:'delete',id:added.id,tag:added.tag}),204);
    dav.removeOwner('a');
  });
  await t.test('replayed edits are owner bound, conditional and do not resurrect deleted reminders',async()=>{
    const operation='957b3d39-ab60-4f20-a2a5-ad777580145d';
    const create={owner:'a',operation,action:'create',title:'Private task',due:'20261224'};
    const save=(data,allow=true)=>dav.saveDashboard('a','reminders',data,()=>allow);
    assert.equal(await save({...create,owner:'b'}),403);
    assert.equal(await save({...create,operation:'invalid'}),422);
    assert.deepEqual((await Promise.all([save(create),save(create)])).sort(),[201,204]);
    assert.equal(await save({...create,title:'Other'}),412);
    assert.equal(await save(create,false),403);
    const [item]=dav.dashboard('a','reminders');
    assert.equal(item.id,operation+'.ics');
    const edit={owner:'a',operation:operation.replace('957','958'),id:item.id,tag:item.tag,action:'update',completed:true};
    assert.equal(await save(edit),204);
    const [changed]=dav.dashboard('a','reminders');
    assert.equal(changed.completed,true);
    assert.equal(await save({action:'update',id:item.id,tag:changed.tag,title:'From another client'}),204);
    assert.equal(await save(edit),204);
    assert.equal(await save({...edit,operation:operation.replace('957','959')}),412);
    const [external]=dav.dashboard('a','reminders');
    assert.equal(external.title,'From another client');
    const remove={owner:'a',operation:operation.replace('957','960'),id:item.id,tag:external.tag,action:'delete'};
    assert.equal(await save(remove),204);
    assert.equal(await save(remove),204);
    assert.equal(await save(create),204);
    assert.deepEqual(dav.dashboard('a','reminders'),[]);
    const rows=db.prepare('SELECT * FROM hosted_dav_receipts').all();
    assert.equal(rows.length,3);
    for(const entry of rows){assert.equal(entry.body.length,32);assert.equal(entry.op.length,32);}
    dav.removeOwner('a');
    assert.equal(db.prepare('SELECT count(*) n FROM hosted_dav_receipts').get().n,0);
  });
  const discovery=await call('/.well-known/caldav','GET');
  assert.equal(discovery.status,308);
  assert.equal(discovery.headers.get('location'),'/dav/calendar/');
  assert.match(await (await call('/dav/calendar/','PROPFIND')).text(),/calendar-home-set/);
  assert.equal((await call('/','PROPFIND')).headers.get('location'),'/dav/');
  assert.equal((await call('/dav/','PROPFIND',{password:'invalid'})).status,401);
  const principal=await (await call('/dav/','PROPFIND')).text();
  assert.match(principal,/calendar-home-set><d:href>\/dav\/calendar\//);
  assert.match(principal,/addressbook-home-set><d:href>\/dav\/contacts\//);
  const ctag=async()=> (await (await call('/dav/calendar/default/','PROPFIND')).text()).match(/<cs:getctag [^>]+>([a-f0-9]{64})</)[1];
  const emptyTag=await ctag();
  const event='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:one\r\nSUMMARY:Lunch\r\nDTSTART:20260101T123000Z\r\nDTSTAMP:20260101T000000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const eventPath='/dav/calendar/default/one.ics';
  const created=await call(eventPath,'PUT',a,'alice',event,{'Content-Type':'text/calendar','If-None-Match':'*'});
  const createdTag=await ctag();
  assert.notEqual(createdTag,emptyTag);
  assert.equal(await ctag(),createdTag);
  const changed=await call('/dav/calendar/default/','REPORT',a,'alice',
    '<D:sync-collection xmlns:D="DAV:"><D:sync-token/><D:sync-level>1</D:sync-level>'+
    '<D:prop><D:getetag/></D:prop></D:sync-collection>');
  const page=await changed.text();
  assert.match(page,/one\.ics/);
  assert.match(page,/getetag/);
  assert.doesNotMatch(page,/UID:one|calendar-data|mailto:/);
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
  const query=filter=>call('/dav/calendar/default/','REPORT',a,'alice','<c:calendar-query xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:d="DAV:">'+
    '<d:prop><d:getetag/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">'+filter+'</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>',{Depth:'1'});
  const january=await query('<c:time-range start="20260101T000000Z" end="20260201T000000Z"/>');
  assert.equal(january.status,207);
  assert.match(await january.text(),/one\.ics/);
  assert.doesNotMatch(await (await query('<c:time-range start="20261201T000000Z" end="20270101T000000Z"/>')).text(),/one\.ics/);
  assert.match(await (await query('<c:prop-filter name="UID"><c:text-match collation="i;octet">one</c:text-match></c:prop-filter>')).text(),/one\.ics/);
  const unsupported=await query('<c:prop-filter name="UID"><c:text-match collation="x-unknown">one</c:text-match></c:prop-filter>');
  assert.equal(unsupported.status,403);
  assert.match(await unsupported.text(),/supported-filter/);
  const card='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:card\r\nFN:Alice\r\nEND:VCARD\r\n';
  assert.equal((await call('/dav/contacts/default/card.vcf','PUT',a,'alice',card,{'Content-Type':'text/vcard'})).status,201);
  await t.test('a CardDAV client can finish a pending edit with the same validator after offline staging',async()=>{
    const path='/dav/contacts/default/card.vcf';
    const initial=await (await call(path,'GET')).text();
    const legacy='"'+createHash('sha256').update(initial).digest('hex')+'"';
    assert.equal(db.prepare("UPDATE hosted_dav_objects SET tag=? WHERE owner='a' AND kind='contacts'").run(legacy).changes,1);
    const prior=(await call(path,'HEAD')).headers.get('etag');
    assert.equal(prior,legacy);
    const history=()=>db.prepare('SELECT seq,token FROM hosted_dav_changes ORDER BY seq').all();
    const before=history();
    db.exec('BEGIN');
    assert.equal(stageDavResources(db,davKey,{sealTags:true}).tags,1);
    db.exec('COMMIT');
    assert.deepEqual(history(),before);
    assert.equal((await call(path,'GET',a,'alice',undefined,{'If-None-Match':prior})).status,304);
    const update=(body,tag)=>call(path,'PUT',a,'alice',body,{'Content-Type':'text/vcard','If-Match':tag});
    assert.equal((await update(card,prior)).headers.get('etag'),prior);
    assert.deepEqual(history(),before);
    const saved=await update(card.replace('FN:Alice','FN:Edited'),prior);
    assert.equal(saved.status,204);
    const revision=saved.headers.get('etag');
    assert.ok(revision&&revision!==prior);
    assert.equal((await update(card,prior)).status,412);
    assert.equal((await update(card,revision)).status,204);
    assert.notEqual((await call(path,'HEAD')).headers.get('etag'),prior);
  });
  assert.equal(dav.dashboard('a','calendar')[0].title,'Lunch');
  assert.equal(dav.dashboard('a','contacts')[0].title,'Alice');
  await t.test('batch reports use direct paths and return one status per requested object',async()=>{
    for(const [kind,type,data,suffix,file,marker] of [
      ['calendar','calendar','calendar','ics','one','UID:one'],
      ['contacts','addressbook','address','vcf','card','UID:card']
    ]){
      const base='/dav/'+kind+'/default/';
      const target=base+file+'.'+suffix;
      const get=(hrefs,user='alice',secret=a)=>call(base,'REPORT',secret,user,
        '<c:'+type+'-multiget xmlns:c="urn:ietf:params:xml:ns:'+(kind==='calendar'?'caldav':'carddav')+'" xmlns:d="DAV:">'+
        '<d:prop><d:getetag/><c:'+data+'-data/></d:prop>'+hrefs.map(href=>'<d:href>'+href+'</d:href>').join('')+
        '</c:'+type+'-multiget>');
      const reply=await get(['https://'+identityDomain+target,target,base+'missing.'+suffix]);
      assert.equal(reply.status,207);
      const xml=await reply.text();
      assert.ok(xml.includes(marker));
      assert.equal(xml.split('<d:response>').length-1,2);
      assert.ok(xml.includes('missing.'+suffix+'</d:href><d:status>HTTP/1.1 404'));
      const other=await (await get([target],'bob',b)).text();
      assert.ok(other.includes('404 Not Found'));
      assert.ok(!other.includes(marker));
      assert.equal((await get(['https://foreign.invalid'+target])).status,400);
      assert.equal((await get([base+'child%2F'+file+'.'+suffix])).status,400);
    }
  });
  for(const kind of ['calendar','contacts']){
    const create={action:'create',title:'Preview',notes:'Line one, two; three\\n\nNext line',...(kind==='calendar'?{start:'20261009T090000Z',end:'20261009T100000Z',frequency:'WEEKLY'}:{phone:'1234',company:'Example; Ltd.'})};
    const save=(data,allow=true)=>dav.saveDashboard('a',kind,data,()=>allow);
    assert.equal(await save(create,false),403);
    assert.equal(await save({...create,title:'Bad\nUID:another'}),422);
    assert.equal(await save(create),201);
    const entry=dav.dashboard('a',kind).find(row=>row.title==='Preview');
    const update={action:'update',id:entry.id,tag:entry.tag,title:'Changed'};
    assert.equal(await dav.saveDashboard('b',kind,update,()=>true),412);
    assert.equal(await save(update),204);
    assert.equal(await save(update),412);
    const changed=dav.dashboard('a',kind).find(row=>row.id===entry.id);
    const raw=await dav.transport({owner:'a',kind:kind==='calendar'?'caldav':'carddav'},{...read,name:entry.id});
    assert.match(raw.body.toString(),/Changed/);
    assert.equal(changed.phone??changed.start,create.phone??create.start);
    assert.equal(changed.notes,create.notes);
    if(kind==='contacts')assert.equal(changed.company,create.company);
    else assert.equal(changed.repeat.rule,'FREQ=WEEKLY');
    assert.equal(await save({action:'delete',id:entry.id,tag:changed.tag}),204);
    assert.ok(!dav.dashboard('a',kind).some(row=>row.id===entry.id));
  }
  // Apple Contacts groups properties ("item1.EMAIL") and stores groups as cards.
  const grouped='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:grouped\r\nFN:Grouped\r\nitem1.EMAIL;type=INTERNET:g@example.com\r\nitem1.X-ABLabel:_$!<Work>!$_\r\nEND:VCARD\r\n';
  const group='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:family\r\nFN:Family\r\nX-ADDRESSBOOKSERVER-KIND:group\r\nEND:VCARD\r\n';
  for(const [name,body] of [['grouped.vcf',grouped],['family.vcf',group]])
    assert.equal((await call('/dav/contacts/default/'+name,'PUT',a,'alice',body,{'Content-Type':'text/vcard'})).status,201);
  assert.equal(dav.dashboard('a','contacts').find(row=>row.id==='grouped.vcf').email,'g@example.com');
  assert.ok(!dav.dashboard('a','contacts').some(row=>row.id==='family.vcf'));
  assert.deepEqual(dav.dashboard('b','contacts'),[]);
  const {parseAddressBook}=await import('./dav-friend-links.mjs');
  const book={owner:'a',kind:'carddav',endpoint:'https://example.test/dav/contacts/default/'};
  const cards=await dav.transport(book,{method:'REPORT',headers:{Depth:'1'},limit:524288,
    body:'<c:addressbook-query xmlns:c="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:prop><c:address-data/></d:prop><c:filter/></c:addressbook-query>',
    stillAllowed:()=>true});
  assert.equal(cards.status,207);
  // The group card is not offered for friend linking.
  assert.deepEqual(parseAddressBook(book,cards.body).contacts,[{name:'card.vcf',uid:'card',label:'Alice',ambiguous:false},
    {name:'grouped.vcf',uid:'grouped',label:'Grouped',ambiguous:false}]);
  assert.equal((await call('/dav/contacts/default/card.vcf','DELETE',a,'alice',undefined,{Origin:'https://example.test'})).status,403);
  assert.ok(credentials.revoke('a',a.id));
  assert.equal((await call(eventPath,'GET')).status,401);
  assert.equal((await call('/dav/contacts/default/card.vcf','GET')).status,401);
});

test('dashboard edits preserve unexposed contact and event data',async()=>{
  const {editDirectoryBody}=await import('./directory-edit.mjs');
  const contact='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:abc\r\nFN:Pat\r\nN:Pat;;;;\r\nTEL:1\r\nTEL;TYPE=HOME:2\r\nPHOTO;ENCODING=b:YX\r\n Jj\r\nEND:VCARD\r\n';
  const next=editDirectoryBody('contacts',{title:'Sam',phone:'3'},contact);
  for(const field of ['UID:abc','FN:Sam','N:Sam;;;;','TEL:3','TEL;TYPE=HOME:2','PHOTO;ENCODING=b:YXJj'])assert.ok(next.includes(field));
  assert.throws(()=>editDirectoryBody('contacts',{phone:'1\r\nTEL:3'},contact));
  const apple='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:apple\r\nFN:Pat\r\nitem1.EMAIL;type=INTERNET:old@example.com\r\nitem1.X-ABLabel:Work\r\nEND:VCARD\r\n';
  const changed=editDirectoryBody('contacts',{email:'new@example.com'},apple);
  assert.deepEqual(changed.match(/^.*EMAIL.*$/gm),['item1.EMAIL;type=INTERNET:new@example.com']);
  assert.doesNotMatch(editDirectoryBody('contacts',{email:''},apple),/EMAIL|X-ABLabel/);
  const photo='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:p\r\nFN:Pat\r\nPHOTO;ENCODING=b:'+'QUJD'.repeat(200)+'\r\nNOTE:'+'è'.repeat(100)+'\r\nEND:VCARD\r\n';
  const folded=editDirectoryBody('contacts',{title:'Sam'},photo);
  assert.ok(folded.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  assert.equal(folded.replace(/\r\n /g,''),photo.replace('FN:Pat','FN:Sam').replace(/\r\nREV:[^\r]*/,'').replace('END:VCARD','REV:'+/REV:([^\r]*)/.exec(folded.replace(/\r\n /g,''))[1]+'\r\nEND:VCARD'));
  const alarm='BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Recall\r\nEND:VALARM';
  const event=editDirectoryBody('calendar',{title:'Call',start:'20261201T131500Z',end:'20261201T141500Z'}).replace('END:VEVENT',alarm+'\r\nEND:VEVENT');
  assert.ok(editDirectoryBody('calendar',{title:'Talk'},event).includes(alarm));
  assert.throws(()=>editDirectoryBody('calendar',{start:'20261201T141500Z',end:'20261201T131500Z'},event));
});

test('dashboard edits round-trip all-day dates, simple recurrences and multiline details without rewriting complex events',async()=>{
  const {editDirectoryBody}=await import('./directory-edit.mjs');
  const {calendarSummary}=await import('./calendar-summary.mjs');
  const dates={title:'Review',start:'20280229',end:'20280301'};
  const notes='Room 2, check; list\nBring a pen\\note';
  const create=(input={})=>editDirectoryBody('calendar',{...dates,frequency:'WEEKLY',notes,...input});
  const allDay=create();
  assert.match(allDay,/DTSTART;VALUE=DATE:20280229/);
  assert.match(allDay,/DTEND;VALUE=DATE:20280301/);
  const event=calendarSummary(allDay);
  assert.equal(event.repeat.rule,'FREQ=WEEKLY');
  assert.equal(event.notes,notes);
  assert.equal(event.start,dates.start);
  const nested=allDay.replace('DESCRIPTION:', 'BEGIN:VALARM\r\nDESCRIPTION:Alarm only\r\nEND:VALARM\r\nDESCRIPTION:');
  const replaced=editDirectoryBody('calendar',{notes:'Changed'},nested);
  assert.match(replaced,/BEGIN:VALARM\r\nDESCRIPTION:Alarm only\r\nEND:VALARM/);
  assert.equal(calendarSummary(replaced).notes,'Changed');
  assert.equal(replaced.match(/DESCRIPTION:/g).length,2);
  const external=calendarSummary(allDay.replace('DESCRIPTION:','DESCRIPTION:'+'z'.repeat(2050)));
  assert.equal(external.notesTruncated,true);
  assert.equal(external.notes.length,2048);
  assert.throws(()=>create({notes:'z'.repeat(2049)}));
  const timed=editDirectoryBody('calendar',{start:'20270201T130000Z',end:'20270201T140000Z',frequency:'',notes:''},allDay);
  assert.doesNotMatch(timed,/VALUE=DATE|RRULE|DESCRIPTION/);
  assert.match(timed,/DTSTART:20270201T130000Z/);
  for(const input of [{start:'20260229'},{end:dates.start},{end:'20280301T140000Z'},{frequency:'MINUTELY'},{notes:'a\r\nBEGIN:VEVENT'}])
    assert.throws(()=>create(input));
  const custom=allDay.replace('FREQ=WEEKLY','FREQ=WEEKLY;BYDAY=MO,TU');
  assert.throws(()=>editDirectoryBody('calendar',{frequency:''},custom));
  assert.match(editDirectoryBody('calendar',{title:'Renamed'},custom),/FREQ=WEEKLY;BYDAY=MO,TU/);
  const vcard=editDirectoryBody('contacts',{title:'Mina',notes,company:'Blue; Hill'});
  assert.ok(vcard.includes('ORG:Blue\\; Hill'));
  const other=editDirectoryBody('contacts',{company:'Fruit'},vcard.replace('ORG:Blue\\; Hill','ORG:Blue\\; Hill;HQ'));
  assert.ok(other.includes('ORG:Fruit;HQ'));
  assert.throws(()=>editDirectoryBody('contacts',{company:'New\nTEL:3'},vcard));
});

test('dashboard portraits and labelled methods round-trip through the owner’s hosted address book',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-photo-dav-'));
  const dav=createHostedDav({database:join(dir,'test.sqlite'),key:randomBytes(32)});
  t.after(()=>{dav.close();rmSync(dir,{recursive:true});});
  const sharp=(await import('sharp')).default;
  const photo=(await sharp({create:{width:220,height:200,channels:3,background:'blue'}}).jpeg().toBuffer()).toString('base64');
  const save=(data,allowed=true)=>dav.saveDashboard('a','contacts',data,async()=>allowed);
  assert.equal(await save({action:'create',title:'Alex',phone:'1234',phoneLabel:'Lab',photo,attributeChanges:[
    {kind:'email',label:'Studio',value:'studio@example.test'},{kind:'phone',label:'Home',value:'0987'}]}),201);
  const [entry]=dav.dashboard('a','contacts');
  const {id,tag}=entry;
  assert.equal(entry.additionalMethods,1);
  assert.equal(entry.hasPhoto,true);
  assert.equal(entry.emailLabel,'Studio');
  assert.equal(await dav.portrait('b',id),undefined);
  const avatar=await dav.portrait('a',id);
  assert.equal(avatar.tag,tag);
  assert.ok(avatar.photo.startsWith('/9j/'));
  const read=()=>dav.transport({owner:'a',kind:'carddav'},{name:id,method:'GET',limit:512*1024,stillAllowed:async()=>true});
  const doc=await read();
  assert.equal(doc.status,200);
  assert.match(doc.body.toString(),/PHOTO;ENCODING=b;TYPE=JPEG:/);
  assert.equal(await save({action:'update',id,tag,photo:null},false),403);
  assert.equal(await save({action:'update',id,tag,photo:'not-a-photo'}),422);
  assert.equal(await save({action:'update',id,tag,jobTitle:'Researcher'}),204);
  assert.equal(await save({action:'update',id,tag,photo:null}),412);
  const [updated]=dav.dashboard('a','contacts');
  assert.equal(updated.hasPhoto,true);
  assert.equal(updated.jobTitle,'Researcher');
  assert.equal(await save({action:'update',id,tag:updated.tag,photo:null}),204);
  assert.doesNotMatch((await read()).body.toString(),/PHOTO/);
  assert.equal(await dav.portrait('a',id),undefined);
  assert.equal(dav.dashboard('a','contacts')[0].additionalMethods,1);
});
