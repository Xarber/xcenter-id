// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {trustedAccess} from './trusted-access.mjs';
import {openProtectedVault} from './protected-vault.mjs';
import {prepareVault,protectedCollection} from '../../packages/protected-storage/client.mjs';

const random=()=>randomBytes(32).toString('base64url');
const sha=value=>createHash('sha256').update(value).digest('base64url');
const issuer='https://account.example.invalid';
const account=owner=>sha(JSON.stringify(['vault-account-v1',owner]));
async function fixture(t,capacity=32*1024*1024){
  let time=Date.now();
  const native=random(),owner=random(),hash=random(),vault=openProtectedVault({database:':memory:',issuer,now:()=>time,remaining:owner=>capacity-vault.usage(owner)});
  const auth={live:true,fresh:true};
  const valid=(id,session)=>id===owner&&session===hash&&auth.live&&auth.fresh;
  const options={vault,sourceAddress:()=>owner,now:()=>time,accounts:{
    nativeCurrent:req=>auth.live&&req.headers.authorization==='Bearer '+native?{owner,hash}:null,
    protectedSession:valid,recentlyConfirmed:()=>auth.fresh,username:user=>user===owner?'demo':null
  }};
  let route=trustedAccess(options);
  const server=createServer((req,res)=>void route(req,res,new URL(req.url,issuer))
    .catch(()=>res.writeHead(500).end()));
  t.after(()=>{server.closeAllConnections();server.close();vault.close();});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  async function send(action,token=native,body,extra={},status=200){
    const headers={'Content-Type':'application/json','X-AuthNJS-Native':'account-manager','X-AuthNJS-Request':'account-consent',
      ...(token?{Authorization:'Bearer '+token}:{}),...extra};
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/account/protected-vault/'+action,{
      method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined
    });
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.equal(res.status,status,action);
    return res.json();
  }
  async function offer(){
    const verifier=random();
    const bound=await send('bind',native,{challenge:sha(Buffer.from(verifier,'base64url'))});
    assert.deepEqual(bound,{ok:true});
    return verifier;
  }
  return {send,native,owner,offer,vault,auth,advance:ms=>time+=ms,
    gate(enrollment,attached=true){route=trustedAccess({...options,enrollment,vault:attached?vault:null});}};
}

test('trusted screens require native confirmation and a single-use native proof, with a tightly scoped, revocable session',async t=>{
  const {send,native,owner,offer,gate,auth,advance}=await fixture(t);
  const header={'X-XID-Vault-Account':account(owner)};
  gate(false,false);
  assert.deepEqual(await send('availability'),{available:false,enrolled:false});
  await send('bind',native,{challenge:random()},{},404);
  gate(false);
  await send('bind',native,{challenge:random()},{},403);
  gate(true);
  await send('availability',native,undefined,{Cookie:'session=example'},404);
  await send('availability',native,undefined,{Origin:issuer},404);
  await send('availability',random(),undefined,{},401);
  auth.fresh=false;
  await send('bind',native,{challenge:random()},{},403);
  auth.fresh=true;
  const old=await offer();
  advance(45001);
  await send('redeem',null,{verifier:old},{},403);
  const verifier=await offer();
  await send('redeem',null,{verifier:random()},{},403);
  await send('redeem',native,{verifier},{},403);
  const {token,owner:actual}=await send('redeem',null,{verifier});
  assert.equal(actual,owner);assert.notEqual(token,native);
  await send('redeem',null,{verifier},{},403);
  await send('review-state',native,{},header,401);
  await send('review-state',token,{},{},403);
  await send('review-state',token,{}, {'X-XID-Vault-Account':account('someone-else')},409);
  const home=await send('review-state',token,{},header);
  assert.equal(home.username,'demo');assert.equal(home.vault,null);
  await send('request-web',token,{},header,404);
  await send('review-state/more',token,{},header,404);
  await send('close',token,{});
  await send('review-state',token,{},header,401);
  const second=await send('redeem',null,{verifier:await offer()});
  advance(240001);
  await send('review-state',second.token,{},header,401);
  const last=await send('redeem',null,{verifier:await offer()});
  auth.live=false;
  await send('review-state',last.token,{},header,401);
  auth.live=true;
  await send('review-state',last.token,{},header,401);
});

test('enrollment policy cannot strand an enrolled vault or allow a stale authorization to bind',async t=>{
  const {send,offer,gate,auth,owner}=await fixture(t);
  gate(true);
  const header={'X-XID-Vault-Account':account(owner)};
  const expired=await offer();
  auth.fresh=false;
  await send('redeem',null,{verifier:expired},{},403);
  auth.fresh=true;
  const {token}=await send('redeem',null,{verifier:await offer()});
  const {registration}=await prepareVault(issuer,async code=>code);
  await send('initialize',token,registration,header,201);
  gate(false);
  assert.deepEqual(await send('availability'),{available:true,enrolled:true});
  const second=await send('redeem',null,{verifier:await offer()});
  assert.equal((await send('review-state',second.token,{},header)).vault.id,registration.id);
  await send('initialize',second.token,registration,header,403);
});

async function documentFixture(t,capacity){
  const f=await fixture(t,capacity);
  const {send,gate,owner,offer,vault}=f;
  gate(true);
  const header={'X-XID-Vault-Account':account(owner)};
  const open=async()=>(await send('redeem',null,{verifier:await offer()})).token;
  const token=await open();
  const {registration,local}=await prepareVault(issuer,async code=>code);
  await send('initialize',token,registration,header,201);
  const collection=await protectedCollection(local,'private');
  async function proof(purpose,...args){
    const data=JSON.stringify(['xcenter-protected-v1','document '+purpose,issuer,registration.id,'private',...args]);
    const signed=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},local.signing.privateKey,Buffer.from(data));
    return {device:registration.device,signature:Buffer.from(signed).toString('base64url')};
  }
  const access=(action,body,status=200,grant=token)=>send(action,grant,body,header,status);
  const write=(id,data)=>collection.write(id,1,Buffer.from(data));
  return {...f,collection,token,open,access,write,proof,usage:()=>vault.usage(owner)};
}
test('only signed, complete documents commit, reopen with the original key, then retire without replay',async t=>{
  const {access,write,proof,collection,vault,owner,usage}=await documentFixture(t);
  const series=randomBytes(16).toString('hex')+'_2';
  const id='doc_'+series,b='blk_'+series+'_',one=Buffer.alloc(96*1024-16,123),two=Buffer.from('last bytes');
  const head=await write(id,'private filename.pdf');
  const first=await write(b+0,one),last=await write(b+1,two);
  const listing=await proof('list','first');
  assert.equal(vault.putObject(owner,head),false);
  await access('object',await write(b+0,'short'),409);
  await access('object',await write(b+2,'outside'),409);
  await access('object',{...first,id:b+1},409);
  await access('object',first);
  await access('object',first,409);
  assert.ok(usage()>=one.length);
  assert.equal(vault.object(owner,'private',first.id),null);
  await access('object',head,409);
  assert.deepEqual(await access('list-documents',listing),{documents:[],more:false});
  await access('object',last);
  await access('object',head);
  const page=await access('list-documents',listing);
  assert.equal(page.documents[0].id,id);
  assert.equal(JSON.stringify(page).includes('filename'),false);
  assert.equal(Buffer.from(await collection.read(id,page.documents[0])).toString(),'private filename.pdf');
  for(const [index,bytes] of [one,two].entries()){
    const item=b+index;
    const record=await access('read-object',{id:item,...await proof('read',item)});
    assert.deepEqual(Buffer.from(await collection.read(item,record)),bytes);
  }
  const confirm={id,...await proof('remove',id,'1',head.envelope.iv,head.envelope.data)};
  await access('remove-document',{id,...listing},409);
  await access('remove-document',confirm);
  assert.equal(usage(),0);
  await access('object',first,409);
  await access('object',head,409);
  await access('remove-document',confirm,409);
});
test('private document staging is isolated by session and canceled by closing the trusted screen',async t=>{
  const {access,write,proof,open,usage}=await documentFixture(t);
  const series=randomBytes(16).toString('hex')+'_1';
  const second=await open(),head=await write('doc_'+series,'filename');
  const chunk=await write('blk_'+series+'_0','data');
  await access('object',chunk);
  await access('object',head,409,second);
  await access('close',{});
  assert.equal(usage(),0);
  await access('object',head,409,second);
  await access('object',chunk,200,second);
  await access('object',head,200,second);
  await access('list-documents',{...await proof('list','first'),after:head.id},409,second);
});
test('encrypted index pagination and strict cursors, including empty documents',async t=>{
  const {access,write,proof}=await documentFixture(t);
  for(let n=0;n<9;n++)await access('object',await write('doc_'+String(n).padStart(32,'0')+'_0','empty'));
  const a=await access('list-documents',await proof('list','first'));
  assert.equal(a.more,true);assert.equal(a.documents.length,8);
  const after=a.documents.at(-1).id;
  const b=await access('list-documents',{after,...await proof('list',after)});
  assert.equal(b.more,false);assert.equal(b.documents.length,1);assert.ok(b.documents[0].id>after);
  await access('list-documents',{after:'*',...await proof('list','*')},409);
});
test('staged encrypted bytes count towards quota and expire without presenting a partial document',async t=>{
  const {access,write,usage,advance,open,proof}=await documentFixture(t,1024);
  const series=randomBytes(16).toString('hex')+'_1';
  await access('object',await write('blk_'+series+'_0','data'));
  assert.ok(usage()>=512);
  const header=await write('doc_'+series,'hidden-index');
  await access('object',header,409);
  assert.deepEqual((await access('list-documents',await proof('list','first'))).documents,[]);
  advance(240_001);
  assert.equal(usage(),0);
  await access('object',header,409,await open());
});
test('private document access never grants a generic storage writer or another signer',async t=>{
  const {access,write,proof,usage}=await documentFixture(t);
  const doc='doc_'+randomBytes(16).toString('hex')+'_0';
  const empty=await write(doc,'only metadata');
  await access('object',await write('other-record','hidden-index'),409);
  await access('object',{...empty,namespace:'demo'},409);
  await access('object',{...empty,revision:2},409);
  await access('object',await write(doc,Buffer.alloc(1009)),409);
  const stranger=await prepareVault(issuer,async code=>code);
  await access('object',{...empty,device:stranger.registration.device},409);
  assert.equal(usage(),0);
  await access('object',empty);
  await access('read-object',{id:doc,...await proof('list',doc)},409);
  await access('list-documents',{...await proof('list','first'),device:stranger.registration.device},409);
});
