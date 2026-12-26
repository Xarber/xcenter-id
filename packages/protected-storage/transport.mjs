// SPDX-License-Identifier: AGPL-3.0-only
// Construct only in an isolated manager. The caller pins the issuer and owns
// the account session. No credentials or local keys are accepted in URLs.
function identifier(value){
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(value))throw Error('Invalid protected object scope.');
  return value;
}
function envelope({version,iv,data}){
  if(version!==1||typeof iv!=='string'||typeof data!=='string')throw Error('Invalid protected envelope.');
  return {version,iv,data};
}
export function protectedTransport(issuer,send=globalThis.fetch.bind(globalThis),account){
  if(typeof issuer!=='string'||new URL(issuer).origin!==issuer||!issuer.startsWith('https://'))
    throw Error('Expected a trusted HTTPS origin.');
  if(account!==undefined&&(typeof account!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(account)))
    throw Error('Invalid protected account.');
  const base=issuer+'/account/protected-vault';
  async function request(path,data,optional=false,appToken){
    const response=await send(base+path,{
      credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json','X-AuthNJS-Request':'account-consent'}:{}),
        ...(account?{'X-XID-Vault-Account':account}:{}),
        ...(appToken?{'X-XID-App-Access':appToken}:{})},
      body:data?JSON.stringify(data):undefined
    });
    const body=await response.json().catch(()=>null);
    if(optional&&response.status===404&&body?.error==='Protected object unavailable.')return null;
    if(!response.ok||!body||typeof body!=='object')throw Object.assign(
      Error('Protected storage request failed.'),{status:response.status});
    return body;
  }
  return Object.freeze({
    issuer,account,
    async bind(){
      const {account:current}=await request('/binding');
      if(!current||account&&account!==current)throw Error('Protected account changed.');
      return protectedTransport(issuer,send,current);
    },
    async info(){return (await request('')).vault;},
    async devices(){return (await request('/devices')).devices;},
    async broker(action,token,body){
      if(!account||!['prepare','grant','check','read','write','close'].includes(action)||
        typeof token!=='string'||!/^[-A-Za-z0-9._~+/=]{1,4096}$/.test(token))
        throw Error('Invalid protected app request.');
      return request('/broker-'+action,body,false,token);
    },
    initialize({id,device,recovery,authority}){
      return request('/initialize',{id,device,recovery:envelope(recovery),
        authority:{signer:authority.signer,wrapped:envelope(authority.wrapped)}});
    },
    requestDevice:({target,device})=>request('/request-device',{target,device}),
    requestWeb:(namespace,target)=>request('/request-web',{namespace:identifier(namespace),target}),
    async pending(device){return (await request('/pending',{device})).requests;},
    decline:({device,id,signature})=>request('/decline',{device,id:identifier(id),signature}),
    approve({device,approval,signature}){
      const {scope,requestId,target,mode,expiry,packet}=approval;
      return request('/approve',{device,signature,approval:{scope,requestId,target,mode,expiry,
        packet:{sender:packet.sender,envelope:envelope(packet.envelope)}}});
    },
    receiveDevice:({id,signature})=>request('/receive-device',{id:identifier(id),signature}),
    claim:({id,signature})=>request('/claim',{id:identifier(id),signature}),
    prepareRevoke:(device,target)=>request('/prepare-revoke',{device,target}),
    revoke:({device,nonce,signature})=>request('/revoke-device',{device,nonce,signature}),
    async recovery(action,{id,device,nonce,signature,proof}){
      if(!['prepare-recovery','recover-device'].includes(action))throw Error('Unknown recovery operation.');
      return request('/'+action,{id,device,nonce,signature,proof});
    },
    async rotation(action,{id,device,signature,nonce,offset,replacement,objects}){
      if(!['rotation-begin','rotation-read','rotation-write','rotation-commit'].includes(action))
        throw Error('Unknown rotation operation.');
      const body={id,device,signature};
      if(action==='rotation-begin'){
        body.replacement={id:replacement.id,device:replacement.device,recovery:envelope(replacement.recovery),
          authority:{signer:replacement.authority.signer,wrapped:envelope(replacement.authority.wrapped)}};
      }else{
        Object.assign(body,{nonce,offset});
        if(action==='rotation-write')body.objects=objects.map(row=>({
          namespace:identifier(row.namespace),id:identifier(row.id),revision:row.revision,envelope:envelope(row.envelope)
        }));
      }
      return request('/'+action,body);
    },
    collection(namespace){
      identifier(namespace);
      return Object.freeze({
        get:id=>request('/object/'+namespace+'/'+identifier(id),undefined,true),
        async put(record){
          if(record.namespace!==namespace)throw Error('Wrong protected collection.');
          const {revision,device,signature}=record;
          if(!Number.isSafeInteger(revision)||typeof device!=='string'||typeof signature!=='string')
            throw Error('Invalid protected write.');
          const response=await request('/object',{namespace,id:identifier(record.id),revision,
            device,signature,envelope:envelope(record.envelope)});
          return response.revision===revision;
        }
      });
    }
  });
}
