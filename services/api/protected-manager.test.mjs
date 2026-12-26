// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {openProtectedVault} from './protected-vault.mjs';
import {protectedVaultRoute} from './protected-vault-route.mjs';
import {protectedTransport} from '../../packages/protected-storage/transport.mjs';
import {beginEnrollment,openManager,pairDevice,recoverManager,requestBrowserRead} from '../../packages/protected-storage/manager.mjs';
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
  const state={owner:'fixture-account',confirmed:true,drop:null,traffic:[],eligible:true,delay:0,token:true};
  const vault=openProtectedVault({database:':memory:',issuer,now:()=>Date.now()+state.delay,
    canProtectAppData:(_,app)=>app==='app'&&state.eligible});
  const authenticateApp=token=>token==='synthetic'&&state.token?{client:'app',owner:'fixture-account',scopes:['app_data']}:null;
  const route=protectedVaultRoute({vault,authenticateApp,accounts:{
    current:req=>({owner:req.headers.owner,hash:req.headers.session}),
    allowsMutation:req=>req.headers.origin===issuer,recentlyConfirmed:req=>req.headers.confirmed==='true'
  }});
  const server=createServer((req,res)=>void route(req,res,new URL(req.url,issuer))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));vault.close();});
  const client=session=>protectedTransport(issuer,async(url,options)=>{
    const {origin,pathname}=new URL(url);
    assert.equal(origin,issuer);
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    state.traffic.push(url+' '+options.body);
    const result=await fetch('http://127.0.0.1:'+server.address().port+pathname,{
      ...options,headers:{...options.headers,origin:issuer,session,owner:state.owner,confirmed:String(state.confirmed)}});
    if(result.ok&&state.drop&&pathname.endsWith('/'+state.drop)){
      state.drop=null;
      await result.arrayBuffer();
      throw Error('Disconnected after commit');
    }
    return result;
  });
  return {state,client,vault};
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
test('broker requires caller, account, app eligibility, collection consent and a live session at every operation',async t=>{
  const {client,state,vault}=await fixture(t);
  const remote=await client('manager').bind();
  let secret;
  const manager=await (await beginEnrollment(remote,store(),x=>secret=x)).finish();
  const options={client:'app',token:'synthetic',mode:'write',collection:'drafts',confirm:({client,collection,mode})=>
    client==='app'&&collection==='drafts'&&mode==='write'};
  await assert.rejects(manager.authorizeApp({...options,client:'private'}));
  await assert.rejects(manager.authorizeApp({...options,client:'unlinked'}),{status:403});
  await assert.rejects(manager.authorizeApp({...options,token:'another'}),{status:403});
  state.confirmed=false;
  await assert.rejects(manager.authorizeApp(options),{status:403});
  state.confirmed=true;
  await assert.rejects(manager.authorizeApp({...options,confirm:()=>false}));
  const writer=await manager.authorizeApp(options);
  assert.deepEqual(Object.keys(writer).sort(),['close','expires','read','write']);
  await writer.write('record',1,value);
  assert.deepEqual(await writer.read('record'),value);
  const readonly=await manager.authorizeApp({...options,mode:'read',confirm:()=>true});
  assert.equal(readonly.write,undefined);
  assert.deepEqual(await readonly.read('record'),value);
  const other=await manager.authorizeApp({...options,collection:'other',confirm:()=>true});
  assert.equal(await other.read('record'),null);
  const packets=action=>state.traffic.filter(s=>s.includes('/broker-'+action+' ')).map(s=>JSON.parse(s.split(' ')[1]));
  const [{nonce,record}]=packets('write');
  const unrelated=packets('read').at(-1).nonce;
  await assert.rejects(remote.broker('read','synthetic',{nonce:unrelated,id:record.id}),{status:403});
  await assert.rejects(remote.broker('write','synthetic',{nonce:packets('read')[1].nonce,record}),{status:403});
  await assert.rejects(remote.broker('grant','synthetic',packets('grant')[0]),{status:403});
  await assert.rejects((await client('other').bind()).broker('check','synthetic',{nonce}),{status:403});
  state.token=false;
  await assert.rejects(writer.read('record'),{status:403});
  state.token=true;
  state.eligible=false;
  await assert.rejects(writer.write('record',2,value),{status:403});
  state.eligible=true;
  await writer.close();
  await assert.rejects(writer.read('record'));
  await assert.rejects(remote.broker('check','synthetic',{nonce}),{status:403});
  state.delay=301000;
  await assert.rejects(readonly.read('record'),{status:403});
  state.delay=0;
  vault.unlink(state.owner,'app');
  assert.equal(vault.object(state.owner,'app',record.id),null);
  await assert.rejects(other.read('record'),{status:403});
  assert.doesNotMatch(state.traffic.join(' '),/drafts|never serialize|privateKey|deviceEnvelope/);
  assert.ok(!state.traffic.join(' ').includes(secret));
});

test('guarded reads discard responses that arrived after account change or loss of trust',async t=>{
  const {client,state}=await fixture(t);
  const remote=await client('main').bind(),keys=store();
  const first=await (await beginEnrollment(remote,keys,x=>x)).finish();
  await first.collection('private').write('a',1,value);
  const delayed={...remote,collection(namespace){
    const api=remote.collection(namespace);
    return {...api,async get(id){const row=await api.get(id);state.owner='other';return row;}};
  }};
  const manager=await openManager(delayed,keys);
  await assert.rejects(manager.collection('private').read('a'),{status:409});
  state.owner='fixture-account';
  const web=await requestBrowserRead(delayed,'private',first.device);
  await first.approve(web.id,web.fingerprint);
  await web.finish();
  await assert.rejects(web.read('a'),{status:409});
});

test('manager verifies backup before checkpointing, reopens after rotation, recovers and aborts unpublished output',async t=>{
  const {client,state}=await fixture(t);
  const remote=await client('manager').bind(),keys=store();
  const namespace='private',id=crypto.randomUUID();
  const source=new Blob([value,new Uint8Array(100000),value]);
  let code;
  const manager=await (await beginEnrollment(remote,keys,x=>code=x)).finish();
  const checkpoints=[];
  const request={namespace,code,sources:[{id,source}],checkpoint:entry=>checkpoints.push(entry)};
  await assert.rejects(manager.migrate({...request,code:'invalid'}));
  assert.deepEqual(checkpoints,[]);
  await manager.migrate(request);
  assert.deepEqual(checkpoints,[{id,size:source.size}]);
  await manager.migrate(request);
  assert.equal(checkpoints.length,2);
  const progress=[];
  const rotated=await manager.rotate({confirmRecovery:x=>code=x,onProgress:(done,total)=>progress.push([done,total])});
  assert.deepEqual(progress,[[3,3]]);
  await assert.rejects(manager.collection(namespace).read('a'),/trusted/);
  await assert.rejects(recoverManager(remote,store(),{code,confirmReplacement:()=>false}),/canceled/);
  const saved=store();
  state.drop='recover-device';
  await assert.rejects(recoverManager(remote,saved,{code,confirmReplacement:()=>true}),/Disconnected/);
  await assert.rejects(recoverManager(remote,saved,{code:'invalid',confirmReplacement:()=>true,resume:true}));
  const fresh=await recoverManager(remote,saved,{code,confirmReplacement:()=>true,resume:true});
  await assert.rejects(rotated.collection(namespace).read('a'),/trusted/);
  let committed=false,aborted=false;
  const chunks=[];
  const destination={write(bytes){chunks.push(Buffer.from(bytes));},commit(){committed=true;},abort(){aborted=true;}};
  await assert.rejects(fresh.restore({id,namespace,destination,maxBytes:source.size-1}));
  assert.ok(aborted&&!committed);
  aborted=false;
  await fresh.restore({id,namespace,destination,maxBytes:source.size});
  assert.ok(!aborted&&committed);
  assert.deepEqual(Buffer.concat(chunks),Buffer.from(await source.arrayBuffer()));
  committed=false;
  await assert.rejects(fresh.restore({id,namespace,maxBytes:source.size,destination:{...destination,write(){fresh.close();}}}));
  assert.ok(aborted&&!committed);
});

test('only a currently confirmed signed decision can dismiss one live request',async t=>{
  const {client,state,vault}=await fixture(t);
  const remote=await client('first').bind(),other=await client('other').bind(),temp=await client('temp').bind();
  const manager=await (await beginEnrollment(remote,store(),s=>s)).finish();
  const pairing=await pairDevice(other,store(),manager.device);
  const reader=await requestBrowserRead(temp,'private',manager.device);
  const bad={id:reader.id,device:manager.device,signature:'invalid'};
  await assert.rejects(remote.decline(bad),{status:409});
  assert.equal(vault.decline('another',bad),false);
  state.confirmed=false;
  await assert.rejects(manager.decline(reader.id),{status:403});
  state.confirmed=true;
  assert.equal((await manager.requests()).length,2);
  await manager.decline(pairing.id);
  await assert.rejects(manager.decline(pairing.id));
  await assert.rejects(manager.approve(pairing.id,pairing.fingerprint));
  assert.deepEqual((await manager.requests()).map(r=>r.id),[reader.id]);
  await manager.approve(reader.id,reader.fingerprint);
  await assert.rejects(manager.decline(reader.id));
  await reader.finish();
  assert.equal((await remote.devices()).length,1);
  reader.close();pairing.close();manager.close();
});

test('reviewing a request rejects a mismatched account, duplicate, scope, mode or target',async t=>{
  const {client}=await fixture(t);
  const remote=await client('first').bind(),temp=await client('temp').bind(),keys=store();
  const manager=await (await beginEnrollment(remote,keys,s=>s)).finish();
  const reader=await requestBrowserRead(temp,'private',manager.device);
  const [good]=await remote.pending(manager.device);
  const [issuer,id]=good.scope;
  for(const invalid of [
    [good,good],[{...good,scope:[issuer,'another','private']}],[{...good,scope:[issuer,id,'device-root']}],
    [{...good,scope:[issuer,id,'private','extra']}],[{...good,mode:'device'}],[{...good,mode:'invalid'}],
    [{...good,expires:0}],[{...good,target:null}],[{...good,id:99}]
  ]){
    const wrong=await openManager({...remote,pending:async()=>invalid},keys);
    await assert.rejects(wrong.requests(),/Invalid protected request/);
    await assert.rejects(wrong.approve(reader.id,reader.fingerprint));
    await assert.rejects(wrong.decline(reader.id));
    wrong.close();
  }
  await manager.decline(good.id);
  manager.close();reader.close();
});
