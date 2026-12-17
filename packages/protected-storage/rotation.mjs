// SPDX-License-Identifier: AGPL-3.0-only
import {prepareVault,protectedCollection} from './client.mjs';

const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');

// Only an installed trusted manager should invoke this after explicit confirmation.
// A lost acknowledgement must leave both device bindings intact for recovery.
export async function rotateVault({account,local,store,confirmRecovery,send}){
  const {issuer,id,signing}=local;
  const device=signing.publicKey;
  const snapshot=await send('rotation-source',{id,device});
  if(snapshot.id!==id||!Array.isArray(snapshot.objects)||snapshot.objects.length>2048)
    throw Error('Protected vault changed or too large.');
  const next=await prepareVault(issuer,confirmRecovery);
  const saved=await store.enroll(account,next.local);
  if(saved?.issuer!==issuer||saved.id!==next.registration.id||saved.signing.publicKey!==next.registration.device)
    throw Error('The replacement key was not saved.');
  const objects=[];
  for(const record of snapshot.objects){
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
  const {id:newId,recovery,device:newDevice}=next.registration;
  const message=['xcenter-protected-v1','rotate',issuer,id,device,newId,newDevice,recovery.iv,recovery.data,
    objects.map(o=>[o.namespace,o.id,o.revision,o.envelope.iv,o.envelope.data])];
  const signature=encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signing.privateKey,
    new TextEncoder().encode(JSON.stringify(message))));
  const result=await send('rotate',{id,device,replacement:next.registration,objects,signature});
  if(result?.id!==newId)throw Error('Verify the active vault before continuing.');
  return saved;
}
