// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {openApplicationData} from './application-data.mjs';
import {createRecordPages,sharedPage,publicRecords,checkReaderPages} from './app-record-pages.mjs';

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'xid-app-pages-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const path=join(root,'apps.sqlite'),key=randomBytes(32);
  // Start with the actual pre-protection schema. This suite exercises
  // compatible legacy writers and lexical cursors while migrating.
  const legacy=new DatabaseSync(path);
  legacy.exec(`CREATE TABLE app_records(client TEXT NOT NULL,owner TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,
    public_key TEXT NOT NULL,readers TEXT NOT NULL,public INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL,
    bytes INTEGER NOT NULL,envelope BLOB NOT NULL,PRIMARY KEY(client,owner,collection,id)) STRICT;`);
  legacy.close();
  openApplicationData({path,key,registry:{},accounts:{}}).close();
  const db=new DatabaseSync(path);
  t.after(()=>db.close());
  db.exec('DROP TRIGGER app_reader_add;DROP TRIGGER app_reader_remove;DROP TABLE app_reader_pages;');
  const put=db.prepare("INSERT INTO app_records VALUES('app',?,'list',?,?,?,?,1,1,X'00')");
  const share=db.prepare("INSERT INTO app_readers VALUES('app',?,'list',?,'friend')");
  const unavailable=new Set();
  return {db,unavailable,
    add(owner,id,{shared=false,published=false}={}){
      put.run(owner,id,owner+'_'+id,JSON.stringify(shared?['friend']:[]),Number(published));
      if(shared)share.run(owner,id);
    },
    connect(){
      const read=createRecordPages(db,key,{available:owner=>!unavailable.has(owner)},row=>{
        assert.ok(!unavailable.has(row.owner));
        return {id:row.id};
      });
      return options=>read({client:'app',collection:'list',cursor:'',...options});
    }};
}
const member={owner:'friend',includeShares:true};

test('existing shares are indexed once and legacy writers keep the ordered view current',t=>{
  const {db,add,connect}=fixture(t);
  add('alice','1',{shared:true});
  add('friend','2',{shared:true});
  add('other','3');
  const page=connect();
  add('zed','4',{shared:true});
  assert.deepEqual(page(member).records.map(r=>r.id),['alice_1','2','zed_4']);
  assert.deepEqual(page({owner:'friend'}).records,[{id:'2',shared:false}]);
  assert.equal(page({...member,id:'alice_1'}).shared,true);
  assert.equal(page({owner:'friend',id:'alice_1'}),null);
  assert.equal(page({owner:'other',includeShares:true,id:'alice_1'}),null);
  db.exec("BEGIN; DELETE FROM app_readers WHERE owner='alice'");
  assert.equal(page({...member,id:'alice_1'}),null);
  db.exec('ROLLBACK');
  assert.equal(page({...member,id:'alice_1'}).shared,true);
  db.exec("DELETE FROM app_records WHERE owner='zed'; DELETE FROM app_readers WHERE owner='zed'");
  assert.equal(db.prepare("SELECT count(*) AS n FROM app_reader_pages WHERE owner='zed'").get().n,0);
  assert.deepEqual(connect()(member).records.map(r=>r.id),['alice_1','2']);
  checkReaderPages(db);
  db.exec("DROP TRIGGER app_reader_remove; DELETE FROM app_reader_pages WHERE owner='alice'");
  assert.throws(()=>checkReaderPages(db),/reader order/);
  assert.deepEqual(connect()(member).records.map(r=>r.id),['alice_1','2']);
  checkReaderPages(db);
  // Neither a forged order entry nor an unbound grant can confer access.
  db.exec("INSERT INTO app_reader_pages VALUES('app','other','list','3','friend','other_3')");
  assert.equal(page({...member,id:'other_3'}),null);
  db.exec("DELETE FROM app_reader_pages WHERE owner='other'; INSERT INTO app_readers VALUES('app','other','list','3','friend')");
  assert.equal(page({...member,id:'other_3'}),null);
  assert.deepEqual(page(member).records.map(r=>r.id),['alice_1','2']);
});

test('owner and shared rows page in the same order without skipping or duplicating the boundary',t=>{
  const {add,connect}=fixture(t);
  const read=connect();
  for(let n=0;n<41;n++)for(const owner of ['alice','friend','zed'])add(owner,String(100+n),{shared:owner!=='friend'});
  const first=read(member),last=read({...member,cursor:first.nextCursor});
  assert.equal(first.records.length,100);
  assert.equal(first.nextCursor,'zed_117');
  assert.equal(last.records.length,23);
  assert.equal(last.nextCursor,null);
  assert.equal(new Set([...first.records,...last.records].map(r=>r.id)).size,123);
  assert.deepEqual(read({}),{records:[],nextCursor:null});
});

test('filtered pages advance without revealing suspended record names or crossing permission scopes',t=>{
  const {add,connect,unavailable}=fixture(t);
  for(let n=0;n<100;n++)add('a','suspended-'+n,{shared:true,published:true});
  add('b','visible',{shared:true,published:true});
  unavailable.add('a');
  const read=connect();
  for(const scope of [{},member]){
    const first=read(scope);
    assert.deepEqual(first.records,[]);
    const cursor=first.nextCursor;
    assert.ok(cursor&&!cursor.includes('suspended'));
    assert.equal(read({...scope,id:'a_suspended-2'}),null);
    assert.deepEqual(read({...scope,cursor}).records.map(r=>r.id),['b_visible']);
    assert.throws(()=>read({...scope,collection:'another',cursor}),{status:422});
    assert.throws(()=>read({...scope,owner:'stranger',cursor}),{status:422});
    assert.throws(()=>read({...scope,cursor:cursor.slice(0,-5)+'abc'}),{status:422});
  }
  assert.throws(()=>read({cursor:'x'.repeat(121)}),{status:422});
});

test('the query planner seeks all lists and merges the authorized ranges without a temporary sort',t=>{
  const {db,connect}=fixture(t);
  connect();
  const plan=query=>db.prepare('EXPLAIN QUERY PLAN '+query).all(...(query===sharedPage?[{client:'a',owner:'u',collection:'c',cursor:''}]:['a','c',''])).map(row=>row.detail).join('\n');
  const shared=plan(sharedPage);
  assert.match(shared,/app_records_owner_page/);
  assert.match(shared,/app_reader_page\b/);
  assert.doesNotMatch(shared,/SCAN |TEMP B-TREE/);
  for(const condition of ['=? LIMIT 1','>? ORDER BY public_key LIMIT 101'])
    assert.match(plan(publicRecords+condition),/SEARCH .*app_records_public_page/);
});

test('repeated writes reuse record commands and still recheck the revision and owner',async t=>{
  const {Readable}=await import('node:stream');
  const {appRecordFixture}=await import('./scripts/app-record-capacity.mjs');
  const work=mkdtempSync(join(tmpdir(),'record-writes-'));
  const users=['first','second'].map(owner=>({owner,username:owner}));
  const fixture=appRecordFixture({work,users,dimensions:{accounts:10},writes:true});
  t.after(()=>{fixture.close();rmSync(work,{recursive:true});});
  const statements=[];
  const base=DatabaseSync.prototype.prepare;
  t.mock.method(DatabaseSync.prototype,'prepare',function(sql,...args){
    if(/\b(?:app_records|app_readers)\b/i.test(sql))statements.push(sql);
    return base.call(this,sql,...args);
  });
  async function send(path,method,index,revision=0){
    const req=Readable.from([Buffer.from(JSON.stringify({data:{index,note:'x'.repeat(50_000)},public:false}))]);
    req.method=method;
    req.headers={'content-type':'application/json','if-match':'"'+revision+'"'};
    let status,output;
    const res={writeHead(code){status=code;return this;},end(text){output=JSON.parse(text);}};
    await fixture.respond(req,res,new URL('https://sample.invalid/v1/apps/capacity/data/'+path+'/entry0'),index);
    return {status,output};
  }
  for(const path of ['feed','personal']){
    assert.equal((await send(path,'PUT',0)).status,200);
    const race=await Promise.all([send(path,'PUT',0,1),send(path,'PUT',0,1)]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    if(path==='personal'){
      assert.equal((await send(path,'PUT',1)).status,200);
      assert.equal((await send(path,'GET',1)).output.data.index,1);
    }
    const before=await send(path,'GET',0);
    assert.equal(before.output.data.index,0);
    assert.equal(before.output.revision,2);
    assert.equal((await send(path,'DELETE',0,1)).status,409);
    assert.equal((await send(path,'DELETE',0,2)).status,200);
    assert.equal((await send(path,'GET',0)).status,404);
    if(path==='personal')assert.equal((await send(path,'GET',1)).output.data.index,1);
  }
  assert.equal(statements.length,0);
});

test('private writes check access again inside the commit and fall back only after reauthorization',async t=>{
  const {Readable}=await import('node:stream');
  const client='sample',owner='user';
  const registry={has:()=>true,brand:()=>({owner:'developer',verified:true})};
  const calls=[];
  let revoked=false;
  const service=openApplicationData({path:':memory:',key:randomBytes(32),
    accounts:{available:()=>true},registry,
    authenticate:async(token,{privateWrite=false}={})=>{
      const id=token.at(-1);
      const identity={client,owner};
      if(revoked&&id==='x')return null;
      if(privateWrite)identity.currentForCommit=()=>{
        calls.push(id);
        if(id==='x')revoked=true;
        return id==='y';
      };
      return identity;
    }});
  t.after(()=>service.close());
  async function send(id,method='PUT',input={}){
    const req=Readable.from([Buffer.from(JSON.stringify({data:id,public:false,...input}))]);
    req.method=method;
    req.headers={authorization:'Bearer '+id.repeat(23),'content-type':'application/json','if-match':'"0"'};
    let status;
    const res={writeHead(c){status=c;return this;},end(){}};
    await service.handle(req,res,new URL('https://sample.invalid/v1/apps/sample/data/backups/'+id));
    return status;
  }
  assert.deepEqual(await Promise.all(['x','y','z'].map(id=>send(id))),[401,200,200]);
  assert.deepEqual(calls,['x','y','z']);
  revoked=false;
  assert.equal(await send('x','GET'),404);
  assert.equal(await send('y','GET'),200);
  assert.equal(await send('z','GET'),200);
  assert.equal(await send('a','PUT',{public:true}),200);
  assert.equal(await send('b','PUT',{data:'z'.repeat(20_000)}),200);
  assert.equal(calls.length,3);
  assert.equal(service.accountUsage(owner),4*1024+3*3+20_002);
});
