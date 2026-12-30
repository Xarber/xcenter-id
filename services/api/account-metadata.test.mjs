import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {accountMetadata,configuredProfileKey,readProfileEnvelope} from './account-metadata.mjs';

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
  const {DatabaseSync}=await import('./fixtures/database.mjs');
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
    INSERT INTO accounts VALUES('b','fixture',0);
    INSERT INTO identity_profiles VALUES('b','bob','Legacy','Last','adult');
    INSERT INTO mail_credentials VALUES('first','a','Office',x'00',x'00',0,NULL);
    INSERT INTO connected_apps VALUES('a','common','One',1),('b','common','Two',1);
    INSERT INTO account_sessions VALUES('session','a',0,1);
    INSERT INTO account_devices VALUES('one','session','Phone');
    INSERT INTO passkeys VALUES('p','a','Backup',x'00',0,'[]',0);
    INSERT INTO account_activity VALUES(1,'a','permissions','An app','{"detail":2}',1);`);
  db.prepare("INSERT INTO identity_profiles VALUES('a','alice',?,'','')").run('profile-v1:'+Buffer.concat([nonce,c.getAuthTag(),data]).toString('base64url'));
  const {davResources,hostedDavKey}=await import('./dav-resources.mjs');
  db.exec('CREATE TABLE hosted_dav_objects(owner TEXT,kind TEXT,name TEXT,encrypted BLOB,tag TEXT,size INTEGER,modified INTEGER,PRIMARY KEY(owner,kind,name)) STRICT');
  const dav=davResources(db,hostedDavKey(key));
  const parts=['a','contacts','Private-Name.vcf'];
  const tag='"'+createHash('sha256').update('card').digest('hex')+'"';
  dav.put.run(...parts,dav.encrypt(...parts,'card'),tag,4,1);
  const directory=join(dir,'new');
  await assert.rejects(stageMetadata(database,directory,randomBytes(32)));
  assert.deepEqual(await stageMetadata(database,directory,key),{profiles:1,passkeys:1,devices:1,clients:1,apps:2,events:1});
  await assert.rejects(stageMetadata(database,directory,key));
  assert.equal(db.prepare('SELECT label FROM passkeys').get().label,'Backup');
  const staged=join(dir,'sealed');
  const sealedResult=await stageMetadata(database,staged,key,{sealDavNames:true});
  assert.equal(sealedResult.davNames,1);
  const sealedFile=join(staged,'accounts.sqlite');
  assert.equal((await stageMetadata(sealedFile,join(dir,'repeat'),key,{sealDavNames:true})).davNames,0);
  assert.equal(db.prepare('SELECT name FROM hosted_dav_objects').get().name,parts[2]);
  const {readFileSync}=await import('node:fs');
  assert.equal(readFileSync(sealedFile).includes(parts[2]),false);
  const copyDb=new DatabaseSync(sealedFile);
  const copy=davResources(copyDb,hostedDavKey(key));
  assert.equal(copy.decrypt(copy.item.get(...parts)),'card');
  assert.equal(copyDb.prepare('SELECT tag FROM hosted_dav_objects').get().tag,tag);
  copyDb.close();
  for(const [name,source,names] of [['tags',database,1],['already-sealed',sealedFile,0]]){
    const output=join(dir,name);
    const upgraded=await stageMetadata(source,output,key,{sealDavTags:true});
    assert.equal(upgraded.davTags,1);
    assert.equal(upgraded.davNames,names);
    const path=join(output,'accounts.sqlite');
    assert.equal(readFileSync(path).includes(tag.slice(1,-1)),false);
    const reader=new DatabaseSync(path,{readOnly:true});
    try{
      const next=davResources(reader,hostedDavKey(key));
      const visible=next.item.get(...parts);
      assert.equal(visible.tag,tag);
      assert.equal(next.decrypt(visible),'card');
      assert.equal(visible.modified,1);
    }finally{reader.close();}
    assert.equal((await stageMetadata(path,join(dir,name+'-repeat'),key,{sealDavTags:true})).davTags,0);
    assert.equal(db.prepare('SELECT tag FROM hosted_dav_objects').get().tag,tag);
  }
  const result=join(directory,'accounts.sqlite');
  assert.deepEqual(await stageMetadata(result,join(dir,'again'),key),{profiles:0,passkeys:0,devices:0,clients:0,apps:0,events:0});
  const migrated=new DatabaseSync(result,{readOnly:true});
  const m=accountMetadata(key);
  assert.equal(m.readLabel('device','a','session',migrated.prepare('SELECT label FROM account_devices').get().label),'Phone');
  assert.equal(m.readActivity('a',migrated.prepare('SELECT * FROM account_activity').get()).subject,'An app');
  assert.equal(m.readLabel('internet-account','a','first',migrated.prepare('SELECT label FROM mail_credentials').get().label),'Office');
  for(const [owner,title] of [['a','One'],['b','Two']]){
    const {label}=migrated.prepare('SELECT label FROM connected_apps WHERE owner=?').get(owner);
    assert.notEqual(label,title);
    assert.equal(m.readLabel('connected-app',owner,'common',label),title);
  }
  const profile=migrated.prepare("SELECT * FROM identity_profiles WHERE owner='b'").get();
  assert.equal(profile.surname+profile.age_range,'');
  assert.deepEqual(readProfileEnvelope(key,'b','bob',profile.given_name),{givenName:'Legacy',surname:'Last',ageRange:'adult'});
  assert.throws(()=>readProfileEnvelope(key,'a','bob',profile.given_name));
  assert.equal(db.prepare("SELECT given_name FROM identity_profiles WHERE owner='b'").get().given_name,'Legacy');
  migrated.close();
  db.exec("UPDATE identity_profiles SET given_name='profile-v1:invalid' WHERE owner='b'");
  const bad=join(dir,'incomplete');
  await assert.rejects(stageMetadata(database,bad,key));
  const {existsSync}=await import('node:fs');
  assert.equal(existsSync(join(bad,'accounts.sqlite')),false);
});

test('account service refuses missing keys and stores app and Internet Account names only in sealed form',async t=>{
  const {mkdtempSync,rmSync,existsSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {DatabaseSync}=await import('./fixtures/database.mjs');
  const {createAccounts}=await import('./accounts.mjs');
  const {openMailCredentials}=await import('./mail-credentials.mjs');
  const dir=mkdtempSync(join(tmpdir(),'xid-label-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const database=join(dir,'testing.sqlite'),origin='https://fixture.test';
  for(const profileKey of [null,randomBytes(31),'a'.repeat(32)]){
    assert.throws(()=>createAccounts({database,origin,profileKey}),/encryption key/);
    assert.equal(existsSync(database),false);
  }
  const key=randomBytes(32);
  const service=createAccounts({database,origin,profileKey:key});
  const db=new DatabaseSync(database);
  t.after(()=>db.close());
  db.exec("INSERT INTO accounts VALUES('a','test',1)");
  service.rememberApp('a','example','Demo app','grant');
  assert.equal(service.linkedAppLabel('a','example'),'Demo app');
  assert.equal(service.accountApps('a')[0].label,'Demo app');
  assert.doesNotMatch(db.prepare('SELECT label FROM connected_apps').get().label,/Demo app/);
  const clients=openMailCredentials(database,accountMetadata(key));
  t.after(()=>clients.close());
  const client=clients.create('a','Home tablet');
  assert.doesNotMatch(db.prepare('SELECT label FROM mail_credentials').get().label,/Home tablet/);
  assert.equal(clients.list('a')[0].label,'Home tablet');
  const authOnly=openMailCredentials(database);
  t.after(()=>authOnly.close());
  assert.throws(()=>authOnly.create('a','Other device'),/encrypted storage/);
  assert.equal(clients.revoke('a',client.id),true);
});

test('private configuration rejects a truncated or partially decoded profile key',()=>{
  const profileKey=randomBytes(32).toString('hex');
  for(const key of [null,undefined,'',profileKey.slice(2),profileKey+'zz',profileKey+'aa',Buffer.alloc(32)])
    assert.throws(()=>configuredProfileKey({profileKey:key}),/private identity configuration/);
  assert.equal(configuredProfileKey({profileKey}).toString('hex'),profileKey);
});
