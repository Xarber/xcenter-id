// SPDX-License-Identifier: AGPL-3.0-only
// Only the isolated manager has access to a device store. A browser grant never
// touches that store and cannot become a writer or obtain another collection.
import {
  approveDevice,newDevice,pairingFingerprint,prepareVault,protectedCollection,temporaryReader
} from './client.mjs';
import {signDeviceRevocation} from './crypto.mjs';

function requireState(ok,message='Protected device state changed.'){
  if(!ok)throw Error(message);
}
function binding(remote){
  requireState(typeof remote.account==='string'&&/^[A-Za-z0-9_-]{43}$/.test(remote.account),
    'Bind the signed-in account before opening protected storage.');
}
const sameScope=(actual,expected)=>Array.isArray(actual)&&actual.length===expected.length&&
  expected.every((value,i)=>value===actual[i]);
const current=expires=>Number.isSafeInteger(expires)&&expires>Date.now()&&expires<=Date.now()+300000;

async function trusted(remote,id,signer){
  requireState((await remote.info())?.id===id);
  return (await remote.devices()).some(row=>row.signer===signer);
}

async function persist(store,account,local){
  const {issuer,id,signing}=local;
  if(!await store.load(issuer,account,id))await store.enroll(account,local);
  const reopened=await store.load(issuer,account,id);
  requireState(reopened?.issuer===issuer&&reopened.id===id&&reopened.signing.publicKey===signing.publicKey,
    'The device keys could not be reopened.');
  // Check that a different root has not been placed behind the same signing ID.
  const source=await protectedCollection(local,'private');
  const check=await source.write('enrollment',1,crypto.getRandomValues(new Uint8Array(32)));
  await (await protectedCollection(reopened,'private')).read('enrollment',check);
  return reopened;
}

// confirmRecovery must return the code the user re-entered, not a boolean.
// An ambiguous network failure keeps the prepared keys for an explicit retry.
export async function beginEnrollment(remote,store,confirmRecovery){
  binding(remote);
  requireState(await remote.info()===null,'This account already has protected storage.');
  const {registration,local}=await prepareVault(remote.issuer,confirmRecovery);
  await persist(store,remote.account,local);
  const {id,device}=registration;
  return Object.freeze({id,async finish(){
    const before=await remote.info();
    requireState(!before||before.id===id,'Another device already set up this account.');
    if(!before){
      await persist(store,remote.account,local);
      try{await remote.initialize(registration);}
      catch(error){if((await remote.info())?.id!==id)throw error;}
    }
    const info=await remote.info();
    requireState(info?.id===id&&info.authority?.signer===registration.authority.signer&&
      info.authority.wrapped.iv===registration.authority.wrapped.iv&&info.authority.wrapped.data===registration.authority.wrapped.data&&
      info.recovery.iv===registration.recovery.iv&&info.recovery.data===registration.recovery.data);
    return openManager(remote,store,device);
  }});
}

export async function openManager(remote,store,expectedSigner){
  binding(remote);
  const {account,issuer}=remote;
  const info=await remote.info();
  requireState(info?.id,'Set up protected storage first.');
  let local=await store.load(issuer,account,info.id);
  requireState(local?.id===info.id&&local.issuer===issuer,'Use an enrolled device or recover access.');
  const device=local.signing.publicKey;
  requireState(!expectedSigner||device===expectedSigner);
  const valid=async()=>{
    requireState(local&&await trusted(remote,info.id,device)&&local,'Device is no longer trusted.');
    return local;
  };
  await valid();
  return Object.freeze({
    id:info.id,device,
    close(){local=null;},
    async requests(){
      await valid();
      const requests=await remote.pending(device);
      return Promise.all(requests.map(async request=>({...request,fingerprint:await pairingFingerprint(request,device)})));
    },
    async approve(id,confirmedFingerprint){
      const active=await valid();
      const pending=(await remote.pending(device)).find(request=>request.id===id);
      requireState(pending&&current(pending.expires)&&confirmedFingerprint===await pairingFingerprint(pending,device),
        'Compare both devices before approving.');
      let proof;
      if(pending.mode==='device')proof=await approveDevice(active,pending,confirmedFingerprint);
      else{
        requireState(pending.mode==='web');
        proof=await (await protectedCollection(active,pending.scope[2])).approve(pending);
      }
      requireState(local===active&&(await remote.approve(proof)).ok===true);
    },
    async revoke(target,confirm){
      const active=await valid();
      requireState(target!==device&&await confirm(target)===true,'Revocation canceled.');
      const challenge=await remote.prepareRevoke(device,target);
      requireState(sameScope(challenge.scope,[issuer,info.id])&&current(challenge.expires)&&challenge.target===target);
      const signature=await signDeviceRevocation(active.signing.privateKey,challenge);
      requireState(local===active&&(await remote.revoke({device,nonce:challenge.nonce,signature})).ok===true);
      requireState(!await trusted(remote,info.id,target));
    },
    collection(namespace){
      const api=remote.collection(namespace);
      return Object.freeze({
        async read(id,minimum=1){
          const active=await valid();
          const record=await api.get(id);
          if(!record)return null;
          const plain=await (await protectedCollection(active,namespace)).read(id,record,minimum);
          if(local!==active){plain.fill(0);throw Error('Protected session closed.');}
          return plain;
        },
        async write(id,revision,data){
          const active=await valid();
          const record=await (await protectedCollection(active,namespace)).write(id,revision,data);
          requireState(local===active&&await api.put(record));
        }
      });
    }
  });
}

// trustedSigner is pinned independently on the two screens. Never accept a
// signer solely because it appeared in an approval packet.
export async function pairDevice(remote,store,trustedSigner){
  binding(remote);
  const {issuer,account}=remote;
  const info=await remote.info();
  requireState(info?.id&&await trusted(remote,info.id,trustedSigner));
  requireState(!await store.load(issuer,account,info.id),'A binding already exists on this device.');
  const next=await newDevice(issuer,info.id,trustedSigner);
  const request=await remote.requestDevice(next.registration);
  const fingerprint=await next.prepare(request);
  const proof=await next.claim();
  const signer=next.registration.device;
  let received,closed=false,busy=false;
  return Object.freeze({id:request.id,fingerprint,expires:request.expires,
    close(){closed=true;next.close();received=null;},
    async finish(){
      requireState(!closed&&!busy);
      busy=true;
      try{
        if(!received){
          requireState(current(request.expires));
          received=await next.accept(await remote.receiveDevice(proof));
        }
        requireState(!closed);
        await persist(store,account,received);
        if(!await trusted(remote,info.id,signer)){
          requireState(!closed&&current(request.expires));
          try{await remote.claim(proof);}
          catch(error){if(!await trusted(remote,info.id,signer))throw error;}
        }
        requireState(!closed);
        return await openManager(remote,store,signer);
      }finally{busy=false;}
    }
  });
}

export async function requestBrowserRead(remote,namespace,trustedSigner){
  binding(remote);
  const info=await remote.info();
  requireState(info?.id&&await trusted(remote,info.id,trustedSigner));
  const reader=await temporaryReader(remote.issuer,info.id,namespace,trustedSigner);
  const request=await remote.requestWeb(namespace,reader.target);
  requireState(request.target===reader.target&&current(request.expires)&&sameScope(request.scope,[remote.issuer,info.id,namespace]));
  const fingerprint=await pairingFingerprint(request,trustedSigner);
  let open=false,closed=false;
  const close=()=>{closed=true;reader.close();};
  return Object.freeze({id:request.id,expires:request.expires,fingerprint,close,
    async finish(){
      requireState(!open&&!closed&&current(request.expires));
      const claim=await remote.claim({id:request.id});
      requireState(claim.expiry===request.expires);
      await reader.accept(request.id,claim);
      open=true;
    },
    async read(id,minimum=1){
      requireState(open&&!closed&&current(request.expires),'Protected access expired.');
      if(!await trusted(remote,info.id,trustedSigner)){close();throw Error('Approval was revoked.');}
      const record=await remote.collection(namespace).get(id);
      return record?reader.read(id,record,minimum):null;
    }
  });
}
