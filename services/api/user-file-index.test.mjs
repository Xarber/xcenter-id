// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {createAccountFiles} from './account-files.mjs';

const origin='https://files.example.test';
async function fixture(t,diskStats){
  const dir=mkdtempSync(join(tmpdir(),'xid-files-'));
  const database=join(dir,'files.db'),key=randomBytes(32);
  const external=new DatabaseSync(database);
  const accounts={current:req=>({owner:req.headers.cookie,hash:'test'})};
  let work,requests=0;
  const open=()=>createAccountFiles({database,key,origin,accounts,diskStats,fileAccess:async()=>{
    if(work&&++requests===2){const mutate=work;work=null;mutate();}
    return {owner:'alice',client:'demo',scopes:new Set(['files_read'])};
  }});
  let handle=open();
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)
    .catch(()=>res.writeHead(500).end())).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    external.close();rmSync(dir,{recursive:true,force:true});
  });
  const call=(method='GET',path='',body,user='alice')=>fetch('http://127.0.0.1:'+server.address().port+
    (user==='client'?'/v1':'/account')+'/files'+path,{method,headers:{
      origin,'content-type':'application/json','x-authnjs-request':'account-consent',
      ...(user==='client'?{authorization:'Bearer test'}:{cookie:user})},body:body&&JSON.stringify(body)});
  const put=async(name,body='hello')=>{
    const response=await call('POST','',{name,content:Buffer.from(body).toString('base64')});
    assert.equal(response.status,201);
    return (await response.json()).id;
  };
  return {call,put,external,reopen:()=>{handle=open();},mutateAtRecheck:cb=>{work=cb;requests=0;}};
}

test('encrypted listing index survives restart and refreshes on rename, corruption and deletion',async t=>{
  const {call,put,external,reopen}=await fixture(t);
  const name='private-library-title.txt',body='private content';
  const id=await put(name,body);
  const other=await put('second.txt','other');
  const hash=createHash('sha256').update(body).digest('hex');
  const get=async()=> (await (await call()).json()).files.find(v=>v.id===id);
  const before=await get();
  assert.equal(before.libraryKind,'notes');
  assert.equal(before.sha256,hash);
  const sealed=external.prepare('SELECT summary FROM user_file_index WHERE file=?');
  const copy=sealed.get(id).summary;
  for(const field of [name,body,hash,'notes'])assert.ok(!copy.includes(field));
  assert.equal((await (await call('GET','',undefined,'bob')).json()).files.length,0);
  reopen();
  assert.deepEqual(await get(),before);
  assert.equal(sealed.get(id).summary,copy);
  // A swapped projection cannot lend another file its name or digest.
  external.prepare('UPDATE user_file_index SET summary=? WHERE file=?').run(sealed.get(other).summary,id);
  assert.deepEqual(await get(),before);
  assert.notEqual(sealed.get(id).summary,copy);
  assert.equal((await call('PATCH','/'+id,{name:'renamed.js'})).status,200);
  assert.equal(sealed.get(id),undefined);
  const renamed=await get();
  assert.equal(renamed.name,'renamed.js');
  assert.equal(renamed.libraryKind,'code');
  assert.equal(renamed.sha256,hash);
  const single=await (await call('GET','/'+id+'?metadata=1')).json();
  assert.equal(single.name,renamed.name);
  assert.equal(single.sha256,hash);
  assert.equal((await call('DELETE','/'+id,{})).status,200);
  assert.equal(sealed.get(id),undefined);
  assert.equal(await get(),undefined);
});

test('a concurrent move into a protected folder withdraws warm entries before responding',async t=>{
  const {call,put,external,mutateAtRecheck}=await fixture(t);
  const id=await put('private.txt');
  const secure=await call('POST','/folders',{name:'Only me',secure:{method:'pin',pin:'137456'}});
  assert.equal(secure.status,201);
  const folder=(await secure.json()).id;
  const list=()=>call('GET','',undefined,'client').then(response=>response.json());
  assert.equal((await list()).files[0].id,id);
  const move=()=>external.prepare('INSERT INTO user_file_folders VALUES(?,?)').run(id,folder);
  mutateAtRecheck(move);
  assert.deepEqual((await list()).files,[]);
  assert.equal((await call('GET','?folder='+folder,undefined,'client')).status,404);
  assert.equal(external.prepare('SELECT 1 FROM user_file_index WHERE file=?').get(id),undefined);
  external.prepare('DELETE FROM user_file_folders WHERE file=?').run(id);
  assert.equal((await list()).files[0].id,id);
  mutateAtRecheck(move);
  assert.equal((await call('GET','/'+id+'?metadata=1',undefined,'client')).status,404);
  assert.equal((await call('GET','?view=offline-index&folder='+folder)).status,404);
  assert.deepEqual((await (await call('GET','?view=offline-index')).json()).files,[]);
});

test('disk pressure leaves uncached files readable without growing derived indexes or trusting stale metadata',async t=>{
  let low=false;
  const {call,put,external,mutateAtRecheck}=await fixture(t,()=>({bsize:4096,bavail:low?30:1024*1024}));
  const id=await put('cold.txt','bytes');
  const second=await put('other.txt','another');
  low=true;
  const counts=()=>['user_file_index','file_content_digests'].map(table=>
    external.prepare('SELECT count(*) AS n FROM '+table).get().n);
  assert.deepEqual(counts(),[0,0]);
  const list=async(user='alice')=>(await (await call('GET','',undefined,user)).json()).files;
  const item=async()=>await (await call('GET','/'+id+'?metadata=1')).json();
  const entry=(await list()).find(file=>file.id===id);
  assert.equal(entry.name,'cold.txt');
  assert.equal(entry.sha256,createHash('sha256').update('bytes').digest('hex'));
  assert.equal((await item()).sha256,entry.sha256);
  assert.equal((await list('client')).length,2);
  assert.deepEqual(await list('bob'),[]);
  assert.deepEqual(counts(),[0,0]);
  assert.equal((await call('POST','',{name:'new.txt',content:'YQ=='})).status,503);
  assert.equal((await call('POST','/uploads',{name:'new.txt',size:1})).status,503);
  assert.equal((await call('PATCH','/'+id,{text:'overwritten'})).status,503);
  assert.equal(await (await call('GET','/'+id)).text(),'bytes');
  mutateAtRecheck(()=>external.prepare('DELETE FROM user_files WHERE id=?').run(second));
  assert.deepEqual((await list('client')).map(file=>file.id),[id]);
  assert.deepEqual(counts(),[0,0]);
  low=false;
  assert.deepEqual((await list())[0],entry);
  assert.deepEqual(counts(),[1,1]);
});

test('fast and low-disk readers agree and a false root candidate cannot disclose a nested or foreign file',async t=>{
  let low=true;
  const {call,put,reopen,external}=await fixture(t,()=>({bsize:4096,bavail:low?32:1024*1024}));
  assert.equal(external.prepare("SELECT name FROM sqlite_schema WHERE name='user_folder_totals'").get(),undefined);
  low=false;
  const root=await put('root.txt');
  const nested=await put('nested.txt','inside');
  const folder=(await (await call('POST','/folders',{name:'Archive'})).json()).id;
  const foreign=(await (await call('POST','',{name:'bob.txt',content:'aGk='},'bob')).json()).id;
  external.prepare('INSERT INTO user_file_folders VALUES(?,?)').run(nested,folder);
  const list=async()=>await (await call()).json();
  const before=await list();
  assert.equal(before.folders[0].size,6);
  assert.equal(before.used,11);
  assert.deepEqual(before.files.map(row=>row.id),[root]);
  reopen();
  assert.deepEqual(await list(),before);
  const fake=external.prepare('INSERT INTO user_root_files VALUES(?,?)');
  fake.run('alice',foreign);
  fake.run('alice',nested);
  assert.deepEqual(await list(),before);
  assert.equal((await (await call('GET','?folder='+folder)).json()).files[0].id,nested);
});

test('both folder and root listing queries seek their respective membership indexes',async t=>{
  const capture=t.mock.method(DatabaseSync.prototype,'prepare');
  const {external}=await fixture(t);
  const sql=capture.mock.calls.map(call=>call.arguments[0])
    .filter(query=>query.includes('user_file_index x')&&query.includes('AS favorite'));
  capture.mock.restore();
  assert.equal(sql.length,2);
  for(const query of sql){
    const steps=external.prepare('EXPLAIN QUERY PLAN '+query).all(null,'alice','folder').map(row=>row.detail);
    assert.match(steps[0],query.includes('user_root_files')?/SEARCH r .*\(owner=\?\)/:/SEARCH l .*\(folder=\?\)/);
    assert.match(steps[1],/SEARCH f .*\(id=\?\)/);
    assert.ok(steps.every(detail=>!detail.includes('SCAN ')));
  }
});

test('a concurrent cold listing authenticates each small file once and reflects a subsequent rename',async t=>{
  const {call,put,external}=await fixture(t);
  const ids=[];
  for(let n=0;n<65;n++)ids.push(await put('entry-'+n+'.txt','item '+n));
  const transactions=t.mock.method(DatabaseSync.prototype,'exec');
  const reads=await Promise.all(Array.from({length:8},(_,n)=>call('GET','',undefined,n%2?'client':'alice').then(r=>r.json())));
  const writes=transactions.mock.calls.filter(({arguments:[sql]})=>sql==='BEGIN IMMEDIATE');
  transactions.mock.restore();
  assert.equal(writes.length,3);
  for(const [n,result] of reads.entries()){
    assert.equal(result.files.length,ids.length);
    for(const entry of result.files){
      const i=ids.indexOf(entry.id);
      assert.equal(entry.name,'entry-'+i+'.txt');
      assert.equal(entry.sha256,createHash('sha256').update('item '+i).digest('hex'));
      assert.equal(Object.hasOwn(entry,'libraryKind'),n%2===0);
    }
  }
  assert.equal(external.prepare('SELECT count(*) n FROM user_file_index').get().n,65);
  assert.equal((await call('PATCH','/'+ids[0],{name:'after.txt'})).status,200);
  const file=(await (await call()).json()).files.find(v=>v.id===ids[0]);
  assert.equal(file.name,'after.txt');
});

test('a capped library export rejects excessive metadata before opening any member payload',async t=>{
  const {call,external}=await fixture(t);
  const response=await call('POST','/folders',{name:'Archive',kind:'photos'});
  assert.equal(response.status,201);
  const {id}=await response.json();
  // A deliberately unreadable envelope would return 422 if opened.
  const insert=external.prepare("INSERT INTO user_files VALUES(?,'alice',0,?,zeroblob(32))");
  const link=external.prepare('INSERT INTO user_file_folders VALUES(?,?)');
  const download=()=>call('GET','/folders/'+id+'?libraryArchive=1');
  insert.run('large',32*1024*1024+1);
  link.run('large',id);
  assert.equal((await download()).status,413);
  external.exec("BEGIN; UPDATE user_files SET size=1 WHERE id='large'");
  for(let i=0;i<256;i++){
    insert.run('small'+i,0);
    link.run('small'+i,id);
  }
  external.exec('COMMIT');
  assert.equal((await download()).status,413);
});

test('warm pages rebind live favorites and roles, and reject swapped summaries or changed membership',async t=>{
  const {call,external}=await fixture(t);
  const album=await call('POST','/folders',{kind:'notes',name:'Journal'});
  assert.equal(album.status,201);
  const folder=(await album.json()).id;
  const ids=[];
  for(let i=0;i<35;i++){
    const response=await call('POST','',{folder,name:'entry-'+i+'.txt',content:Buffer.from('note '+i).toString('base64')});
    assert.equal(response.status,201);
    ids.push((await response.json()).id);
  }
  const list=async(user='alice')=>{
    const response=await call('GET','?folder='+folder,undefined,user);
    assert.equal(response.status,200);
    return (await response.json()).files;
  };
  const initial=await list();
  const [a,b]=initial;
  assert.equal(initial.length,35);
  assert.equal(a.favorite,false);
  assert.equal(a.libraryKind,'notes');
  assert.deepEqual(await list(),initial);
  external.prepare('INSERT INTO user_library_favorites VALUES(?,?,?,?)').run('alice',folder,a.id,'notes');
  const app=await list('client');
  assert.equal(app[0].favorite,true);
  assert.equal(Object.hasOwn(app[0],'libraryKind'),false);
  assert.equal(app[0].sha256,a.sha256);
  const replace=external.prepare('UPDATE user_file_index SET summary=(SELECT summary FROM user_file_index WHERE file=?) WHERE file=?');
  assert.equal(replace.run(b.id,a.id).changes,1);
  assert.deepEqual((await list())[0],{...a,favorite:true});
  assert.equal(external.prepare('SELECT count(DISTINCT summary) AS n FROM user_file_index').get().n,ids.length);
  external.exec('PRAGMA foreign_keys=ON');
  external.prepare('DELETE FROM user_file_folders WHERE file=?').run(a.id);
  assert.deepEqual(await list(),initial.slice(1));
  assert.equal((await (await call()).json()).files[0].id,a.id);
  assert.equal((await call('GET','?folder='+folder,undefined,'bob')).status,404);
});
