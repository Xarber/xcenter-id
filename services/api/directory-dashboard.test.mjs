// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHostedDav} from './hosted-dav.mjs';
import {davResources} from './dav-resources.mjs';
import {createDavSync} from './dav-sync.mjs';
import {directoryDashboard,DirectoryBusy} from './directory-dashboard.mjs';

function fixture(t,options={}){
  const db=new DatabaseSync(':memory:');
  const storage=davResources(db,randomBytes(32));
  const history=createDavSync({db,...storage});
  let calls=0,time=0;
  const output=directoryDashboard({db,...storage,revision:history.revision,now:()=>time,
    summaries(...args){
      const page=storage.summaries(...args);
      calls++;
      options.onPage?.(calls);
      return page;
    },...options});
  function put(owner,id,label,uid=id){
    const body=['BEGIN:VCARD','VERSION:3.0','UID:'+uid,'FN:'+label,'END:VCARD',''].join('\r\n');
    storage.put.run(owner,'contacts',id,storage.encrypt(owner,'contacts',id,body),'"tag"',body.length,42);
    history.record(owner,'contacts',id);
  }
  t.after(()=>{output.close();storage.clear();db.close();});
  return {db,put,output,calls:()=>calls,advance:elapsed=>time+=elapsed,
    list:async(owner='one',kind='contacts')=>JSON.parse(await output.read(owner,kind))};
}

test('hosted contact choices detect duplicates past 500 without exposing cards or mixing dashboard caches',async t=>{
  const {put,list,output,calls}=fixture(t);
  for(let i=0;i<2000;i++){
    const extra=i===7?'\r\nKIND:group':'';
    put('one',i+'.vcf','Person '+i+'\r\nNOTE:private'+extra,i===1999?'0.vcf':i+'.vcf');
  }
  const [book,second]=await Promise.all([output.choices('one'),output.choices('one')]);
  assert.equal(book.entries.length,1999);
  assert.deepEqual(book.entries.filter(row=>row.ambiguous).map(row=>row.name).sort(),['0.vcf','1999.vcf']);
  const entry=second.entries.find(row=>row.name==='1450.vcf');
  assert.deepEqual(entry,{name:'1450.vcf',uid:'1450.vcf',label:'Person 1450',tag:'"tag"',ambiguous:false});
  assert.equal(JSON.stringify(book.entries).includes('private'),false);
  entry.label='unshared';
  const pages=calls();
  assert.notEqual((await output.choices('one')).entries.find(row=>row.name===entry.name).label,entry.label);
  assert.equal(calls(),pages);
  assert.ok((await list()).every(entry=>!('uid' in entry)&&!('ambiguous' in entry)));
  await assert.rejects(output.read('one','contact-choices'),/scope/);
  assert.deepEqual((await output.choices('two')).entries,[]);
  assert.ok(book.valid());
  put('one','1999.vcf','Other');
  assert.equal(book.valid(),false);
  assert.equal((await output.choices('one')).entries.filter(row=>row.ambiguous).length,0);
});

test('directory batches share work and invalidate scoped output on write, time, eviction and forget',async t=>{
  const {db,put,list,advance,calls,output}=fixture(t,{maxEntries:1});
  for(let n=0;n<75;n++)put('one',n+'.vcf','Same');
  put('two','2.vcf','Someone else');
  const [a,b]=await Promise.all([list(),list()]);
  assert.deepEqual(a,b);
  assert.deepEqual(a.map(row=>row.id),Array.from({length:75},(_,n)=>n+'.vcf').sort());
  assert.equal(calls(),4);
  await list();assert.equal(calls(),4);
  advance(30000);
  await list();assert.equal(calls(),8);
  assert.equal((await list('two'))[0].title,'Someone else');
  await list();assert.equal(calls(),14);
  put('one','2.vcf','Changed');
  assert.equal((await list())[0].title,'Changed');
  output.forget('one');
  await list();assert.equal(calls(),22);
  assert.deepEqual(await list('one','calendar'),[]);
  await assert.rejects(list('one','unknown'));
  assert.match(db.prepare('EXPLAIN QUERY PLAN SELECT count(*),sum(size) FROM hosted_dav_objects WHERE owner=?')
    .get('one').detail,/COVERING INDEX dav_owner_usage/i);
});

test('a concurrent commit restarts a partial directory and sustained changes return a retry',async t=>{
  const {put,list}=fixture(t,{onPage(n){if(n===1)put('one','x.vcf','After');}});
  put('one','x.vcf','Before');
  assert.equal((await list())[0].title,'After');
  const changing=fixture(t,{onPage(n){if(n%2===1)changing.put('one','x.vcf','Change '+n);}});
  changing.put('one','x.vcf','Before');
  await assert.rejects(changing.list(),DirectoryBusy);
});

test('dashboard rejects saturation, malformed rows, stale connections and reads after shutdown',async t=>{
  const busy=fixture(t,{reserve:()=>null});
  await assert.rejects(busy.list(),DirectoryBusy);
  const {db,put,output,list}=fixture(t,{maxBytes:1});
  put('one','x.vcf','Test');
  assert.equal((await list())[0].title,'Test');
  db.exec('UPDATE hosted_dav_objects SET encrypted=zeroblob(55)');
  await assert.rejects(list());
  output.close();
  await assert.rejects(list(),DirectoryBusy);
});

test('dashboard agrees with direct reads and observes a second client, corrupt storage and deletion',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-directory-'));
  const opts={database:join(dir,'fixture.sqlite'),key:randomBytes(32)};
  const first=createHostedDav(opts),second=createHostedDav(opts);
  const db=new DatabaseSync(opts.database);
  t.after(()=>{first.close();second.close();db.close();rmSync(dir,{recursive:true});});
  const owner='one',kind='calendar';
  const save=data=>second.saveDashboard(owner,kind,data,async()=>true);
  const list=async()=>JSON.parse(await first.dashboardJson(owner,kind));
  assert.deepEqual(await list(),[]);
  const entry={title:'One',start:'20271201',end:'20271202',allDay:true};
  assert.equal(await save({action:'create',...entry}),201);
  const [event]=await list();
  assert.equal(event.title,'One');
  assert.equal(JSON.stringify(first.dashboard(owner,kind)),await first.dashboardJson(owner,kind));
  assert.equal(await save({action:'update',id:event.id,tag:event.tag,...entry,title:'Two'}),204);
  assert.equal((await list())[0].title,'Two');
  db.exec('UPDATE hosted_dav_objects SET encrypted=zeroblob(55)');
  await assert.rejects(list());
  second.removeOwner(owner);
  assert.deepEqual(await list(),[]);
});
