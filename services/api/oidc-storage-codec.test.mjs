// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from './fixtures/database.mjs';
import {existsSync,mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openOidcStore} from './oidc-store.mjs';
import {stageOidcLookups} from './stage-oidc-lookups.mjs';

const key=Buffer.alloc(32,32);
function files(t){
  const dir=mkdtempSync(join(tmpdir(),'xid-oidc-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return {dir,db:join(dir,'oidc.sqlite'),stage:join(dir,'stage')};
}
function legacy(db){
  const sql=new DatabaseSync(db);
  sql.exec('CREATE TABLE oidc_objects(model TEXT NOT NULL,id TEXT NOT NULL,grant_id TEXT,uid TEXT,user_code TEXT,expires INTEGER NOT NULL,consumed INTEGER,payload BLOB NOT NULL,PRIMARY KEY(model,id)) STRICT');
  sql.close();
  return openOidcStore(db,key);
}
test('new stores never use credentials as indexes, even for an unfamiliar token type',async t=>{
  const {db}=files(t),Adapter=openOidcStore(db,key);
  const sql=new DatabaseSync(db);
  t.after(()=>sql.close());
  const id='fixture-private-identifier',uid='fixture-private-uid',userCode='fixture-code';
  const seen=new Set();
  for(const name of ['AuthorizationCode','AccessToken','RefreshToken','DeviceCode','Interaction','Session','FutureArtifact']){
    const model=new Adapter(name);
    await model.upsert(id,{jti:id,uid,userCode},60);
    const row=sql.prepare('SELECT * FROM oidc_objects WHERE model=?').get(name);
    for(const v of [row.id,row.uid,row.user_code]){
      assert.equal(seen.has(v),false);
      seen.add(v);
    }
    assert.equal((await model.find(id)).jti,id);
    assert.equal((await model.findByUid(uid)).jti,id);
    assert.equal((await model.findByUserCode(userCode)).jti,id);
    assert.equal(await model.find(row.id),undefined);
    assert.equal(await model.findByUid(row.uid),undefined);
    assert.equal(await model.findByUserCode(row.user_code),undefined);
    await assert.rejects(model.consume(row.id),{code:'already_consumed'});
    await model.destroy(row.id);
    assert.equal((await model.find(id)).consumed,undefined);
  }
  for(const plaintext of [id,uid,userCode])assert.equal(readFileSync(db).includes(plaintext),false);
  assert.throws(()=>openOidcStore(db,Buffer.alloc(32,3)),/storage key/);
  sql.exec("UPDATE oidc_objects SET uid='changed' WHERE model='Session'");
  await assert.rejects(new Adapter('Session').find(id),/lookup fields/);
  sql.exec('UPDATE oidc_storage SET version=4');
  assert.throws(()=>openOidcStore(db,key),/storage format/);
});
test('staging a legacy store preserves device approvals, revocation, grant copies and consumed codes',async t=>{
  const {db,stage}=files(t),Old=legacy(db);
  const id='fixture-private-old-id',grantId='fixture-grant',userCode='fixture-pairing',uid='fixture-private-uid';
  await new Old('Grant').upsert(grantId,{clientId:'fixture-client',accountId:'fixture-account'},100);
  await new Old('ClaimSelection').upsert(grantId,{email:true},100);
  await new Old('DeviceCode').upsert(id,{jti:id,uid,userCode},100);
  await new Old('AccessToken').upsert(id,{grantId},100);
  await new Old('RefreshToken').upsert(id,{grantId},100);
  await new Old('RefreshToken').consume(id);
  const before=readFileSync(db);
  assert.equal(before.includes(id),false);
  const oldReader=new DatabaseSync(db,{readOnly:true});
  try{assert.ok(oldReader.prepare('SELECT 1 FROM oidc_objects WHERE id=?').get(id));}finally{oldReader.close();}
  assert.deepEqual(stageOidcLookups(db,stage,key),{verified:5});
  assert.deepEqual(readFileSync(db),before);
  assert.equal((await new Old('DeviceCode').findByUserCode(userCode)).uid,uid);
  const target=join(stage,'oidc.sqlite');
  for(const s of [id,uid,userCode])assert.equal(readFileSync(target).includes(s),false);
  assert.equal(statSync(target).mode&0o077,0);
  assert.throws(()=>stageOidcLookups(target,stage+'2',key),/already protected/);
  const Adapter=openOidcStore(target,key);
  const device=new Adapter('DeviceCode');
  assert.equal((await device.findByUid(uid)).jti,id);
  assert.equal(device.nativeDevice(id,'claim'),true);
  assert.equal(device.nativeDevice(id,'claim'),false);
  assert.equal(device.nativeDevice(id,'release'),true);
  assert.equal(device.nativeDevice(id,'claim'),true);
  assert.equal(device.nativeDevice(id,'finish',{grantId,accountId:'fixture-account'}),true);
  assert.equal((await device.findByUserCode(userCode)).nativeCompleted,true);
  await assert.rejects(device.upsert(id,{uid,userCode},60),/already handled/);
  await assert.rejects(new Adapter('RefreshToken').consume(id),{code:'already_consumed',grantId});
  const grants=new Adapter('Grant');
  assert.ok(grants.copyGrant(grantId,'replacement','fixture-account','fixture-client'));
  assert.equal((await new Adapter('ClaimSelection').find('replacement')).email,true);
  await new Adapter('AccessToken').revokeByGrantId(grantId);
  assert.equal(await new Adapter('AccessToken').find(id),undefined);
  await device.destroy(id);
  assert.equal(await device.findByUid(uid),undefined);
});
test('unknown schemas, wrong keys and tampering cannot produce an activatable database',async t=>{
  const {db,stage}=files(t),Old=legacy(db);
  const attempt=(prefix,keyUsed=key)=>{
    const dir=stage+prefix;
    assert.throws(()=>stageOidcLookups(db,dir,keyUsed));
    assert.equal(existsSync(join(dir,'oidc.sqlite')),false);
  };
  attempt('empty');
  await new Old('DeviceCode').upsert('fixture',{userCode:'expected'},100);
  attempt('wrong-key',Buffer.alloc(32,22));
  const sql=new DatabaseSync(db);
  try{
    sql.exec("UPDATE oidc_objects SET user_code='unexpected'");
    attempt('wrong-index');
    sql.exec('CREATE TABLE more(data TEXT)');
    attempt('unknown');
  }finally{sql.close();}
});
