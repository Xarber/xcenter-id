// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,hkdfSync,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync,symlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {profileEnvelope} from './account-metadata.mjs';
import {openLyrics} from './music-lyrics.mjs';
import {ensureFileInventory} from './user-file-inventory.mjs';
import {stageLyricLookups} from './stage-lyric-lookups.mjs';

function build(t,tweak){
  const root=mkdtempSync(join(tmpdir(),'xid-index-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const source=join(root,'input'),destination=join(root,'copy');
  mkdirSync(source);
  const key=randomBytes(32),fileKey=Buffer.from(hkdfSync('sha256',key,'','authnjs.files.v1',32));
  const accounts=new DatabaseSync(join(source,'accounts.sqlite'));
  const envelope=profileEnvelope(key,'owner','sample',{name:'Fixture'});
  accounts.exec('CREATE TABLE identity_profiles(owner TEXT,username TEXT,given_name TEXT)');
  accounts.prepare('INSERT INTO identity_profiles VALUES(?,?,?)').run('owner','sample',envelope);
  accounts.close();
  const file='user-files.sqlite',input=join(source,file),output=join(destination,file);
  const db=new DatabaseSync(input);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE user_files(id TEXT PRIMARY KEY,owner TEXT NOT NULL,created INTEGER NOT NULL,size INTEGER NOT NULL,envelope BLOB NOT NULL) STRICT;
    CREATE TABLE user_file_folders(file TEXT PRIMARY KEY REFERENCES user_files(id),folder TEXT,owner TEXT) STRICT;`);
  const storage=openLyrics(db,fileKey);
  const digest=createHash('sha256').update('synthetic file').digest('hex');
  const data={lines:[{value:'Fixture'}],timing:'plain'};
  for(let i=0;i<4;i++){
    const owner=i===2?'two':'one',id='track'+i;
    db.prepare('INSERT INTO user_files VALUES(?,?,1,17,?)').run(id,owner,randomBytes(17));
    storage.write(owner,id,digest,data);
    if(i<3)db.prepare('UPDATE imported_lyrics SET digest=? WHERE file=?').run(digest,id);
  }
  ensureFileInventory(db,()=>true);
  tweak?.(db);
  const old=db.prepare('SELECT * FROM imported_lyrics ORDER BY file').all();
  db.close();
  const bytes=readFileSync(input);
  return {source,destination,key,fileKey,digest,data,input,output,bytes,old};
}

test('protect old fingerprints only on a verified private copy and preserve all current lookups',async t=>{
  const {source,destination,key,fileKey,digest,data,input,output,bytes,old}=build(t);
  const report=await stageLyricLookups(source,destination,key);
  assert.deepEqual(report,{total:4,converted:3,copied:true});
  assert.deepEqual(readFileSync(input),bytes);
  assert.equal(readFileSync(output).includes(Buffer.from(digest)),false);
  assert.equal(statSync(output).mode&0o077,0);
  assert.equal(statSync(destination).mode&0o077,0);
  const db=new DatabaseSync(output,{readOnly:true});
  try{
    const rows=db.prepare('SELECT * FROM imported_lyrics ORDER BY file').all();
    assert.equal(new Set(rows.map(r=>r.digest)).size,4);
    assert.deepEqual(rows[3],old[3]);
    const lyrics=openLyrics(db,fileKey);
    for(const [index,row] of rows.entries()){
      assert.deepEqual(row.envelope,old[index].envelope);
      assert.deepEqual(lyrics.read(row.owner,row.file,digest),data);
      assert.equal(lyrics.read(row.owner,row.file,'b'.repeat(64)),null);
    }
  }finally{db.close();}
  await assert.rejects(stageLyricLookups(source,destination,key));
});

test('a current source needs no duplicate database',async t=>{
  const {source,destination,key}=build(t,db=>db.exec("DELETE FROM imported_lyrics WHERE file!='track3'"));
  assert.deepEqual(await stageLyricLookups(source,destination,key),{total:1,converted:0,copied:false});
  assert.equal(existsSync(destination),false);
});

test('operator command logs counts only and never replaces an existing output',t=>{
  const {source,destination,key,output,input,bytes}=build(t);
  const config=join(source,'private.json');
  const run=(...params)=>spawnSync(process.execPath,['--no-warnings',fileURLToPath(new URL('./stage-lyric-lookups.mjs',import.meta.url)),source,destination,...params],
    {encoding:'utf8',env:{...process.env,AUTHNJS_OIDC_CONFIG:config}});
  writeFileSync(config,JSON.stringify({profileKey:randomBytes(32).toString('hex')}),{mode:0o600});
  const wrong=run();
  assert.equal(wrong.status,1);
  assert.equal(wrong.stdout,'');
  assert.equal(wrong.stderr.includes(source),false);
  assert.equal(existsSync(destination),false);
  writeFileSync(config,JSON.stringify({profileKey:key.toString('hex')}));
  assert.equal(run('--replace').status,1);
  const ok=run();
  assert.equal(ok.status,0,ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout),{total:4,converted:3,copied:true});
  const staged=readFileSync(output);
  assert.equal(run().status,1);
  assert.deepEqual(readFileSync(output),staged);
  assert.deepEqual(readFileSync(input),bytes);
});

test('refuse symbolic snapshot files and writes through an alias of the source',async t=>{
  const {source,destination,key}=build(t);
  symlinkSync(source,destination,'dir');
  await assert.rejects(stageLyricLookups(source,join(destination,'staged'),key));
  const staging=join(source,'..','with-links');
  mkdirSync(staging);
  for(const name of ['accounts.sqlite','user-files.sqlite'])symlinkSync(join(source,name),join(staging,name));
  await assert.rejects(stageLyricLookups(staging,join(source,'..','new-copy'),key));
});

test('refuse wrong keys, nested destinations, malformed lookups, mismatched owners and corrupt data',async t=>{
  const {source,destination,key}=build(t);
  await assert.rejects(stageLyricLookups(source,destination,randomBytes(32)));
  await assert.rejects(stageLyricLookups(source,join(source,'partial'),key));
  for(const sql of [
    "UPDATE imported_lyrics SET owner='other' WHERE file='track1'",
    "UPDATE imported_lyrics SET digest='unknown' WHERE file='track2'",
    "UPDATE imported_lyrics SET envelope=randomblob(56) WHERE file='track2'",
    "CREATE TRIGGER unexpected AFTER UPDATE ON imported_lyrics BEGIN DELETE FROM user_files; END",
    "UPDATE user_folder_totals SET bytes=0",
  ]){
    const fixture=build(t,db=>db.exec(sql));
    await assert.rejects(stageLyricLookups(fixture.source,fixture.destination,fixture.key));
    assert.equal(existsSync(fixture.output),false);
    assert.deepEqual(readFileSync(fixture.input),fixture.bytes);
  }
});
