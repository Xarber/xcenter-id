// SPDX-License-Identifier: AGPL-3.0-only
// Only a public challenge passes through the dashboard. The independent
// native UI redeems it over TLS on the origin compiled into the binary.
import {createHash,randomBytes} from 'node:crypto';
import {minuteBudget} from './request-budget.mjs';
import {readJson} from './request-json.mjs';
import {protectedVaultRoute} from './protected-vault-route.mjs';

const actions=new Set(['review-state','initialize','request-device','receive-device','claim',
  'approve','decline','prepare-revoke','revoke-device','prepare-recovery','recover-device',
  'read-object','object','list-documents','remove-document','close']);
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(value)&&
  Buffer.from(value,'base64url').toString('base64url')===value;
const digest=value=>createHash('sha256').update(Buffer.from(value,'base64url')).digest('base64url');
const fresh=()=>randomBytes(32).toString('base64url');
const prefix='/account/protected-vault/';
const reply=(res,status,value)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}).end(JSON.stringify(value));

export function trustedAccess({accounts,vault,enrollment,sourceAddress,now=Date.now}){
  const offers=new Map(),sessions=new Map();
  const handshakes=minuteBudget({perSource:30,total:2400,now});
  const opens=minuteBudget({perSource:8,total:1800,now});
  const withinBudget=minuteBudget({perSource:900,total:36_000,now});
  function prune(table){
    for(const [id,value] of table){
      if(value.expires>now())break;
      table.delete(id);
    }
  }
  function allowed(owner){
    return !!vault&&(enrollment||!!vault.info(owner));
  }
  function current(req){
    const value=req.headers.authorization;
    if(!value?.startsWith('Bearer ')||!key(value.slice(7)))return null;
    const hash=digest(value.slice(7)),grant=sessions.get(hash);
    if(!grant)return null;
    if(grant.expires<=now()||!accounts.protectedSession(grant.owner,grant.original)||!allowed(grant.owner)){
      sessions.delete(hash);return null;
    }
    return {owner:grant.owner,hash};
  }
  const route=vault&&protectedVaultRoute({vault,trusted:true,accounts:{
    current,username:accounts.username,allowsMutation:req=>!!current(req),recentlyConfirmed:req=>!!current(req)
  }});
  return async function handle(req,res,url){
    const deny=(status=403)=>reply(res,status,{error:'Open protected storage from your signed-in device.'});
    const action=url.pathname.slice(prefix.length);
    if(!url.pathname.startsWith(prefix)||url.search||req.headers.cookie!==undefined||req.headers.origin!==undefined||
      req.headers['x-authnjs-native']!=='account-manager')return deny(404);
    if(action==='availability'&&req.method==='GET'){
      const active=accounts.nativeCurrent(req);
      if(!active)return deny(401);
      return reply(res,200,{available:allowed(active.owner),enrolled:!!vault?.info(active.owner)});
    }
    if(!route||req.method!=='POST'||req.headers['x-authnjs-request']!=='account-consent')return deny(404);
    if(action==='bind'||action==='redeem'){
      if(!handshakes(sourceAddress(req)))return deny(429);
      let body;
      try{body=await readJson(req,256);}catch{return deny(400);}
      if(!body||Object.keys(body).length!==1)return deny(400);
      prune(offers);prune(sessions);
      if(action==='bind'){
        const active=accounts.nativeCurrent(req);
        if(!active||!accounts.recentlyConfirmed(req)||!allowed(active.owner))return deny();
        if(!key(body.challenge)||offers.has(body.challenge))return deny(400);
        if(offers.size>=4096||!opens(active.hash))return deny(429);
        offers.set(body.challenge,{owner:active.owner,original:active.hash,expires:now()+45_000});
        return reply(res,200,{ok:true});
      }
      if(req.headers.authorization!==undefined||!key(body.verifier))return deny();
      const challenge=digest(body.verifier),offer=offers.get(challenge);
      if(!offer)return deny();
      offers.delete(challenge);
      if(!accounts.protectedSession(offer.owner,offer.original)||!allowed(offer.owner))return deny();
      if(sessions.size>=4096)return deny(429);
      const token=fresh();
      sessions.set(digest(token),{...offer,expires:now()+240_000});
      return reply(res,200,{owner:offer.owner,token});
    }
    if(!actions.has(action))return deny(404);
    const session=current(req);
    if(!session)return deny(401);
    if(action==='close'){
      vault.clearDocuments(session.owner,session.hash);
      sessions.delete(session.hash);
      return reply(res,200,{ok:true});
    }
    if(!withinBudget(session.hash))return deny(429);
    if(!key(req.headers['x-xid-vault-account'])||(!enrollment&&action==='initialize'))return deny();
    return route(req,res,url);
  };
}
