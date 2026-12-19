// SPDX-License-Identifier: AGPL-3.0-only
import {prepareVault,protectedCollection} from './client.mjs';

const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');

async function replacement(account,issuer,store,confirmRecovery){
  const next=await prepareVault(issuer,confirmRecovery);
  const saved=await store.enroll(account,next.local);
  if(saved?.issuer!==issuer||saved.id!==next.registration.id||saved.signing.publicKey!==next.registration.device)
    throw Error('The replacement key was not saved.');
  return {saved,registration:next.registration};
}

async function rewrap(records,local,saved){
  const objects=[];
  for(const record of records){
    const {namespace,id:objectId,revision}=record;
    const source=await protectedCollection(local,namespace);
    const target=await protectedCollection(saved,namespace);
    const plain=new Uint8Array(await source.read(objectId,record));
    try{
      const {envelope}=await target.write(objectId,revision,plain);
      const check=new Uint8Array(await target.read(objectId,{revision,envelope},revision));
      try{
        if(check.length!==plain.length||check.some((b,i)=>b!==plain[i]))throw Error('Re-encryption failed.');
      }finally{check.fill(0);}
      objects.push({namespace,id:objectId,revision,envelope});
    }finally{plain.fill(0);}
  }
  return objects;
}

// Only an installed trusted manager should invoke this after explicit confirmation.
// A lost acknowledgement must leave both device bindings intact for recovery.
export async function rotateVault({account,local,store,confirmRecovery,send}){
  const {issuer,id,signing}=local;
  const device=signing.publicKey;
  const snapshot=await send('rotation-source',{id,device});
  if(snapshot.id!==id||!Array.isArray(snapshot.objects)||snapshot.objects.length>2048)
    throw Error('Protected vault changed or too large.');
  const {saved,registration}=await replacement(account,issuer,store,confirmRecovery);
  const objects=await rewrap(snapshot.objects,local,saved);
  const {id:newId,recovery,device:newDevice}=registration;
  const message=['xcenter-protected-v1','rotate',issuer,id,device,newId,newDevice,recovery.iv,recovery.data,
    registration.authority.signer,registration.authority.wrapped.iv,registration.authority.wrapped.data,
    objects.map(o=>[o.namespace,o.id,o.revision,o.envelope.iv,o.envelope.data])];
  const signature=encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signing.privateKey,
    new TextEncoder().encode(JSON.stringify(message))));
  const result=await send('rotate',{id,device,replacement:registration,objects,signature});
  if(result?.id!==newId)throw Error('Verify the active vault before continuing.');
  return saved;
}

// Use this path for bounded multi-request rotation. Old keys remain enrolled
// locally until the manager has independently confirmed the active vault.
export async function rotateVaultInPages({account,local,store,confirmRecovery,send,signal,onProgress}){
  const {issuer,id,signing}=local;
  const device=signing.publicKey;
  signal?.throwIfAborted();
  const {saved,registration}=await replacement(account,issuer,store,confirmRecovery);
  const {id:next,recovery,device:target}=registration;
  async function signed(action,fields,payload){
    signal?.throwIfAborted();
    const message=['xcenter-protected-v1',action,issuer,id,device,...fields];
    const signature=encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signing.privateKey,
      new TextEncoder().encode(JSON.stringify(message))));
    signal?.throwIfAborted();
    return send(action,{id,device,signature,...payload});
  }
  const {nonce,total}=await signed('rotation-begin',[next,target,recovery.iv,recovery.data,
    registration.authority.signer,registration.authority.wrapped.iv,registration.authority.wrapped.data],{replacement:registration});
  if(typeof nonce!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(nonce)||!Number.isSafeInteger(total)||total<0||total>65536)
    throw Error('Invalid rotation manifest.');
  let offset=0;
  while(offset<total){
    const page=await signed('rotation-read',[nonce,next,offset],{nonce,offset});
    if(!Array.isArray(page?.objects)||page.objects.length!==Math.min(total-offset,8))throw Error('Incomplete rotation page.');
    const objects=await rewrap(page.objects,local,saved);
    const entries=objects.map(o=>[o.namespace,o.id,o.revision,o.envelope.iv,o.envelope.data]);
    const result=await signed('rotation-write',[nonce,next,offset,entries],{nonce,offset,objects});
    offset+=objects.length;
    if(result?.processed!==offset)throw Error('Rotation page was not saved.');
    onProgress?.(offset,total);
  }
  const result=await signed('rotation-commit',[nonce,next,offset],{nonce,offset});
  if(result?.id!==next)throw Error('Verify the active vault before continuing.');
  return saved;
}
