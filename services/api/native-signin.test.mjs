import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from './fixtures/database.mjs';
import { test } from 'node:test';
import {accountMetadata} from './account-metadata.mjs';
import { createAccounts } from './accounts.mjs';
import { openNativeSession } from './native-session.mjs';
import { openEmailSignIn } from './email-signin.mjs';

const key=()=>randomBytes(32).toString('base64url');
const challenge=(value)=>createHash('sha256').update(value).digest('base64url');
function database(){
  const db=new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts VALUES ('account'); CREATE TABLE account_sessions(hash TEXT PRIMARY KEY); INSERT INTO account_sessions VALUES ('browser');");
  return db;
}

test('app handoff requires the exact verifier and state, and can only be redeemed once',()=>{
  const db=database();
  const sessions=openNativeSession(db);
  const verifier=key(), state=key();
  const redirect=new URL(sessions.issue('browser',challenge(verifier),state));
  const code=redirect.searchParams.get('code');
  assert.equal(redirect.protocol,'authnjs-dashboard:');
  assert.equal(sessions.exchange({code,verifier:key(),state}),null);
  assert.equal(sessions.exchange({code,verifier,state:key()}),null);
  assert.equal(sessions.exchange({code,verifier,state}),'browser');
  assert.equal(sessions.exchange({code,verifier,state}),null);
  assert.equal(sessions.accepts('browser'),false);
  sessions.bind('browser');
  assert.equal(sessions.accepts('browser'),true);
  db.close();
});

test('email sign-in is delivery-dependent, rate-limited, channel-bound and single-use',async()=>{
  const db=database();
  const sent=[];
  const email=openEmailSignIn(db,{send:async item=>sent.push(item),secret:randomBytes(32)});
  const {ticket}=await email.start('account','qa@example.test','native');
  assert.equal((await email.start('account','qa@example.test','native')).status,429);
  const {code}=sent[0];
  assert.match(code,/^\d{6}$/);
  assert.equal(email.finish(ticket,code,'web').status,401);
  assert.equal(email.finish(ticket,code,'native').owner,'account');
  assert.equal(email.finish(ticket,code,'native').status,401);
  assert.equal((await openEmailSignIn(db,{secret:randomBytes(32)}).start('account','qa@example.test','web')).status,503);
  db.close();
});

test('native device browser handoff is single use, expires and depends on the upstream session',async()=>{
  const {openNativeDeviceHandoff}=await import('./native-device.mjs');
  const db=database();
  let time=1000;
  const flow=openNativeDeviceHandoff(db,accountMetadata(randomBytes(32)),()=>time);
  try{
    assert.equal(flow.issue('browser','INVALID'),null);
    const revoked=flow.issue('browser','ABCD23');
    assert.equal(flow.exchange(revoked,()=>false),null);
    assert.equal(flow.exchange(revoked,()=>true),null);
    const proof=flow.issue('browser','ABCD23');
    assert.equal(flow.exchange('invalid',()=>true),null);
    const session=flow.exchange(proof,hash=>hash==='browser');
    assert.equal(session.code,'ABCD23');
    assert.equal(flow.browserSession(session.key),'browser');
    assert.equal(flow.exchange(proof,()=>true),null);
    time+=61_000;
    assert.equal(flow.browserSession(session.key),'browser');
    const next=flow.issue('browser','ABCD23');
    time+=61_000;
    assert.equal(flow.exchange(next,()=>true),null);
    db.prepare('DELETE FROM account_sessions WHERE hash=?').run('browser');
    assert.equal(flow.browserSession(session.key),null);
  }finally{db.close();}
});

test('native app approvals retain the signed-in account only for the exact review URL',async()=>{
  const {openNativeDeviceHandoff}=await import('./native-device.mjs');
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("PRAGMA foreign_keys=ON; CREATE TABLE account_sessions(hash TEXT PRIMARY KEY); INSERT INTO account_sessions VALUES ('signed-in')");
    const store=openNativeDeviceHandoff(db,accountMetadata(randomBytes(32)));
    const target='/app-approval/'+'a'.repeat(43);
    const ticket=store.issue('signed-in',target);
    const exchanged=store.exchange(ticket,()=>true);
    assert.equal(exchanged.code,target);
    assert.equal(store.browserSession(exchanged.key,target),'signed-in');
    assert.equal(store.browserSession(exchanged.key,'/app-approval/'+'b'.repeat(43)),null);
    assert.equal(store.browserSession(exchanged.key),null);
    assert.equal(store.exchange(ticket,()=>true),null);
  }finally{db.close();}
});


test('email challenges expire after three incorrect codes or five minutes and enforce the persistent daily and lifetime limits',async()=>{
  const db=database();
  const sent=[];
  let now=10*86400_000;
  const locked=[];
  const secret=randomBytes(32);
  const open=()=>openEmailSignIn(db,{send:async item=>sent.push(item),incoming:true,secret,now:()=>now,onLock:owner=>locked.push(owner)});
  let service=open();
  const first=await service.start('account','qa@example.test','web');
  const wrong=sent[0].code==='000000'?'111111':'000000';
  for(let n=0;n<3;n++)assert.equal(service.finish(first.ticket,wrong,'web').status,401);
  assert.equal(service.finish(first.ticket,sent[0].code,'web').status,401);
  assert.deepEqual(locked,[]);
  now+=60_001;
  service=open(); // A new server instance cannot reset the failed-attempt counter.
  const second=await service.start('account','qa@example.test','web');
  const miss=sent[1].code==='000000'?'111111':'000000';
  assert.equal(service.finish(second.ticket,miss,'web').status,401);
  assert.equal(service.finish(second.ticket,miss,'web').status,423);
  assert.deepEqual(locked,['account']);
  assert.equal(service.isLocked('account'),true);
  assert.equal(service.finish(second.ticket,sent[1].code,'web').status,401);
  now+=60_001;assert.equal((await service.start('account','qa@example.test','web','incoming')).status,423);
  service.resetFailures('account');
  assert.equal(service.isLocked('account'),false);
  const third=await service.start('account','qa@example.test','web');
  now+=5*60_000;
  assert.equal(service.finish(third.ticket,sent[2].code,'web').status,401);
  assert.equal((await service.start('account','qa@example.test','web','incoming')).status,429);
  now=11*86400_000;
  const next=await service.start('account','qa@example.test','web','incoming');
  assert.equal(next.method,'incoming');
  const draft=new URL(next.mailto);
  assert.equal(draft.pathname,'verify@mail.xcenter.it');
  assert.match(draft.searchParams.get('subject'),/^X-Center ID email sign-in [A-Za-z0-9_-]{43}$/);
  assert.deepEqual(service.finishIncoming(next.ticket,'web'),{pending:true});
  assert.equal(service.finishIncoming(next.ticket,'native').status,401);
  db.close();
});

test('native exchange grants an independent 30-day session that extends on active use',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-native-ttl-'));
  const dbPath=join(dir,'accounts.sqlite');
  const origin='https://id.example.test';
  const accounts=createAccounts({database:dbPath,origin,profileKey:randomBytes(32)});
  const db=new DatabaseSync(dbPath);
  const call=async(pathname,{method='GET',headers={},body}={})=>{
    const responseHeaders={};
    let payload=Buffer.alloc(0);
    const res={
      statusCode:200,
      setHeader(name,value){responseHeaders[name.toLowerCase()]=value;},
      getHeader(name){return responseHeaders[name.toLowerCase()];},
      writeHead(code,extra={}){this.statusCode=code;for(const [k,v] of Object.entries(extra))this.setHeader(k,v);},
      end(chunk){if(chunk)payload=Buffer.concat([payload,Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)]);},
    };
    const req={
      method,
      url:pathname,
      headers,
      async *iterator(){if(body!==undefined)yield Buffer.from(JSON.stringify(body));},
      resume(){},
    };
    await accounts.handle(req,res,pathname);
    return JSON.parse(payload.toString('utf8'));
  };
  try{
    const now=Date.now();
    const browserToken='b'.repeat(43);
    const browserHash=createHash('sha256').update(browserToken).digest('hex');
    db.prepare('INSERT INTO accounts VALUES(?,?,?)').run('alice','Alice',now);
    db.prepare('INSERT INTO identity_profiles VALUES(?,?,?,?,?)').run('alice','alice','Alice','Example','adult');
    db.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(browserHash,'alice',now-11*3600_000,now+600_000);
    const verifier=key(), state=key();
    const start=await call('/account/native/authorize',{
      method:'POST',
      headers:{origin,cookie:'__Host-authnjs='+browserToken,'content-type':'application/json'},
      body:{challenge:challenge(verifier),state},
    });
    const code=new URL(start.location).searchParams.get('code');
    const exchanged=await call('/account/native/exchange',{
      method:'POST',
      headers:{'x-authnjs-native':'account-manager','content-type':'application/json'},
      body:{code,verifier,state},
    });
    const nativeHash=createHash('sha256').update(exchanged.token).digest('hex');
    const row=db.prepare('SELECT created,expires FROM account_sessions WHERE hash=?').get(nativeHash);
    assert.ok(row.expires-row.created>=29*86400_000,'native session must last ~30 days even when browser session has 10m left');
    // Force remaining window to 5 days and verify /account/me slides expiry back to ~30 days.
    db.prepare('UPDATE account_sessions SET expires=? WHERE hash=?').run(Date.now()+5*86400_000,nativeHash);
    const me=await call('/account/me',{
      headers:{'x-authnjs-native':'account-manager',authorization:'Bearer '+exchanged.token},
    });
    assert.equal(me.account.profile.username,'alice');
    const extended=db.prepare('SELECT expires FROM account_sessions WHERE hash=?').get(nativeHash);
    assert.ok(extended.expires-Date.now()>=29*86400_000,'native session must renew when below 15-day remaining window');
    await call('/account/logout',{
      method:'POST',
      headers:{'x-authnjs-native':'account-manager',authorization:'Bearer '+exchanged.token,'content-type':'application/json'},
      body:{},
    });
    const afterLogout=await call('/account/me',{
      headers:{'x-authnjs-native':'account-manager',authorization:'Bearer '+exchanged.token},
    });
    assert.equal(afterLogout.account,null);
  }finally{
    db.close();
    rmSync(dir,{recursive:true,force:true});
  }
});

test('device review codes and approval paths are sealed, bound to the exact handoff and dual-readable',async t=>{
  const {openNativeDeviceHandoff}=await import('./native-device.mjs');
  const db=database();
  t.after(()=>db.close());
  const metadata=accountMetadata(randomBytes(32));
  const open=()=>openNativeDeviceHandoff(db,metadata);
  const target='/account-approval/'+'p'.repeat(43);
  const digest=value=>createHash('sha256').update(value).digest('hex');
  const proof=open().issue('browser',target,'xcenter-id');
  const ticket=db.prepare('SELECT code FROM native_device_handoffs WHERE hash=?').get(digest(proof)).code;
  assert.ok(!ticket.includes(target));
  const {key}=open().exchange(proof,()=>true);
  const record=db.prepare('SELECT target FROM native_device_browsers WHERE hash=?').get(digest(key)).target;
  assert.ok(!record.includes(target));
  assert.deepEqual(open().browserContext(key,target),{session:'browser',callbackScheme:'xcenter-id'});
  const other=open().issue('browser','ABC123');
  assert.ok(!db.prepare('SELECT code FROM native_device_handoffs').get().code.includes('ABC123'));
  db.prepare('UPDATE native_device_handoffs SET code=? WHERE hash=?').run(ticket,digest(other));
  assert.equal(open().exchange(other,()=>true),null);
  const otherKey=open().exchange(open().issue('browser','ABC123'),()=>true).key;
  db.prepare('UPDATE native_device_browsers SET target=? WHERE hash=?').run(record,digest(otherKey));
  assert.equal(open().browserContext(otherKey,target),null);
  const legacy=randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO native_device_handoffs VALUES(?,?,?,?)').run(digest(legacy),'browser','ABC123',Date.now()+60000);
  assert.equal(open().exchange(legacy,()=>true).code,'ABC123');
  db.prepare('UPDATE native_device_browsers SET target=? WHERE hash=?').run(target,digest(key));
  assert.equal(open().browserSession(key,target),'browser');
  assert.equal(open().browserSession(key),null);
});
