// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import {encryptedStream,exportIdentity} from './sealed-stream.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync as Plain} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {chmodSync,cpSync,existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {backup,DatabaseSync} from './fixtures/database.mjs';
import {verifyEncryptedDatabase,storageKey} from './secure-database.mjs';
import {encryptState,verifyState} from './encrypt-state.mjs';

const keyPath=process.env.XID_STORAGE_KEY_FILE;
const value='fixture-sensitive@example.invalid';
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'xid-pages-'));
  t.after(()=>{process.env.XID_STORAGE_KEY_FILE=keyPath;rmSync(root,{recursive:true,force:true});});
  return name=>join(root,name);
}
function opaque(path){
  const bytes=readFileSync(path);
  assert.equal(bytes.includes('SQLite format 3'),false);
  assert.equal(bytes.includes(value),false);
  assert.equal(bytes.includes('private_objects'),false);
  const plain=new Plain(path,{readOnly:true});
  try{assert.throws(()=>plain.prepare('SELECT * FROM sqlite_schema').all());}
  finally{plain.close();}
}
test('standalone API first start creates one private encrypted store for both connections',async t=>{
  const path=setup(t);
  const child=spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{
    env:{XID_STORAGE_KEY_FILE:keyPath,AUTHNJS_DATA_DIR:path('data'),AUTHNJS_PORT:'0',
      AUTHNJS_ISSUER:'https://issuer.example.invalid',AUTHNJS_JWKS_URL:'https://issuer.example.invalid/jwks',
      AUTHNJS_DATA_KEY_HEX:randomBytes(32).toString('hex'),AUTHNJS_AUDIENCE:'test',
      AUTHNJS_USER_SCOPE:'test',AUTHNJS_CONSOLE_CLIENT:'console',AUTHNJS_DEVELOPER_CLIENT:'developer'},
    stdio:['ignore','pipe','pipe']
  });
  const exit=once(child,'exit');
  try{
    const [line]=await Promise.race([once(child.stdout,'data',{signal:AbortSignal.timeout(10000)}),exit]);
    assert.match(String(line),/API listening/);
    const database=path('data/authnjs.sqlite');
    opaque(database);
    assert.equal(statSync(database).mode&0o077,0);
  }finally{child.kill();await exit;}
});
function fixture(db){
  db.exec(`PRAGMA user_version=81; PRAGMA application_id=32;
    CREATE TABLE private_objects(key TEXT UNIQUE, details BLOB, rev INTEGER) STRICT;
    CREATE INDEX private_lookup ON private_objects(rev);
    CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT) STRICT;
    INSERT INTO tokens(note) VALUES ('first'),('second');DELETE FROM tokens WHERE id=2;
    CREATE TABLE page_map (a TEXT, b INTEGER, PRIMARY KEY(a,b)) STRICT, WITHOUT ROWID;
    INSERT INTO page_map VALUES ('a',-3),('a',14);
    CREATE VIEW token_view AS SELECT * FROM tokens;
    CREATE TRIGGER t AFTER INSERT ON tokens BEGIN UPDATE tokens SET note='triggered' WHERE id=new.id; END;
    INSERT INTO private_objects(rowid,key,details,rev) VALUES(-1,'zero',x'',0);
    ANALYZE;`);
  db.prepare('INSERT INTO private_objects(rowid,key,details,rev) VALUES (103,?,?,?)')
    .run(value,Buffer.from([1,0,254,0,55]),9223372036854775806n);
}
function verify(path){
  opaque(path);
  verifyEncryptedDatabase(path,{full:true});
  const db=new DatabaseSync(path);
  try{
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,81);
    assert.equal(db.prepare('PRAGMA application_id').get().application_id,32);
    assert.equal(db.prepare('SELECT note FROM token_view').get().note,'first');
    const row=db.prepare('SELECT rowid,rev,details FROM private_objects WHERE key=?').safeIntegers().get(value);
    assert.deepEqual(row,{rowid:103n,rev:9223372036854775806n,details:Buffer.from([1,0,254,0,55])});
    assert.equal(db.prepare('SELECT count(*) n FROM page_map').get().n,2);
    assert.equal(db.prepare('INSERT INTO tokens(note) VALUES (?)').run('three').lastInsertRowid,3);
    assert.equal(db.prepare('SELECT note FROM token_view WHERE id=3').get().note,'triggered');
  }finally{db.close();}
}

test('no startup in plaintext, unkeyed, or with a misplaced key, including copied volumes',t=>{
  const p=setup(t),db=p('state.sqlite');
  const raw=new Plain(db);fixture(raw);raw.close();
  const before=digest(db);
  for(const options of [{readOnly:true},{}])assert.throws(()=>new DatabaseSync(db,options));
  assert.equal(digest(db),before);
  process.env.XID_STORAGE_KEY_FILE=p('key');
  assert.throws(()=>new DatabaseSync(p('missing')));
  assert.equal(existsSync(p('missing')),false);
  for(const key of [Buffer.alloc(32),randomBytes(31),randomBytes(33)]){
    writeFileSync(p('key'),key,{mode:0o600});assert.throws(storageKey);
  }
  writeFileSync(p('key'),randomBytes(32));chmodSync(p('key'),0o644);assert.throws(storageKey);
  unlinkSync(p('key'));symlinkSync(keyPath,p('key'));assert.throws(storageKey);
  unlinkSync(p('key'));linkSync(keyPath,p('key'));assert.throws(storageKey);
  unlinkSync(p('key'));process.env.XID_STORAGE_KEY_FILE=keyPath;
  writeFileSync(p('truncated'),Buffer.alloc(0));
  assert.throws(()=>new DatabaseSync(p('truncated')));
  writeFileSync(p('orphan-wal'),Buffer.alloc(0));
  assert.throws(()=>new DatabaseSync(p('orphan')));
  const live=new DatabaseSync(p('valid'));fixture(live);live.close();
  process.env.XID_STORAGE_KEY_FILE=p('wrong');
  writeFileSync(p('wrong'),randomBytes(32),{mode:0o600});
  assert.throws(()=>new DatabaseSync(p('valid')));
  process.env.XID_STORAGE_KEY_FILE=keyPath;
  const bytes=readFileSync(p('valid'));
  bytes[1024]^=1;writeFileSync(p('changed'),bytes);
  assert.throws(()=>verifyEncryptedDatabase(p('changed'),{full:true}));
  verify(p('valid'));
});

test('encryption covers indexes, WAL, rollback journals and independent encrypted snapshots',async t=>{
  const p=setup(t),path=p('vault.sqlite'),db=new DatabaseSync(path);
  try{
    fixture(db);
    db.exec('BEGIN IMMEDIATE; DELETE FROM private_objects');
    assert.equal(readFileSync(path+'-journal').includes(value),false);
    db.exec('ROLLBACK;PRAGMA journal_mode=WAL;');
    db.prepare('UPDATE private_objects SET rev=77 WHERE key=?').run('zero');
    assert.ok(statSync(path+'-wal').size>0);
    assert.equal(readFileSync(path+'-wal').includes(value),false);
    db.exec('BEGIN');
    await backup(db,p('held'));
    assert.equal(db.isTransaction,true);db.exec('ROLLBACK');
    await backup(db,p('online'));
    await assert.rejects(backup(db,p('online')));
    assert.notEqual(digest(p('held')),digest(p('online')));
    verify(p('held'));verify(p('online'));
  }finally{db.close();}
  verify(path);
});

test('migration accepts complete stopped sets only and verifies opaque, exact copies',t=>{
  const p=setup(t),source=p('old'),target=p('new');
  mkdirSync(source);
  const raw=new Plain(join(source,'accounts.sqlite'));fixture(raw);raw.close();
  const initial=digest(join(source,'accounts.sqlite'));
  assert.throws(()=>encryptState(source,target));
  for(const db of ['app-data','apps','oidc','mail','sample-data','user-files'])cpSync(join(source,'accounts.sqlite'),join(source,db+'.sqlite'));
  writeFileSync(join(source,'.secure-folders-enabled'),'');
  const bad=join(source,'mail.sqlite-wal');writeFileSync(bad,'bad');
  assert.throws(()=>encryptState(source,target));
  unlinkSync(bad);symlinkSync(join(source,'mail.sqlite'),join(source,'test.sqlite'));
  assert.throws(()=>encryptState(source,target));unlinkSync(join(source,'test.sqlite'));
  assert.throws(()=>encryptState(source,join(source,'nested')));
  assert.equal(encryptState(source,target),7);
  assert.equal(verifyState(target),7);
  assert.equal(existsSync(join(target,'.secure-folders-enabled')),true);
  assert.throws(()=>encryptState(source,target));
  for(const file of readdirSync(target).filter(file=>file.endsWith('.sqlite'))){
    assert.equal(digest(join(source,file)),initial);
    assert.equal(statSync(join(target,file)).mode&0o077,0);
    verify(join(target,file));
  }
});

test('wrapped storage key and historical archives round trip with separate operator configuration',async t=>{
  const p=setup(t);
  const oidc=p('oidc.json');
  const profile=randomBytes(32);
  writeFileSync(oidc,JSON.stringify({profileKey:profile.toString('hex')}));
  const run=(mode,source,target,expected=true,input)=>{
    const call=spawnSync(process.execPath,[fileURLToPath(new URL('./storage-recovery.mjs',import.meta.url)),mode,source,target],{
      env:{...process.env,AUTHNJS_OIDC_CONFIG:oidc},encoding:'utf8',input
    });
    assert.equal(call.status===0,expected,call.stderr);
    assert.equal(call.stdout,expected?'Verified recovery operation.\n':'');
  };
  run('wrap-key',keyPath,p('key.age'));run('restore-key',p('key.age'),p('new-key'));
  assert.equal(digest(p('new-key')),digest(keyPath));
  assert.equal(statSync(p('new-key')).mode&0o777,0o400);
  run('restore-key',p('key.age'),p('new-key'),false);
  writeFileSync(p('old'),Buffer.concat([Buffer.from(value),randomBytes(3*65536)]));
  run('seal',p('old'),p('old.age'));run('restore-archive',p('old.age'),p('restore'));
  assert.equal(digest(p('old')),digest(p('restore')));
  run('seal','-',p('stream.age'),true,readFileSync(p('old')));
  run('verify-archive',p('stream.age'),digest(p('old')));
  run('verify-archive',p('stream.age'),digest(p('new-key')),false);
  const previous=await encryptedStream(await exportIdentity(profile,'archive','state'),[readFileSync(p('old'))]);
  writeFileSync(p('prior.age'),new Uint8Array(await new Response(previous).arrayBuffer()));
  run('verify-archive',p('prior.age'),digest(p('old')),false);
  run('convert-archive',p('prior.age'),p('converted.age'));
  run('convert-archive',p('old.age'),p('invalid.age'),false);
  run('verify-archive',p('converted.age'),digest(p('old')));
  const bytes=readFileSync(p('stream.age'));
  writeFileSync(p('short.age'),bytes.subarray(0,-1));
  run('restore-archive',p('short.age'),p('untrusted'),false);
  assert.equal(existsSync(p('untrusted')),false);
  assert.equal(readFileSync(p('old.age')).includes(value),false);
  writeFileSync(oidc,JSON.stringify({profileKey:randomBytes(32).toString('hex')}));
  run('verify-archive',p('converted.age'),digest(p('old')));
  run('restore-key',p('key.age'),p('other'),false);
  assert.equal(existsSync(p('other')),false);
});
