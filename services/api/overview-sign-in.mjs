// SPDX-License-Identifier: AGPL-3.0-only
// A handle suggests an account only. The issuer binds each short-lived
// selection to its original browser session, group revision and receiving app.
import {createHash,randomBytes} from 'node:crypto';
import {readJson} from './request-json.mjs';
import {signInGroup,rememberedAccount} from './shared-sign-in.mjs';
import {overviewFrame} from './overview-frame.mjs';
import {createOverviewRedemption} from './overview-redemption.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
const baseHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const matching=(a,b)=>a?.id===b.id&&a.version===b.version;
const allowedClient=value=>typeof value==='string'&&/^[a-zA-Z0-9._-]{1,160}$/.test(value);
function httpsOrigin(value){
  try{const url=new URL(value);return url.protocol==='https:'&&url.origin===value?value:null;}
  catch{return null;}
}

// Pending codes and taps are short-lived optimizations. Process restart,
// pressure or expiry falls back to the ordinary issuer interaction.
function temporary(lifetime){
  const entries=new Map();
  return {
    add(key,record){
      const now=Date.now();
      for(const [old,item] of entries){
        if(entries.size<4096&&item.until>now)break;
        entries.delete(old);
      }
      entries.set(key,{...record,until:now+lifetime});
    },
    peek(key){
      const value=entries.get(key);
      if(value?.until>Date.now())return value;
      entries.delete(key);
    },
    take(key){const record=this.peek(key);entries.delete(key);return record;},
  };
}

export function overviewSignIn({issuer,accounts,registry,provider,validSource,canResume}){
  const issued=temporary(90_000), selections=temporary(120_000);
  function issuedCode(code,active,client,group,grantId){
    issued.add(hash(code),{client,hash:active.hash,id:group.id,version:group.version,grantId});
  }
  function exchanged(ctx){
    const {params,client,entities}=ctx.oidc;
    if(params.grant_type!=='authorization_code'||!params.code||!params.code_verifier)return;
    const pending=issued.take(hash(params.code));
    if(!pending||pending.client!==client.clientId||entities.AuthorizationCode?.grantId!==pending.grantId)return;
    // Derived only after successful PKCE redemption. Apps that handle the
    // exchange on their server can return this field in a secure pickup.
    const reference=hash(['xcenter-id-overview-v1',issuer,params.code,params.code_verifier].join('\n'));
    const privateBinding=hash(['xcenter-id-installation-v1',issuer,params.code,params.code_verifier].join('\n'));
    if(accounts.signInGroups.savePreview(hash(reference),hash(privateBinding),pending,Date.now())){
      ctx.body.xcenter_device_binding=privateBinding;
      ctx.body.xcenter_account_hint=reference;
    }
  }
  async function source(client,row){
    if(!row||!accounts.sessionActive(row.owner,row.hash)||!accounts.available(row.owner))return null;
    const group=signInGroup(registry,accounts,client,row.owner);
    if(!group?.enabled||!matching(group,row)||!group.apps.some(a=>a.client===row.client)||
        !await validSource(row.owner,row))return null;
    const choice=accounts.signInGroups.choice(row,group);
    if(!choice||!group.apps.some(a=>a.client===choice.client)||!await validSource(row.owner,choice))return null;
    return {slot:row,group,choice};
  }
  async function present(client,hint,parent,referenceDigest){
    if(!hint)return;
    const {slot,group,choice}=hint;
    const identity=accounts.identity(slot.owner);
    if(!identity||!accounts.available(slot.owner)||!accounts.sessionActive(slot.owner,slot.hash))return;
    const current=signInGroup(registry,accounts,client,slot.owner);
    if(!current?.enabled||!matching(current,group)||accounts.signInGroups.choice(slot,group)?.sequence!==choice.sequence)return;
    const registration=await provider.Client.find(client);
    if(!registration||parent&&!registration.redirectUris.some(url=>new URL(url).origin===parent))return;
    if(!accounts.sessionActive(slot.owner,slot.hash)||!accounts.available(slot.owner)||
        !accounts.signInGroups.enabled(slot.owner,group.id))return;
    const ticket=secret();
    const linked=accounts.linkedGrant(slot.owner,client);
    const receipt=linked?secret():undefined;
    selections.add(ticket,{client,parent,session:slot.hash,owner:slot.owner,created:slot.created,id:group.id,version:group.version,
      receipt:receipt&&hash(receipt),
      sequence:choice.sequence,linked,referenceDigest});
    return {username:identity.username,group:group.name,choice:ticket,linked:!!linked,receipt};
  }
  async function handle(req,res,url){
    const json=data=>res.writeHead(200,{...baseHeaders,'Content-Type':'application/json',
      'Cross-Origin-Resource-Policy':'same-origin',"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}).end(JSON.stringify(data??{}));
    if(req.method==='POST'){
      // Web applications can only embed the protected card. No CORS or
      // cookie-based identity lookup, even for an allowed parent origin.
      if(req.headers.origin||req.headers.cookie||req.headers['sec-fetch-site'])return json();
      const input=await readJson(req,1024).catch(()=>null);
      if(!allowedClient(input?.client_id)||typeof input.reference!=='string'||!/^[a-f0-9]{64}$/.test(input.reference))return json();
      const digest=hash(input.reference);
      const row=accounts.signInGroups.preview(digest,Date.now());
      const hint=await source(input.client_id,row);
      return json(await present(input.client_id,hint,null,digest));
    }
    const parent=httpsOrigin(url.searchParams.get('origin'));
    const client=url.searchParams.get('client_id');
    if(req.method==='GET'&&parent&&parent!==issuer&&allowedClient(client)&&
        req.headers['sec-fetch-dest']==='iframe'&&req.headers['sec-fetch-site']==='same-site'){
      const hint=await rememberedAccount({accounts,registry,req,client,validSource});
      const result=await present(client,hint,parent);
      if(result){
        const nonce=secret();
        const csp="default-src 'none'; frame-ancestors "+parent+"; base-uri 'none'; form-action 'none'; "+
          "style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'";
        return res.writeHead(200,{...baseHeaders,'Content-Type':'text/html; charset=utf-8',
          'Content-Security-Policy':csp,'Cross-Origin-Resource-Policy':'same-site'}).end(overviewFrame(result,parent,nonce));
      }
    }
    res.writeHead(204,{...baseHeaders,'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}).end();
  }
  async function selection({req,params,uid,origin,client}){
    const ticket=params.xid_choice;
    if(!origin||typeof ticket!=='string'||!/^[\w-]{43}$/.test(ticket))return null;
    const value=selections.peek(ticket);
    if(!value||value.client!==client||(value.parent&&value.parent!==origin)||value.uid&&value.uid!==uid)return null;
    // Claim once. A later login → consent step of the same transaction may
    // revalidate it. A different transaction or missing cookie never may.
    value.uid=uid;
    const slot=accounts.signedInSlots(req).find(item=>item.hash===value.session);
    if(!slot)return null;
    const check=value.referenceDigest?
      await source(client,accounts.signInGroups.preview(value.referenceDigest,Date.now())):
      await rememberedAccount({accounts,registry,req,client,validSource});
    if(!check||check.slot.hash!==slot.hash||!matching(check.group,value)||
        check.choice.sequence!==value.sequence||!accounts.sessionActive(slot.owner,slot.hash))return null;
    return {slot,linked:value.linked};
  }
  const redemption=createOverviewRedemption({issuer,accounts,registry,provider,validSource,canResume,selections,hash,secret,temporary,baseHeaders});
  return {issuedCode,exchanged,handle,selection,...redemption};
}
