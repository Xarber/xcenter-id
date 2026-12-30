import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openOidcStore } from './oidc-store.mjs';
import {DatabaseSync} from './fixtures/database.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('expiry is immediate even while expired rows are draining in batches',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-grants-'));
  const file=join(dir,'oidc.sqlite'),key=Buffer.alloc(32,44);
  const Initial=openOidcStore(file,key);
  const old=new Initial('AuthorizationCode');
  const db=new DatabaseSync(file);
  try{
    await old.upsert('fresh',{uid:'fresh-uid'},120);
    for(let i=0;i<260;i++)await old.upsert('old'+i,{uid:'uid'+i,userCode:'code'+i},-300+i);
    const Adapter=openOidcStore(file,key);
    const codes=new Adapter('AuthorizationCode');
    const remaining=()=>db.prepare('SELECT count(*) AS n FROM oidc_objects WHERE expires<=?').get(Math.floor(Date.now()/1000)).n;
    assert.equal(remaining(),260);
    await codes.upsert('live',{},120);
    assert.equal(remaining(),132);
    assert.equal(await codes.find('old259'),undefined);
    assert.equal(await codes.findByUid('uid259'),undefined);
    assert.equal(await codes.findByUserCode('code259'),undefined);
    await assert.rejects(codes.consume('old259'),{code:'already_consumed'});
    await codes.upsert('live',{},120);
    assert.equal(remaining(),4);
    await codes.upsert('live',{},120);
    assert.equal(remaining(),0);
    assert.equal((await codes.find('fresh')).uid,'fresh-uid');
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('renewal extends a live grant without overwriting its scope or restoring a revoked grant',async()=>{
  const Adapter=openOidcStore(':memory:',Buffer.alloc(32,44));
  const grants=new Adapter('Grant');
  const ttl=14*86400;
  await grants.upsert('fixture-grant',{openid:{scope:'openid offline_access'},exp:Math.floor(Date.now()/1000)+60},60);
  assert.equal(grants.renewGrant('fixture-grant',ttl),true);
  const renewed=await grants.find('fixture-grant');
  assert.equal(renewed.openid.scope,'openid offline_access');
  assert.ok(renewed.exp>=Math.floor(Date.now()/1000)+ttl-1);
  await grants.destroy('fixture-grant');
  assert.equal(grants.renewGrant('fixture-grant',ttl),false);
  assert.equal(await grants.find('fixture-grant'),undefined);
});

test('only one concurrent consumer claims a refresh token and replay identifies its grant',async()=>{
  const Adapter=openOidcStore(':memory:',Buffer.alloc(32,45));
  const tokens=new Adapter('RefreshToken');
  await tokens.upsert('fixture-token',{grantId:'fixture-grant'},60);
  const attempts=await Promise.allSettled([tokens.consume('fixture-token'),tokens.consume('fixture-token')]);
  assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
  const rejected=attempts.find(result=>result.status==='rejected');
  assert.equal(rejected.reason.code,'already_consumed');
  assert.equal(rejected.reason.grantId,'fixture-grant');
});

test('a same-turn storage guard stops on local writes, other connections and the next token clock tick',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'grant-check-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'fixture.sqlite');
  const key=Buffer.alloc(32,43);
  const Adapter=openOidcStore(path,key);
  const Other=openOidcStore(path,key);
  const local=new Adapter('Grant'),remote=new Other('Grant');
  await local.upsert('g',{scope:'app_data'},60);
  const now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const before=Adapter.unchangedThisSecond();
  assert.equal(before(),true);
  await remote.destroy('g');
  assert.equal(before(),false);
  const deleted=Adapter.unchangedThisSecond();
  assert.equal(deleted(),true);
  await local.upsert('g',{scope:'app_data'},60);
  assert.equal(deleted(),false);
  const active=Adapter.unchangedThisSecond();
  assert.equal(active(),true);
  Date.now.mock.mockImplementation(()=>now+1000);
  assert.equal(active(),false);
});
