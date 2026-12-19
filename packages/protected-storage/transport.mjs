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
export function protectedTransport(issuer,send=globalThis.fetch.bind(globalThis)){
  if(typeof issuer!=='string'||new URL(issuer).origin!==issuer||!issuer.startsWith('https://'))
    throw Error('Expected a trusted HTTPS origin.');
  const base=issuer+'/account/protected-vault';
  async function request(path,data,optional=false){
    const response=await send(base+path,{
      credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      method:data?'POST':'GET',headers:data?{'Content-Type':'application/json','X-AuthNJS-Request':'account-consent'}:{},
      body:data?JSON.stringify(data):undefined
    });
    const body=await response.json().catch(()=>null);
    if(optional&&response.status===404&&body?.error==='Protected object unavailable.')return null;
    if(!response.ok||!body||typeof body!=='object')throw Object.assign(
      Error('Protected storage request failed.'),{status:response.status});
    return body;
  }
  return Object.freeze({
    async info(){return (await request('')).vault;},
    async devices(){return (await request('/devices')).devices;},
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
