// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from './fixtures/database.mjs';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAccounts} from './accounts.mjs';
import {profileEnvelope} from './account-metadata.mjs';
import {emailDirectory,emailDirectoryKey,stageEmailDirectory} from './email-directory.mjs';
import {openEmailVerification} from './email-verification.mjs';
import {openInboundVerification} from './inbound-verification.mjs';
import {openEmailSignIn} from './email-signin.mjs';
import {stageMetadata} from './stage-account-metadata.mjs';

const origin='https://id.example.test';
const address='chosen@example.net';
const tables=['verified_emails','email_verifications','account_email_addresses','inbound_verifications',
  'inbound_verification_results','email_signin_preferences','email_signins'];

function setup(t,legacy=false){
  const root=mkdtempSync(join(tmpdir(),'xid-email-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const database=join(root,'accounts.sqlite');
  const profileKey=randomBytes(32);
  const key=emailDirectoryKey({storageKey:randomBytes(32).toString('hex')});
  const directoryKey=legacy?undefined:key;
  const accounts=createAccounts({profileKey,directoryKey,database,origin});
  const db=new DatabaseSync(database);
  t.after(()=>db.close());
  const directory=emailDirectory(db,directoryKey);
  const inbox=openInboundVerification(database,{enabled:true,directoryKey});
  t.after(()=>inbox.close());
  db.exec("INSERT INTO accounts VALUES('one','Member',0),('two','Other',0)");
  db.prepare("INSERT INTO identity_profiles VALUES ('one','fixture',?,'','')").run(profileEnvelope(profileKey,'one','fixture',{givenName:'Example',surname:'User',ageRange:'adult'}));
  const mail=[];
  const send=async message=>mail.push(message);
  const verification=openEmailVerification(db,{origin,send,directory});
  let now=Date.now();
  const login=openEmailSignIn(db,{directory,send,secret:profileKey,incoming:true,eligible:(owner,addr)=>owner==='one'&&addr===address,now:()=>now});
  return {root,database,profileKey,key,directory,accounts,db,inbox,mail,verification,login,advance:()=>{now+=61_000;}};
}

test('encrypted email records preserve approval, both sign-in methods, verified choices and the display value',async t=>{
  const {database,directory,accounts,db,inbox,mail,verification,login,advance}=setup(t);
  assert.equal(directory.sealed,true);
  assert.equal((await verification.start('one',address.toUpperCase())).ok,true);
  assert.equal(mail[0].address,address);
  assert.equal(verification.pending('one').address,address);
  assert.equal((await verification.start('two',address)).status,429);
  const token=mail[0].link.split('=')[1];
  assert.equal(verification.confirm('two',token),false);
  assert.equal(verification.confirm('one',token),true);
  assert.equal(verification.confirm('one',token),false);
  assert.equal(accounts.identity('one').emails[0].address,address);
  assert.equal(inbox.start('one',address).status,409);
  assert.equal(inbox.start('two',address).ok,true);
  assert.equal(inbox.pending('two').address,address);
  assert.equal(inbox.addresses('two')[0].address,address);
  assert.equal(inbox.add('one',address).ok,true);
  assert.deepEqual(inbox.addresses('one'),[]);
  login.configure('one',address);
  login.configure('one',undefined,'incoming',true);
  assert.equal(login.selected('one'),address);
  const code=await login.start('one',address,'web');
  assert.equal(mail[1].address,address);
  assert.deepEqual(login.finish(code.ticket,mail[1].code,'web'),{owner:'one'});
  advance();
  const proof=await login.start('one',address,'web','incoming');
  const request=new URL(proof.mailto).searchParams;
  const parts=[request.get('subject'),request.get('body')];
  assert.equal(inbox.receiveAuthenticatedSignIn('other@example.net',...parts),false);
  assert.equal(inbox.receiveAuthenticatedSignIn(address,...parts),true);
  assert.deepEqual(login.finishIncoming(proof.ticket,'web'),{owner:'one'});
  const mappings=db.prepare("SELECT owner,token,sealed FROM account_email_directory WHERE owner<>''").all();
  assert.equal(mappings.length,2);
  assert.equal(mappings[0].token,mappings[1].token);
  assert.notEqual(mappings[0].sealed,mappings[1].sealed);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  assert.equal(readFileSync(database).includes(address),false);
  for(const name of tables)db.exec("DELETE FROM "+name+" WHERE owner='one'");
  assert.equal(db.prepare("SELECT count(*) n FROM account_email_directory WHERE owner='one'").get().n,0);
  assert.equal(inbox.addresses('two')[0].address,address);
});

test('wrong keys, unmapped writes, missing recipient labels and cross-account label copies fail closed',async t=>{
  const {database,profileKey,key,directory,db,inbox,login,verification}=setup(t);
  assert.throws(()=>emailDirectoryKey({storageKey:'bad'}));
  assert.equal(emailDirectoryKey({submission:{}}),undefined);
  assert.throws(()=>emailDirectoryKey({inboundVerification:true}));
  assert.throws(()=>emailDirectoryKey({inboundDomains:['example.test']}));
  assert.throws(()=>createAccounts({database,profileKey,origin}));
  assert.throws(()=>createAccounts({database,profileKey,directoryKey:randomBytes(32),origin}));
  assert.throws(()=>emailDirectory(db));
  assert.throws(()=>stageEmailDirectory(db,key));
  assert.throws(()=>db.prepare('INSERT INTO verified_emails VALUES(?,?,1)').run('one',address));
  assert.throws(()=>login.configure('one',address));
  assert.throws(()=>directory.write('one',address,()=>{throw Error('interrupted');}));
  assert.equal(db.prepare('SELECT count(*) n FROM account_email_directory').get().n,1);
  assert.equal(inbox.add('one',address).ok,true);
  assert.throws(()=>db.prepare("UPDATE account_email_addresses SET owner='two'").run());
  assert.equal(inbox.add('two',address).ok,true);
  assert.equal((await verification.start('one',address)).ok,true);
  db.exec("UPDATE account_email_directory SET sealed=(SELECT sealed FROM account_email_directory WHERE owner='two') WHERE owner='one'");
  assert.throws(()=>verification.pending('one'));
  assert.throws(()=>inbox.addresses('one'));
  assert.throws(()=>inbox.add('one',address));
  assert.equal(inbox.addresses('two')[0].address,address);
  db.exec("DELETE FROM account_email_directory WHERE owner='one'");
  assert.throws(()=>verification.pending('one'));
});

test('outgoing delivery failure purges the unreferenced label and leaves unrelated choices intact',async t=>{
  const {db,directory,inbox}=setup(t);
  const service=openEmailVerification(db,{origin,directory,send:async()=>{throw Error('offline');}});
  assert.equal(inbox.add('one','other@example.net').ok,true);
  assert.equal((await service.start('one',address)).status,503);
  assert.equal(db.prepare("SELECT count(*) n FROM account_email_directory WHERE owner='one'").get().n,1);
  assert.equal(inbox.addresses('one')[0].address,'other@example.net');
});

test('all seven legacy reference tables stage together, the source stays unchanged, and repeat conversion is idempotent',async t=>{
  const {root,db,database,key,profileKey,login,verification,inbox}=setup(t,true);
  assert.equal(inbox.start('one',address).ok,true);
  assert.equal((await verification.start('one',address)).ok,true);
  db.prepare("INSERT INTO inbound_verification_results VALUES('one',?,'verified',1)").run(address);
  db.prepare("INSERT INTO verified_emails VALUES('one',?,1)").run(address);
  login.configure('one',address);
  await login.start('one',address,'web');
  const settings={directoryKey:key};
  const source=createAccounts({database,profileKey,directoryKey:key,origin});
  assert.equal(source.identity('one').emails[0].address,address);
  assert.equal(emailDirectory(db,key).sealed,false);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const original=readFileSync(database);
  assert.equal(original.includes(address),false);
  assert.equal(db.prepare('SELECT address FROM verified_emails WHERE owner=?').get('one').address,address);
  const first=(await stageMetadata(database,join(root,'one'),profileKey,settings));
  assert.equal(first.emailAddresses,tables.length);
  assert.deepEqual(original,readFileSync(database));
  const stage=join(root,'one','accounts.sqlite');
  assert.equal(readFileSync(stage).includes(address),false);
  const second=await stageMetadata(stage,join(root,'two'),profileKey,settings);
  assert.equal(second.emailAddresses,0);
  await assert.rejects(stageMetadata(stage,join(root,'bad'),profileKey,{directoryKey:randomBytes(32)}));
  assert.equal(existsSync(join(root,'bad','accounts.sqlite')),false);
  const cold=new DatabaseSync(join(root,'two','accounts.sqlite'));
  try{
    const directory=emailDirectory(cold,key);
    assert.equal(directory.sealed,true);
    for(const table of tables){
      const token=cold.prepare('SELECT address FROM '+table).get().address;
      assert.equal(token,directory.lookup(address));
      assert.equal(directory.read('one',token),address);
      assert.throws(()=>cold.prepare('UPDATE '+table+' SET address=?').run(address));
    }
  }finally{cold.close();}
  const restarted=createAccounts({database:stage,profileKey,directoryKey:key,origin});
  assert.equal(restarted.identity('one').emails[0].address,address);
});
