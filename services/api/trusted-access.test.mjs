// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {trustedAccess} from './trusted-access.mjs';
import {openProtectedVault} from './protected-vault.mjs';
import {prepareVault} from '../../packages/protected-storage/client.mjs';

const random=()=>randomBytes(32).toString('base64url');
const sha=value=>createHash('sha256').update(value).digest('base64url');
const issuer='https://account.example.invalid';
const account=owner=>sha(JSON.stringify(['vault-account-v1',owner]));
async function fixture(t){
  let time=Date.now();
  const native=random(),owner=random(),hash=random(),vault=openProtectedVault({database:':memory:',issuer});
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
