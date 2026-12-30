// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {hkdfSync,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {profileEnvelope} from './account-metadata.mjs';
import {createRecordPages} from './app-record-pages.mjs';
import {openRecordNames,readRecordPayload} from './app-record-names.mjs';
import {openApplicationData} from './application-data.mjs';
import {openAppSnapshots} from './app-snapshots.mjs';
import {fixtureWriter} from './scripts/app-record-capacity.mjs';
import {stageAppRecordNames} from './stage-app-record-names.mjs';

const client='catalog',group='PersonalFavorites',identifier='ProjectAmber',recipient='reader';
function setup(t,legacy=false){
  const dir=mkdtempSync(join(tmpdir(),'xid-record-copy-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'source'),dest=join(dir,'sealed');
  mkdirSync(source);
  const profileKey=randomBytes(32);
  const accounts=new DatabaseSync(join(source,'accounts.sqlite'));
  accounts.exec('CREATE TABLE identity_profiles(owner TEXT,username TEXT,given_name TEXT)');
  accounts.prepare('INSERT INTO identity_profiles VALUES(?,?,?)').run('demo','tester',profileEnvelope(profileKey,'demo','tester',{given:'Test'}));
  accounts.close();
  const key=Buffer.from(hkdfSync('sha256',profileKey,'','xcenter.appdata.v1',32));
  const path=join(source,'app-data.sqlite');
  if(legacy){
    const previous=new DatabaseSync(path);
    previous.exec(`CREATE TABLE app_records(client TEXT NOT NULL,owner TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,
      public_key TEXT NOT NULL,readers TEXT NOT NULL,public INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL,
      bytes INTEGER NOT NULL,envelope BLOB NOT NULL,PRIMARY KEY(client,owner,collection,id)) STRICT;`);
    previous.close();
  }
  openApplicationData({path,key,registry:{},accounts:{}}).close();
  const db=new DatabaseSync(path);
  const names=openRecordNames(db,key);
  const add=fixtureWriter(db,key,client);
  const address=add('author',group,identifier,1,recipient,'demo');
  add('author',group,'unselected',0,null,'other');
  const snapshots=openAppSnapshots(db,{names});
  snapshots.set(client,{version:1,restore:true,selection:{records:[group+'/'+identifier],files:'none'}});
  const capture=()=>snapshots.create('author',client,()=>10**6,assert.fail);
  const first=capture(),second=capture();
  assert.equal(first.records,1);
  assert.equal(first.sha256,second.sha256);
  assert.equal(db.prepare('SELECT count(*) n FROM app_snapshot_record_versions').get().n,1);
  t.after(()=>{if(db.isOpen)db.close();});
  return {source,dir,dest,path,key,profileKey,db,add,address,names,first,snapshots};
}
function pages(db,key,available=()=>true){
  const read=createRecordPages(db,key,{available},row=>({data:JSON.parse(readRecordPayload(key,row))}));
  return options=>read({client,collection:group,cursor:'',...options});
}
function verifyHidden(path,address){
  const raw=readFileSync(path);
  for(const sample of [group,identifier,address])assert.ok(!raw.includes(sample));
}

test('new stores seal names, public addresses, reader indexes, policies and selected records without exposing aliases',t=>{
  const {db,key,path,address,names,first,snapshots}=setup(t);
  assert.equal(names.sealed,true);
  verifyHidden(path,address);
  const read=pages(db,key);
  for(const query of [{owner:'author',id:identifier},{owner:recipient,id:address,includeShares:true},{id:address}]){
    assert.equal(read(query).data.id,identifier);
  }
  assert.equal(read({owner:recipient,id:address}),null);
  assert.equal(read({owner:'outsider',id:address,includeShares:true}),null);
  assert.deepEqual(snapshots.list('author',client)[0].selection,first.selection);
  const [a,b]=db.prepare('SELECT * FROM app_records').all();
  assert.notEqual(a.id,b.id);
  for(const changed of [{sealed_name:b.sealed_name},{owner:'other'},{client:'other'},{public_key:b.public_key},{sealed_name:'legacy'}])
    assert.throws(()=>names.open({...a,...changed}));
  assert.throws(()=>openRecordNames(db,randomBytes(32)));
  db.exec('UPDATE app_snapshot_policies SET restore=0');
  assert.throws(()=>snapshots.policy(client));
  db.exec("UPDATE app_snapshots SET selection='{}'");
  assert.throws(()=>snapshots.list('author',client));
  db.exec('DROP TABLE app_record_name_format');
  assert.throws(()=>openRecordNames(db,key,{initialize:true}));
});

test('protected pages preserve point reads, advance over offline owners and isolate opaque cursors',t=>{
  const {db,key,add,address}=setup(t);
  const expected=new Set([address]);
  db.exec('BEGIN IMMEDIATE');
  for(let i=0;i<215;i++)expected.add(add('writer-'+i,group,identifier,1,recipient,'test'));
  db.exec('COMMIT');
  const online=pages(db,key);
  for(const options of [{},{owner:recipient,includeShares:true}]){
    const seen=new Set();
    let cursor='';
    do{
      const data=online({...options,cursor});
      for(const row of data.records){
        assert.ok(!seen.has(row.id));
        assert.equal(online({...options,id:row.id}).data.id,identifier);
        seen.add(row.id);
      }
      cursor=data.nextCursor;
    }while(cursor);
    assert.deepEqual(seen,expected);
    const unavailable=pages(db,key,()=>false);
    const first=unavailable(options);
    assert.deepEqual(first.records,[]);
    const next=first.nextCursor;
    assert.ok(next&&!next.includes(identifier));
    assert.equal(online({...options,cursor:next}).records.length,100);
    assert.throws(()=>online({...options,collection:'other',cursor:next}),/Invalid cursor/);
    assert.throws(()=>online({...options,cursor:'!injected'}),/Invalid cursor/);
  }
});

test('staging reopens and authenticates a copy while retaining logical names, grants, snapshots, hashes and deduplication',async t=>{
  const {source,dest,path,profileKey,key,address,db,first}=setup(t,true);
  db.exec('ANALYZE');
  db.close();
  const before=readFileSync(path);
  const counts=await stageAppRecordNames(source,dest,profileKey);
  assert.deepEqual(counts,{app_records:2,app_snapshot_record_versions:1,app_snapshot_policies:1,app_snapshots:2,app_readers:1,app_reader_pages:1});
  assert.ok(before.equals(readFileSync(path)));
  const copy=join(dest,'app-data.sqlite');
  verifyHidden(copy,address);
  for(const [file,sealed] of [[copy,true],[path,false]]){
    openApplicationData({path:file,key,registry:{},accounts:{}}).close();
    const next=new DatabaseSync(file);
    try{
      const names=openRecordNames(next,key);
      assert.equal(names.sealed,sealed);
      const read=pages(next,key);
      assert.equal(read({owner:recipient,id:address,includeShares:true}).data.id,identifier);
      assert.equal(read({owner:'author',id:identifier}).id,identifier);
      assert.equal(read({id:address}).data.id,identifier);
      const snapshots=openAppSnapshots(next,{names});
      assert.equal(snapshots.create('author',client,()=>10**6,assert.fail).sha256,first.sha256);
      assert.equal(next.prepare('SELECT count(*) n FROM app_snapshot_record_versions').get().n,1);
      snapshots.requestRestore('author',client,first.id,assert.fail);
      assert.equal(snapshots.list('author',client).length,3);
    }finally{next.close();}
  }
  await assert.rejects(stageAppRecordNames(source,dest,profileKey));
});

test('wrong keys, modified payloads and in-place destinations fail before publication',async t=>{
  const {source,dest,path,db,profileKey}=setup(t,true);
  await assert.rejects(stageAppRecordNames(source,dest,randomBytes(32)));
  assert.equal(existsSync(dest),false);
  await assert.rejects(stageAppRecordNames(source,join(source,'temp'),profileKey));
  db.exec("UPDATE app_records SET envelope=X'00'");
  db.close();
  const before=readFileSync(path);
  await assert.rejects(stageAppRecordNames(source,dest,profileKey));
  assert.equal(existsSync(join(dest,'app-data.sqlite')),false);
  assert.ok(before.equals(readFileSync(path)));
});

test('repeat page reads recheck data, grants, labels and availability before reusing verified contents',t=>{
  const {db,key,add}=setup(t);
  for(let i=0;i<36;i++)add('writer-'+i,group,identifier,1,recipient,'test');
  const absent=new Set();
  let decoded=0;
  const read=createRecordPages(db,key,{available:owner=>!absent.has(owner)},row=>{
    decoded++;
    return {data:JSON.parse(readRecordPayload(key,row))};
  });
  const page=(owner=recipient)=>read({client,owner,includeShares:!!owner,collection:group,cursor:''}).records;
  const first=page();
  assert.equal(first.length,37);
  first[0].data.writer='changed by caller';
  assert.ok(page().every(row=>row.data.writer!=='changed by caller'));
  assert.equal(decoded,37);
  assert.deepEqual(page('stranger'),[]);
  assert.equal(page(null).length,37);
  assert.ok(page(null).every(row=>!row.shared));
  absent.add('writer-1');
  assert.equal(page().length,36);
  absent.clear();
  assert.equal(page().length,37);
  db.exec("DELETE FROM app_readers WHERE owner='writer-2'");
  assert.equal(page().length,36);
  assert.equal(page(null).length,37);
  for(const column of ['sealed_name','envelope','readers','revision']){
    db.exec('BEGIN IMMEDIATE');
    try{
      const changed={sealed_name:"'wrong'",envelope:"X'00'",readers:"'[]'",revision:7};
      db.exec("UPDATE app_records SET "+column+"="+changed[column]+" WHERE owner='writer-3'");
      assert.throws(()=>page(null));
    }finally{db.exec('ROLLBACK');}
    assert.equal(page(null).length,37);
  }
  read.close();
});
