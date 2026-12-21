// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {openProtectedVault} from './protected-vault.mjs';
import {protectedVaultRoute} from './protected-vault-route.mjs';
import {protectedTransport} from '../../packages/protected-storage/transport.mjs';
import {beginEnrollment,openManager,pairDevice,requestBrowserRead} from '../../packages/protected-storage/manager.mjs';
import {recoverWriter} from '../../packages/protected-storage/client.mjs';

const issuer='https://identity.example.test';
const value=new TextEncoder().encode('never serialize this sample');
function store(){
  const data=new Map();
  return {
    async enroll(account,local){
      assert.equal(local.signing.privateKey.extractable,false);
      assert.equal(local.storage.extractable,false);
      const key=[local.issuer,account,local.id].join('/');
      assert.equal(data.has(key),false);
      data.set(key,structuredClone(local));
      return structuredClone(local);
    },
    async load(issuer,account,id){return structuredClone(data.get([issuer,account,id].join('/'))??null);}
  };
}
async function fixture(t){
  const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:(_,app)=>app==='app'});
  const route=protectedVaultRoute({vault,accounts:{
    current:req=>({owner:req.headers.owner,hash:req.headers.session}),
    allowsMutation:req=>req.headers.origin===issuer,recentlyConfirmed:req=>req.headers.confirmed==='true'
  }});
  const server=createServer((req,res)=>void route(req,res,new URL(req.url,issuer))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));vault.close();});
  const state={owner:'fixture-account',confirmed:true,drop:null,traffic:[]};
  const client=session=>protectedTransport(issuer,async(url,options)=>{
    const {origin,pathname}=new URL(url);
    assert.equal(origin,issuer);
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    state.traffic.push(url+' '+JSON.stringify(options));
    const result=await fetch('http://127.0.0.1:'+server.address().port+pathname,{
      ...options,headers:{...options.headers,origin:issuer,session,owner:state.owner,confirmed:String(state.confirmed)}});
    if(result.ok&&state.drop&&pathname.endsWith('/'+state.drop)){
      state.drop=null;
      await result.arrayBuffer();
      throw Error('Disconnected after commit');
    }
    return result;
  });
  return {state,client};
}

test('storage and user confirmation precede enrollment, lost receipts can be reconciled, account changes stop every operation',async t=>{
  const {client,state}=await fixture(t);
  const api=client('manager'),keys=store();
  await assert.rejects(beginEnrollment(api,keys,x=>x),/Bind/);
  const remote=await api.bind();
  await assert.rejects(beginEnrollment(remote,keys,()=>'')); // no confirmation
  await assert.rejects(beginEnrollment(remote,{...keys,enroll:async()=>{}},x=>x),/reopened/);
  assert.equal(await remote.info(),null);
  let secret;
  const setup=await beginEnrollment(remote,keys,x=>secret=x);
  assert.equal(await remote.info(),null);
  state.owner='second';
  await assert.rejects(setup.finish(),{status:409});
  assert.equal(await (await api.bind()).info(),null);
  state.owner='fixture-account';
  state.confirmed=false;
  await assert.rejects(setup.finish(),{status:403});
  state.confirmed=true;
  state.drop='initialize';
  const manager=await setup.finish();
  assert.equal(manager.id,setup.id);
  assert.equal((await remote.devices()).length,1);
  await assert.rejects(beginEnrollment(remote,keys,x=>x),/already/);
  const app=manager.collection('app');
  assert.equal(await app.read('id'),null);
  await app.write('id',1,value);
  assert.deepEqual(await app.read('id'),value);
  await assert.rejects(app.read('id',2));
  await assert.rejects(manager.collection('unlinked').write('id',1,value),{status:409});
  const wire=state.traffic.join('\n');
  assert.ok(!wire.includes(secret));
  assert.doesNotMatch(wire,/never serialize this sample|privateKey|deviceEnvelope|recoveryKey/);
  state.owner='second';
  await assert.rejects(app.read('id'),{status:409});
  state.owner='fixture-account';
  manager.close();
  await assert.rejects(app.read('id'),/trusted/);
  const reopened=await openManager(remote,keys);
  assert.deepEqual(await reopened.collection('app').read('id'),value);
});

test('enrollment pairing reopens the key before activation, confirms fingerprints and denies revoked readers',async t=>{
  const {client,state}=await fixture(t);
  const first=await client('first').bind(),second=await client('second').bind(),browser=await client('browser').bind();
  const keys=store(),other=store();
  const admin=await (await beginEnrollment(first,keys,x=>x)).finish();
  const incoming=await pairDevice(second,other,admin.device);
  await assert.rejects(incoming.finish(),{status:404});
  const [pending]=await admin.requests();
  assert.equal(pending.fingerprint,incoming.fingerprint);
  await assert.rejects(admin.approve(incoming.id,'wrong'),/Compare/);
  await admin.approve(incoming.id,incoming.fingerprint);
  const original=other.enroll;
  other.enroll=async()=>{throw Error('Storage unavailable');};
  await assert.rejects(incoming.finish(),/Storage unavailable/);
  assert.equal((await second.devices()).length,1);
  other.enroll=original;
  state.drop='claim';
  const paired=await incoming.finish();
  assert.equal((await second.devices()).length,2);
  assert.equal(state.drop,null);
  await paired.collection('private').write('file',1,value);
  assert.deepEqual(await admin.collection('private').read('file'),value);
  const read=await requestBrowserRead(browser,'private',paired.device);
  await assert.rejects(read.read('file'));
  assert.equal(read.write,undefined);
  assert.equal(read.collection,undefined);
  const [web]=await paired.requests();
  assert.equal(web.mode,'web');
  assert.equal(web.fingerprint,read.fingerprint);
  await paired.approve(read.id,read.fingerprint);
  await assert.rejects(second.claim({id:read.id}),{status:404});
  await assert.rejects(browser.receiveDevice({id:read.id}),{status:404});
  await read.finish();
  assert.deepEqual(await read.read('file'),value);
  await assert.rejects(read.finish());
  await assert.rejects(admin.revoke(paired.device,()=>false),/canceled/);
  await admin.revoke(paired.device,()=>true);
  assert.equal((await first.devices()).length,1);
  await assert.rejects(read.read('file'),/revoked/);
  await assert.rejects(paired.collection('private').write('file',2,value),/trusted/);
  await assert.rejects(openManager(second,other),/trusted/);
});

test('a confirmed recovery changes the writer and preserves the ciphertext without reusing the original device',async t=>{
  const {client}=await fixture(t);
  const api=await client('original').bind(),restored=await client('fresh').bind();
  let code;
  const current=await (await beginEnrollment(api,store(),x=>code=x)).finish();
  await current.collection('private').write('entry',1,value);
  const keys=store();
  const request={issuer,account:restored.account,info:await restored.info(),code,store:keys,send:restored.recovery};
  await assert.rejects(recoverWriter({...request,confirmReplacement:()=>false}),/canceled/);
  const local=await recoverWriter({...request,confirmReplacement:()=>true});
  const manager=await openManager(restored,keys,local.signing.publicKey);
  assert.deepEqual(await manager.collection('private').read('entry'),value);
  await assert.rejects(current.collection('private').read('entry'),/trusted/);
});
