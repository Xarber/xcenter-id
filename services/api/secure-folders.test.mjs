// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,scryptSync,createHmac} from 'node:crypto';
import {DatabaseSync} from './fixtures/database.mjs';
import {openSecureFolders} from './secure-folders.mjs';
import {CredentialWorkBusy,deriveCredential} from './internet-credential-work.mjs';

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const owner='synthetic';
  const session={owner,hash:'synthetic-session'};
  const key=randomBytes(32);
  const folder=randomUUID();
  const pin='619207';
  let time=1000000,active=session,waiting=false,busy=false,allowed=true;
  const jobs=[];
  db.exec('CREATE TABLE user_folders(id TEXT PRIMARY KEY) STRICT');
  db.prepare('INSERT INTO user_folders VALUES(?)').run(folder);
  const service=openSecureFolders({db,key,origin:'https://fixture.invalid',accounts:{current:()=>active},now:()=>time,
    async deriveCredentialWork(...args){
      if(busy)throw new CredentialWorkBusy();
      if(waiting)await new Promise(resolve=>jobs.push(resolve));
      return deriveCredential(...args);
    }});
  // Start with the verifier format persisted by the previous synchronous release.
  const salt=randomBytes(16).toString('hex');
  const peppered=createHmac('sha256',key).update(JSON.stringify(['secure-folder-pin',owner,pin])).digest('hex');
  service.insert(owner,{id:folder,method:'pin',salt,verifier:scryptSync(peppered,salt,32)});
  const req={headers:{cookie:'fixture=1'}};
  const action=(operation,input={})=>service.handle(req,session,operation,{folder,...input},()=>[folder],()=>allowed);
  return {pin,db,folder,action,
    unlock:(value=pin)=>action('unlock',{pin:value}),
    wait:()=>{waiting=true;},
    busy:()=>{busy=true;},
    resume:()=>{waiting=false;for(const done of jobs.splice(0))done();},
    signOut:()=>{active=null;},
    revoke:()=>{allowed=false;},
    locked:()=>service.access(req,session,[folder],{disclose:true})?.status===423,
    record:()=>service.lock(owner,folder),
    advance:ms=>{time+=ms;}};
}

test('parallel attempts read the committed cooldown and keep the original five-attempt limit',async t=>{
  const f=fixture(t);
  f.wait();
  const pending=Array.from({length:8},()=>f.unlock('000000').then(()=>200,error=>error.status));
  assert.equal(f.db.isTransaction,false);
  f.resume();
  assert.deepEqual((await Promise.all(pending)).sort(),[403,403,403,403,403,429,429,429]);
  assert.equal(f.locked(),true);
  assert.equal(f.record().cooldown,1300000);
  await assert.rejects(f.unlock(),{status:429});
  f.advance(300001);
  assert.deepEqual(await f.unlock(),{ok:true});
  assert.equal(f.record().cooldown,0);
  assert.equal(f.locked(),false);
});

test('a late successful PIN never reopens a departed, reset, revoked or replaced lock',async t=>{
  const f=fixture(t);
  for(const [operation,payload] of [['leave',{from:f.folder}],['reset',{}],['lock',{}]]){
    f.wait();
    const pending=f.unlock();
    assert.equal(f.db.isTransaction,false);
    await f.action(operation,payload);
    f.resume();
    await assert.rejects(pending,{status:409});
    assert.equal(f.locked(),true);
  }
  f.wait();
  const pending=f.unlock();
  f.db.exec("UPDATE secure_folders SET salt='changed'");
  f.resume();
  await assert.rejects(pending,{status:409});
  assert.equal(f.locked(),true);
  assert.equal(f.record().failures,0);
  f.wait();
  const approval=f.unlock();
  f.revoke();
  f.resume();
  await assert.rejects(approval,{status:409});
  assert.equal(f.record().failures,0);
  assert.equal(f.locked(),true);
});

test('sign-out or locking during derivation cancels access without changing the verifier',async t=>{
  const f=fixture(t);
  await f.unlock();
  const salt=f.record().salt;
  f.wait();
  const update=f.action('pin',{pin:'301279'});
  await f.action('lock');
  f.resume();
  await assert.rejects(update,{status:423});
  assert.equal(f.record().salt,salt);
  f.wait();
  const pending=f.unlock();
  f.signOut();
  f.resume();
  await assert.rejects(pending,{status:409});
  assert.equal(f.locked(),true);
});

test('revoking configuration while the worker is pending preserves the previous PIN',async t=>{
  const f=fixture(t);
  await f.unlock();
  const before=f.record();
  f.wait();
  const result=f.action('configure',{method:'pin',pin:'309015'});
  f.revoke();
  f.resume();
  await assert.rejects(result,{status:403});
  assert.deepEqual(f.record(),before);
  assert.equal(f.db.isTransaction,false);
});

test('a full credential pool leaves no grant, failure or verifier change',async t=>{
  const f=fixture(t);
  const before=f.record();
  f.busy();
  await assert.rejects(f.unlock(),{status:503});
  assert.deepEqual(f.record(),before);
  assert.equal(f.locked(),true);
  assert.equal(f.db.isTransaction,false);
});
