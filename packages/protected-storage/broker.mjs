// SPDX-License-Identifier: AGPL-3.0-only
// Installed, isolated manager only. Authenticate the requesting app via the
// issuer before presenting consent. Return a narrow data port, never the
// manager, the foreign bearer, a local key, or the user's account session.
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const digest=async data=>encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data))));
const name=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
function requireGrant(ok){
  if(!ok)throw Error('Protected app access is unavailable.');
}

export async function authorizeCollection({remote,valid,guarded,options}){
  let {token,client,collection,mode='read',confirm}=options;
  requireGrant(name(client)&&!['private','device-root'].includes(client)&&name(collection)&&
    ['read','write'].includes(mode)&&typeof confirm==='function');
  const active=await valid();
  const id=active.id,device=active.signing.publicKey;
  const prefix=await digest(['xid-collection-v1',client,collection]);
  const scope={id,device,client,prefix,mode};
  const {nonce,expires}=await remote.broker('prepare',token,scope);
  requireGrant(name(nonce)&&nonce.length===43&&Number.isSafeInteger(expires)&&
    expires>Date.now()&&expires<=Date.now()+300000);
  try{
    requireGrant(await confirm(Object.freeze({client,collection,mode,expires}))===true);
    const proof=['xcenter-protected-v1','app grant',remote.issuer,id,device,client,prefix,mode,nonce,String(expires)];
    const signature=encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},active.signing.privateKey,
      new TextEncoder().encode(JSON.stringify(proof))));
    requireGrant(await valid()===active);
    requireGrant((await remote.broker('grant',token,{nonce,signature})).ok===true);
  }catch(error){
    await remote.broker('close',token,{nonce}).catch(()=>{});
    throw error;
  }

  const check=()=>requireGrant(token&&Date.now()<expires);
  const objectId=async key=>{
    check();
    requireGrant(name(key));
    return 'xid1_'+prefix+'_'+await digest(['xid-record-v1',key]);
  };
  const send=async(action,body={})=>{
    check();
    const result=await remote.broker(action,token,{nonce,...body});
    check();
    return result;
  };
  const records=guarded(client,{
    async get(id){return (await send('read',{id})).record;},
    async put(record){return (await send('write',{record})).revision===record.revision;}
  });
  return Object.freeze({
    expires,
    async close(){
      if(!token)return;
      const credential=token;
      token=null;
      if(Date.now()<expires)await remote.broker('close',credential,{nonce});
    },
    async read(key,minimum=1){
      const bytes=await records.read(await objectId(key),minimum);
      try{requireGrant((await send('check')).ok===true);return bytes;}
      catch(error){bytes?.fill(0);throw error;}
    },
    ...(mode==='write'?{async write(key,revision,data){
      const id=await objectId(key);
      requireGrant(data instanceof Uint8Array&&data.length<=96*1024-16);
      const copy=new Uint8Array(data);
      try{await records.write(id,revision,copy);}
      finally{copy.fill(0);}
    }}:{})
  });
}
