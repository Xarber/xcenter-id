// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from './fixtures/database.mjs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync} from 'node:fs';
import {accountMetadata} from './account-metadata.mjs';
import {boundedCredentialWork,credentialProofs,CredentialWorkBusy} from './internet-credential-work.mjs';
import {openMailCredentials} from './mail-credentials.mjs';

test('native verification bounds work, rejects overload temporarily and frees slots after errors',async()=>{
  const ready=Promise.withResolvers(),order=[];
  let peak=0,current=0;
  const verify=boundedCredentialWork(async n=>{
    order.push(n);
    peak=Math.max(peak,++current);
    await ready.promise;
    current--;
    if(n===0)throw Error('test failure');
    return n;
  },{parallel:2,backlog:2});
  const requests=[0,1,2,3].map(verify);
  assert.deepEqual(order,[0,1]);
  await assert.rejects(verify(4),CredentialWorkBusy);
  ready.resolve();
  const result=await Promise.allSettled(requests);
  assert.deepEqual(order,[0,1,2,3]);
  assert.equal(peak,2);
  assert.equal(result[0].reason.message,'test failure');
  assert.deepEqual(result.slice(1).map(r=>r.value),[1,2,3]);
  assert.equal(await verify(5),5);
});

test('only identical successful proofs coalesce and expire without a sliding extension',async()=>{
  let count=0,time=1;
  const hash=randomBytes(32);
  const proof=credentialProofs({maxProofs:2,now:()=>time,derive:async password=>{
    count++;
    return password==='correct'?Buffer.from(hash):Buffer.alloc(32);
  }});
  const credential={id:'a',salt:randomBytes(16),hash};
  const match=(password='correct',item=credential,owner='alice')=>proof.match({owner,name:'example',credentials:[item]},password);
  const result=await Promise.all(Array.from({length:8},()=>match()));
  assert.ok(result.every(c=>c===credential));
  assert.equal(count,1);
  time+=59000;
  assert.equal(await match(),credential);
  assert.equal(count,1);
  time+=1001;
  assert.equal(await match(),credential);
  assert.equal(count,2);
  assert.equal(await match('wrong'),null);
  assert.equal(await match('wrong'),null);
  assert.equal(count,4);
  assert.equal(await match('correct',{...credential,hash:randomBytes(32)}),null);
  assert.equal(await match('correct',{...credential,salt:randomBytes(16)})!==null,true);
  await match('correct',credential,'bob');
  assert.equal(count,7);
  await match();
  assert.equal(count,8);
  proof.revoke(credential.id);await match();
  assert.equal(count,9);
  proof.close();
  assert.equal(await match(),null);
});

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'xid-internet-')),file=join(dir,'a.db');
  const db=new DatabaseSync(file);
  db.exec("CREATE TABLE identity_profiles(username TEXT UNIQUE NOT NULL, owner TEXT PRIMARY KEY);"+
    "CREATE TABLE accounts(id TEXT PRIMARY KEY); CREATE TABLE account_restrictions(owner TEXT PRIMARY KEY);"+
    "INSERT INTO accounts VALUES('a'); INSERT INTO identity_profiles VALUES('alice','a');");
  const clients=openMailCredentials(file,accountMetadata(randomBytes(32)));
  const other=openMailCredentials(file);
  t.after(()=>{other.close();clients.close();db.close();rmSync(dir,{recursive:true,force:true});});
  return {db,clients,other};
}

test('repeated DAV requests reduce writes but recheck account and verifier after every await',async t=>{
  const {db,clients,other}=fixture(t);
  const client=clients.create('a','Phone');
  const signIn=()=>other.authenticateAsync('alice',client.password,'local');
  db.exec('CREATE TABLE touches(id TEXT); CREATE TRIGGER record_touch AFTER UPDATE OF last_used ON mail_credentials BEGIN INSERT INTO touches VALUES(NEW.id); END;');
  const signed=await Promise.all(Array.from({length:10},signIn));
  assert.ok(signed.every(c=>c.owner==='a'&&c.id===client.id));
  assert.equal(db.prepare('SELECT count(*) n FROM touches').get().n,1);
  db.exec('UPDATE mail_credentials SET last_used=1');
  assert.ok(await signIn());
  assert.equal(db.prepare('SELECT count(*) n FROM touches').get().n,3);
  const locked=signIn();
  db.exec("INSERT INTO account_restrictions VALUES('a')");
  assert.equal(await locked,null);
  assert.equal(other.valid('a',client.id),false);
  db.exec("DELETE FROM account_restrictions");
  const renamed=signIn();
  db.exec("UPDATE identity_profiles SET username='bob'");
  assert.equal(await renamed,null);
  db.exec("UPDATE identity_profiles SET username='alice'");
  const deleted=signIn();
  db.exec('DELETE FROM accounts');
  assert.equal(await deleted,null);
  db.exec("INSERT INTO accounts VALUES('a')");
  const rotated=signIn();
  db.exec("UPDATE mail_credentials SET hash=randomblob(32)");
  assert.equal(await rotated,null);
  assert.equal(await signIn(),null);
  const replacement=clients.create('a','Tablet');
  const cold=other.authenticateAsync('alice',replacement.password,'local');
  clients.revoke('a',replacement.id);
  assert.equal(await cold,null);
  assert.equal(await other.authenticateAsync('alice',replacement.password,'local'),null);
});

test('accepted proofs cannot erase earlier failures or bypass the attempt budget',async t=>{
  const {clients}=fixture(t);
  const {password}=clients.create('a','Desktop');
  for(let i=0;i<14;i++){
    assert.equal(await clients.authenticateAsync('alice','bad','client'),null);
    assert.ok(await clients.authenticateAsync('alice',password,'client'));
  }
  assert.equal(await clients.authenticateAsync('alice','bad','client'),null);
  assert.equal(await clients.authenticateAsync('alice',password,'client'),null);
  assert.ok(await clients.authenticateAsync('alice',password,'other-client'));
});

test('parallel Internet Account enrollment rechecks authorization and the credential cap',async t=>{
  const {clients}=fixture(t);
  let live=true;
  const stale=clients.createForSession('a','Phone',()=>live);
  live=false;
  await assert.rejects(stale,/Confirm your identity/);
  assert.equal(clients.list('a').length,0);
  const issued=await Promise.allSettled(Array.from({length:12},(_,i)=>clients.createForSession('a','Phone '+i,()=>true)));
  assert.equal(issued.filter(v=>v.status==='fulfilled').length,10);
  assert.ok(issued.filter(v=>v.status==='rejected').every(v=>v.reason.message.includes('Revoke')));
  assert.equal(clients.list('a').length,10);
});
