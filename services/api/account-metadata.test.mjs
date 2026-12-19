import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

test('account metadata keeps old labels readable and binds ciphertext to each record',()=>{
  const m=accountMetadata(randomBytes(32));
  const args=['passkey','alice','id','My device'];
  const sealed=m.label(...args);
  assert.ok(!sealed.includes('My device'));
  assert.notEqual(sealed,m.label(...args));
  assert.equal(m.readLabel(...args),'My device');
  assert.equal(m.readLabel('passkey','alice','id',sealed),'My device');
  for(const binding of [['passkey','bob','id'],['device','alice','id'],['passkey','alice','other']]){
    assert.throws(()=>m.readLabel(...binding,sealed));
  }
  assert.throws(()=>accountMetadata(null).readLabel('passkey','alice','id',sealed));
  const [subject,detail]=m.activity('alice','login',10,'My phone',{app:'Example'});
  assert.equal(subject,null);
  assert.ok(!detail.includes('My phone')&&!detail.includes('Example'));
  const row={subject,detail,kind:'login',created:10};
  assert.deepEqual(m.readActivity('alice',row),{...row,subject:'My phone',detail:{app:'Example'}});
  assert.throws(()=>m.readActivity('alice',{...row,created:11}));
  assert.throws(()=>m.readActivity('alice',{...row,kind:'other'}));
  assert.throws(()=>m.readActivity('bob',row));
  assert.equal(m.readActivity('alice',{...row,detail:'{"legacy":true}'}).detail.legacy,true);
});

test('offline metadata staging requires a proven key, preserves input and skips migrated entries',async t=>{
  const {createAccounts}=await import('./accounts.mjs');
  const {DatabaseSync}=await import('node:sqlite');
  const {createCipheriv}=await import('node:crypto');
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {stageMetadata}=await import('./stage-account-metadata.mjs');
  const dir=mkdtempSync(join(tmpdir(),'xid-migration-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const database=join(dir,'fixture.sqlite');
  const key=randomBytes(32),nonce=randomBytes(12);
  createAccounts({database,origin:'https://example.test',profileKey:key});
  const db=new DatabaseSync(database);
  t.after(()=>db.close());
  const c=createCipheriv('aes-256-gcm',key,nonce);
  c.setAAD(Buffer.from(JSON.stringify(['authnjs.profile.v1','a','alice'])));
  const data=Buffer.concat([c.update('{}'),c.final()]);
  db.exec(`INSERT INTO accounts VALUES('a','fixture',0);
    INSERT INTO account_sessions VALUES('session','a',0,1);
    INSERT INTO account_devices VALUES('one','session','Phone');
    INSERT INTO passkeys VALUES('p','a','Backup',x'00',0,'[]',0);
    INSERT INTO account_activity VALUES(1,'a','permissions','An app','{"detail":2}',1);`);
  db.prepare("INSERT INTO identity_profiles VALUES('a','alice',?,'','')").run('profile-v1:'+Buffer.concat([nonce,c.getAuthTag(),data]).toString('base64url'));
  const directory=join(dir,'new');
  await assert.rejects(stageMetadata(database,directory,randomBytes(32)));
  assert.deepEqual(await stageMetadata(database,directory,key),{passkeys:1,devices:1,events:1});
  await assert.rejects(stageMetadata(database,directory,key));
  assert.equal(db.prepare('SELECT label FROM passkeys').get().label,'Backup');
  const result=join(directory,'accounts.sqlite');
  assert.deepEqual(await stageMetadata(result,join(dir,'again'),key),{passkeys:0,devices:0,events:0});
  const migrated=new DatabaseSync(result,{readOnly:true});
  const m=accountMetadata(key);
  assert.equal(m.readLabel('device','a','session',migrated.prepare('SELECT label FROM account_devices').get().label),'Phone');
  assert.equal(m.readActivity('a',migrated.prepare('SELECT * FROM account_activity').get()).subject,'An app');
  migrated.close();
});
