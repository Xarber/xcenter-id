// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from './fixtures/database.mjs';
import {createHostedDav} from './hosted-dav.mjs';

const sync=(token='',limit='',level='1',prop='<d:getetag/>')=>
  '<d:sync-collection xmlns:d="DAV:" xmlns:a="urn:ietf:params:xml:ns:carddav">'+
  '<d:sync-token>'+token+'</d:sync-token><d:sync-level>'+level+'</d:sync-level>'+
  (limit===''?'':'<d:limit><d:nresults>'+limit+'</d:nresults></d:limit>')+
  '<d:prop>'+prop+'</d:prop></d:sync-collection>';
function access(api,owner='one',kind='carddav'){
  async function send(method,body,name,headers={},stillAllowed=()=>true){
    const reply=await api.transport({owner,kind},{method,name,body,headers,limit:10_000_000,stillAllowed});
    const text=reply.body?.toString()??'';
    const token=text.match(/<d:sync-token>([^<]+)<\/d:sync-token>/)?.[1];
    return {text,token,status:reply.status,tag:reply.headers?.etag};
  }
  return {
    send,
    put:(name,label,headers={})=>send('PUT','BEGIN:VCARD\r\nVERSION:3.0\r\nUID:'+name+'\r\nFN:'+label+'\r\nEND:VCARD\r\n',name+'.vcf',{'content-type':'text/vcard',...headers}),
    del:name=>send('DELETE','',name+'.vcf'),
    report:(...args)=>send('REPORT',sync(...args)),
  };
}

test('sync tokens isolate principals, reject stale or malformed reports and include dashboard changes',async t=>{
  const api=createHostedDav({database:':memory:',key:randomBytes(32)});
  t.after(()=>api.close());
  const a=access(api);
  const old=await a.send('PROPFIND','');
  assert.match(old.text,/supported-report-set.*sync-collection/);
  assert.match(old.token,/^urn:xid:dav:/);
  assert.equal((await a.report()).token,old.token);
  for(const other of [access(api,'two'),access(api,'one','caldav')]){
    const rejected=await other.report(old.token);
    assert.equal(rejected.status,403);
    assert.match(rejected.text,/valid-sync-token/);
  }
  for(const request of [sync('','0'),sync('','-1'),sync('','','2'),sync().replace('sync-token>','x>'),
    sync().replace('<d:prop>', '<d:sync-token/><d:prop>')]){
    assert.equal((await a.send('REPORT',request)).status,400);
  }
  assert.equal((await a.send('REPORT',sync(),undefined,{depth:'1'})).status,400);
  const legacySync=sync().replace(/<d:sync-level>[^<]+<\/d:sync-level>/,'');
  for(const depth of ['1','infinity']){
    const legacy=await a.send('REPORT',legacySync,undefined,{depth});
    assert.equal(legacy.status,207);
    assert.ok(legacy.token);
    const followup=legacySync.replace('<d:sync-token>', '<d:sync-token>'+legacy.token);
    const unchanged=await a.send('REPORT',followup,undefined,{depth});
    assert.equal(unchanged.status,207);
    assert.doesNotMatch(unchanged.text,/<d:response>/);
  }
  for(const depth of ['0','2','infinite'])assert.equal((await a.send('REPORT',legacySync,undefined,{depth})).status,400);
  assert.equal((await a.send('REPORT',sync().replace('<d:prop>','<d:sync-level>1</d:sync-level><d:prop>'))).status,400);
  let allowed=0;
  assert.equal((await a.send('REPORT',sync(),undefined,{},()=>++allowed===1)).status,403);
  assert.equal(await api.saveDashboard('one','contacts',{action:'create',title:'Synthetic'},()=>true),201);
  const changed=await a.report(old.token,'','infinite','<a:address-data/>');
  assert.match(changed.text,/FN:Synthetic/);
  assert.notEqual(changed.token,old.token);
  const empty=await a.report(changed.token);
  assert.doesNotMatch(empty.text,/d:response/);
  assert.equal(empty.token,changed.token);
  api.removeOwner('one');
  assert.equal((await a.report(changed.token)).status,403);
  assert.equal(api.dashboard('one','contacts').length,0);
});

test('paged sync survives concurrent writes, coalesces resources, and emits deletion without old content',async t=>{
  const api=createHostedDav({database:':memory:',key:randomBytes(32)});
  t.after(()=>api.close());
  const a=access(api);
  await a.put('b','Two');
  await a.put('c','Three');
  const snapshot=(await a.report()).token;
  const first=await a.report('',1);
  assert.match(first.text,/b\.vcf.*507 Insufficient Storage/);
  assert.doesNotMatch(first.text,/c\.vcf/);
  assert.equal((await a.report(first.token+'a')).status,403);
  await a.put('a','Earlier');
  await a.put('b','Changed once');
  const updated=await a.put('b','Changed again');
  const same=await a.put('b','Changed again');
  assert.equal(same.tag,updated.tag);
  assert.equal((await a.put('b','Stale',{'if-match':'"stale"'})).status,412);
  const next=await a.report(first.token,1);
  assert.match(next.text,/c\.vcf/);
  assert.equal(next.token,snapshot);
  await a.del('c');
  const delta=await a.report(next.token,1);
  assert.match(delta.text,/a\.vcf.*507 Insufficient Storage/);
  const rest=await a.report(delta.token,2,'1','<a:address-data/>');
  assert.equal(rest.text.match(/b\.vcf<\/d:href>/g).length,1);
  assert.match(rest.text,/Changed again/);
  assert.match(rest.text,/c\.vcf<\/d:href><d:status>HTTP\/1.1 404 Not Found/);
  assert.doesNotMatch(rest.text,/507 Insufficient Storage|Stale|Three|Changed once/);
  assert.equal(rest.token,(await a.report()).token);
  await a.put('c','Restored');
  const remap=await a.report(delta.token);
  assert.match(remap.text,/c\.vcf/);
  assert.doesNotMatch(remap.text,/404 Not Found/);
});

test('commit and journal are atomic and encrypted and survive a restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-dav-changes-'));
  const config={database:join(dir,'fixture.sqlite'),key:randomBytes(32)};
  const db=new DatabaseSync(config.database);
  let api=createHostedDav(config);
  t.after(()=>{api.close();db.close();rmSync(dir,{recursive:true});});
  const a=access(api);
  const original=await a.report();
  db.exec("CREATE TRIGGER blocked BEFORE INSERT ON hosted_dav_changes BEGIN SELECT RAISE(ABORT,'journal unavailable'); END;");
  await assert.rejects(a.put('sensitive-name','Contact'),/journal unavailable/);
  assert.equal((await a.report()).token,original.token);
  assert.equal(api.dashboard('one','contacts').length,0);
  db.exec('DROP TRIGGER blocked');
  await a.put('sensitive-name','Contact');
  await a.del('sensitive-name');
  for(const row of db.prepare('SELECT encrypted FROM hosted_dav_changes WHERE encrypted IS NOT NULL').all()){
    assert.doesNotMatch(Buffer.from(row.encrypted).toString(),/sensitive-name|Contact/);
  }
  api.close();
  api=createHostedDav(config);
  const after=await access(api).report(original.token);
  assert.match(after.text,/sensitive-name\.vcf.+404 Not Found/);
  db.exec('DELETE FROM hosted_dav_changes WHERE seq=(SELECT min(seq) FROM hosted_dav_changes)');
  assert.equal((await access(api).report(original.token)).status,403);
});
