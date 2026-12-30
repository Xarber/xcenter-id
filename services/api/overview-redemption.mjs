// SPDX-License-Identifier: AGPL-3.0-only
// This endpoint only resumes unchanged links. It wraps an ordinary, one-use
// authorization code. The provider handles PKCE, client authentication, ID
// tokens, revocation and per-app subject identifiers at its normal token route.
import {readJson} from './request-json.mjs';
import {signInGroup} from './shared-sign-in.mjs';

const validProof=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(value);
const directPrefix='overview.v1.';
export function createOverviewRedemption({issuer,accounts,registry,provider,validSource,canResume,selections,hash,secret,temporary,baseHeaders}){
  const transactions=temporary(45_000);
  async function current(value,scope){
    const {owner,client,session,id,version,sequence,linked,referenceDigest}=value;
    if(!linked||value.until<=Date.now()||!accounts.sessionActive(owner,session)||!accounts.available(owner))return false;
    const group=signInGroup(registry,accounts,client,owner);
    if(!group?.enabled||group.id!==id||group.version!==version)return false;
    const choice=accounts.signInGroups.choice({owner,hash:session},group);
    if(!choice||choice.sequence!==sequence||!group.apps.some(app=>app.client===choice.client)||!await validSource(owner,choice))return false;
    if(referenceDigest){
      const row=accounts.signInGroups.preview(referenceDigest,Date.now());
      if(!row||row.hash!==session||row.id!==id||row.version!==version||
        !group.apps.some(app=>app.client===row.client)||!await validSource(owner,row))return false;
    }
    return canResume(owner,client,linked,scope);
  }

  async function applyAccount(req,res){
    // No ambient login cookie is required or accepted as authority. A web
    // receipt can only be obtained inside an issuer frame at a registered site.
    const origin=req.headers.origin;
    const headers={...baseHeaders,'Content-Type':'application/json','Vary':'Origin'};
    const reply=(status,data)=>res.writeHead(status,headers).end(JSON.stringify(data));
    const deny=()=>reply(409,{error:'interaction_required'});
    if(req.method==='OPTIONS'&&origin?.startsWith('https://')){
      return res.writeHead(204,{...headers,'Access-Control-Allow-Origin':origin,
        'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}).end();
    }
    if(req.method!=='POST')return deny();
    const input=await readJson(req,4096).catch(()=>null);
    if(!validProof(input?.choice)||!validProof(input.receipt))return deny();
    const value=selections.peek(input.choice);
    if(!value?.linked||value.uid||value.receipt!==hash(input.receipt)||input.client_id!==value.client||
        origin&&value.parent!==origin)return deny();
    if(origin)headers['Access-Control-Allow-Origin']=origin;
    selections.take(input.choice);
    const client=await provider.Client.find(value.client);
    if(!client||!client.redirectUris.includes(input.redirect_uri)||!input.redirect_uri.startsWith('https://')||
        value.parent&&value.parent!==new URL(input.redirect_uri).origin)return deny();
    // Public native client IDs can be copied. Require separate proof that this
    // installation previously completed *its own* registered callback. A
    // confidential backend instead proves identity at the token endpoint.
    if(!value.parent&&client.clientAuthMethod!=='client_secret_basic'&&(
      typeof input.binding!=='string'||!/^[a-f0-9]{64}$/.test(input.binding)||
      !accounts.signInGroups.deviceBound(value,hash(input.binding))))return deny();
    if(input.response_type!=='code'||input.code_challenge_method!=='S256'||!validProof(input.code_challenge)||
        typeof input.nonce!=='string'||!/^[a-zA-Z0-9_-]{22,256}$/.test(input.nonce)||
        typeof input.state!=='string'||!/^[a-zA-Z0-9._~-]{16,256}$/.test(input.state)||
        typeof input.scope!=='string'||input.scope.length>1024||!await current(value,input.scope))return deny();

    const uid=directPrefix+secret();
    const grant=new provider.AuthorizationCode({
      client,accountId:value.owner,grantId:value.linked,authTime:Math.floor(value.created/1000),
      redirectUri:input.redirect_uri,scope:input.scope,nonce:input.nonce,expiresIn:45,
      codeChallenge:input.code_challenge,codeChallengeMethod:'S256',sessionUid:uid,
    });
    const code=await grant.save();
    transactions.add(uid,{value,code:hash(code)});
    return reply(200,{code,state:input.state,iss:issuer});
  }

  async function validRedemption(code){
    if(!code?.sessionUid?.startsWith(directPrefix))return true;
    const row=transactions.take(code.sessionUid);
    return !!row&&row.code===hash(code.jti)&&code.clientId===row.value.client&&code.accountId===row.value.owner&&
      code.grantId===row.value.linked&&await current(row.value,code.scope);
  }
  return {applyAccount,validRedemption};
}
