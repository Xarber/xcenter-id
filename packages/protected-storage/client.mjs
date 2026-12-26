// SPDX-License-Identifier: AGPL-3.0-only
// The trusted manager holds the root. A reader receives only a scoped key.
import {
  createVault,makeRecoveryAuthority,proveRecovery,createDeviceSigningKey,createDeviceStorageKey,createHandoffKey,
  deriveVaultScope,recoverVault,encryptObject,decryptObject,signObjectWrite,
  acceptDeviceHandoff,wrapDeviceHandoff,verifyApproval,signApproval,signDeviceClaim
} from './crypto.mjs';

const identifier=/^[A-Za-z0-9_-]{1,100}$/;
function check(value,message='Invalid protected storage binding.'){
  if(!value)throw new Error(message);
}
function collection(root,namespace){
  check(typeof namespace==='string'&&identifier.test(namespace)&&namespace!=='device-root');
  return [root[0],root[1],namespace];
}
function objectScope(scope,id,revision){
  check(typeof id==='string'&&identifier.test(id)&&Number.isSafeInteger(revision)&&revision>0);
  return [...scope,id,String(revision)];
}
function rootScope(issuer,id){
  check(typeof issuer==='string'&&new URL(issuer).origin===issuer&&issuer.startsWith('https://'));
  check(typeof id==='string'&&/^[A-Za-z0-9_-]{43}$/.test(id));
  return [issuer,id,'device-root'];
}

// Confirm the saved recovery key by actually unwrapping the vault before
// returning an initialization payload. Never serialize the local device state.
export async function prepareVault(issuer,confirmRecovery){
  const id=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const root=rootScope(issuer,id);
  const storage=await createDeviceStorageKey();
  const signing=await createDeviceSigningKey();
  const created=await createVault(root);
  const confirmed=await confirmRecovery(created.recoveryKey);
  const {deviceEnvelope}=await recoverVault(confirmed,created.recoveryEnvelope,root,storage);
  return {
    registration:{id,recovery:created.recoveryEnvelope,device:signing.publicKey,authority:await makeRecoveryAuthority(confirmed,root)},
    local:{id,issuer,storage,deviceEnvelope,signing}
  };
}

export async function protectedCollection(local,namespace){
  const {issuer,id,storage,deviceEnvelope,signing}=local;
  const root=rootScope(issuer,id);
  const scope=collection(root,namespace);
  const scoped=await deriveVaultScope(storage,deviceEnvelope,root,namespace);
  return Object.freeze({
    async write(id,revision,plaintext){
      check(plaintext instanceof Uint8Array&&plaintext.byteLength<=96*1024-16);
      const binding=objectScope(scope,id,revision);
      const envelope=await encryptObject(scoped.key,plaintext,binding);
      const signature=await signObjectWrite(signing.privateKey,binding,envelope);
      return {id,revision,namespace,envelope,signature,device:signing.publicKey};
    },
    read(id,record,minimum=1){
      check(Number.isSafeInteger(minimum)&&minimum>0&&record.revision>=minimum);
      return decryptObject(scoped.key,record.envelope,objectScope(scope,id,record.revision));
    },
    // Caller presents the locally verified request to the user before invoking this.
    async approve(request){
      const {id:requestId,target,expires:expiry}=request;
      check(request.mode==='web'&&JSON.stringify(request.scope)===JSON.stringify(scope));
      check(Number.isSafeInteger(expiry)&&expiry>Date.now()&&expiry<=Date.now()+300000);
      const packet=await wrapDeviceHandoff({deviceKey:storage,deviceEnvelope:scoped.deviceEnvelope,
        recipient:target,scope,requestId});
      const approval={scope:[...scope],requestId,target,mode:'web',expiry,packet};
      return {device:signing.publicKey,approval,signature:await signApproval(signing.privateKey,approval)};
    }
  });
}

// Pin the approver independently of the untrusted claimed packet. Caller
// destroys this reader on logout or revocation and never persists the grant.
export async function temporaryReader(issuer,vault,namespace,trustedSigner){
  const scope=collection(rootScope(issuer,vault),namespace);
  let recipient=await createHandoffKey(),key,expiry=0;
  let closed=false;
  const target=recipient.publicKey;
  function close(){closed=true;recipient=key=undefined;}
  function active(){check(!closed&&key&&Date.now()<expiry,'Protected access expired.');}
  return Object.freeze({
    target,close,
    async accept(requestId,grant){
      check(!closed&&recipient&&grant.device===trustedSigner&&grant.target===target&&
        grant.requestId===requestId&&grant.mode==='web'&&JSON.stringify(grant.scope)===JSON.stringify(scope));
      const claim=structuredClone(grant);
      check(await verifyApproval(trustedSigner,claim.signature,claim));
      const peer=recipient;
      check(!closed&&peer);
      recipient=undefined;
      const accepted=await acceptDeviceHandoff({deviceKey:await createDeviceStorageKey(),recipient:peer,
        packet:claim.packet,scope,requestId});
      check(!closed&&claim.expiry>Date.now());
      key=accepted.key;
      expiry=claim.expiry;
    },
    async read(id,record,minimum=1){
      active();
      check(Number.isSafeInteger(minimum)&&minimum>0&&record.revision>=minimum);
      const bytes=await decryptObject(key,record.envelope,objectScope(scope,id,record.revision));
      try{active();return bytes;}catch(error){bytes.fill(0);throw error;}
    }
  });
}

// Compare this value out of band on both trusted-device screens. It binds
// both recipients and the approver. A server-provided device name is not proof.
export async function pairingFingerprint(request,approver){
  const payload=JSON.stringify(['xid-device-pairing-v1',request.id,request.scope,request.target,request.expires,approver]);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest,0,16),b=>b.toString(16).padStart(2,'0')).join('').match(/.{4}/g).join(' ');
}

function validatePairing(request,root,signer,target){
  check(request?.mode==='device'&&/^[A-Za-z0-9_-]{43}$/.test(request.id)&&
    request.target===target&&Number.isSafeInteger(request.expires)&&request.expires>Date.now()&&
    request.expires<=Date.now()+300000&&JSON.stringify(request.scope)===JSON.stringify([...root,signer]));
}

export async function approveDevice(local,input,confirmedFingerprint){
  const request=structuredClone(input);
  const scope=rootScope(local.issuer,local.id);
  const device=local.signing.publicKey;
  validatePairing(request,scope,request.scope?.[3],request.target);
  check(request.scope[3]!==device&&typeof request.scope[3]==='string'&&
    await pairingFingerprint(request,device)===confirmedFingerprint);
  const packet=await wrapDeviceHandoff({deviceKey:local.storage,deviceEnvelope:local.deviceEnvelope,
    recipient:request.target,scope:request.scope,deviceScope:scope,requestId:request.id});
  const approval={scope:request.scope,requestId:request.id,target:request.target,mode:'device',expiry:request.expires,packet};
  return {device,approval,signature:await signApproval(local.signing.privateKey,approval)};
}

export async function newDevice(issuer,id,trustedSigner){
  const root=rootScope(issuer,id);
  const storage=await createDeviceStorageKey();
  const signing=await createDeviceSigningKey();
  let recipient=await createHandoffKey(),pending;
  const target=recipient.publicKey;
  return Object.freeze({
    registration:Object.freeze({target,device:signing.publicKey}),
    close(){recipient=pending=undefined;},
    async prepare(input){
      check(recipient&&!pending);
      const request={...structuredClone(input),mode:'device'};
      validatePairing(request,root,signing.publicKey,target);
      pending=request;
      return pairingFingerprint(request,trustedSigner);
    },
    async claim(){
      validatePairing(pending,root,signing.publicKey,target);
      const {id,scope}=pending;
      return {id,signature:await signDeviceClaim(signing.privateKey,scope,id,target)};
    },
    async accept(input){
      const grant=structuredClone(input);
      const request=pending;
      validatePairing(request,root,signing.publicKey,target);
      check(grant.device===trustedSigner&&grant.requestId===request.id&&grant.target===target&&
        grant.mode==='device'&&grant.expiry===request.expires&&JSON.stringify(grant.scope)===JSON.stringify(request.scope)&&
        await verifyApproval(trustedSigner,grant.signature,grant));
      check(recipient&&pending===request);
      const peer=recipient;
      recipient=undefined;
      const {deviceEnvelope}=await acceptDeviceHandoff({deviceKey:storage,recipient:peer,packet:grant.packet,
        scope:request.scope,requestId:request.id,deviceScope:root});
      check(pending===request&&request.expires>Date.now());
      pending=undefined;
      return {issuer,id,storage,deviceEnvelope,signing};
    }
  });
}

// A recovery key unlocks reads, never silently registers a writer.
export async function recoveryReader(issuer,info,code,namespace){
  const root=rootScope(issuer,info.id);
  const scope=collection(root,namespace);
  const storage=await createDeviceStorageKey();
  const recovered=await recoverVault(code,info.recovery,root,storage);
  let {key}=await deriveVaultScope(storage,recovered.deviceEnvelope,root,namespace);
  return Object.freeze({
    close(){key=undefined;},
    async read(id,record,minimum=1){
      check(key&&Number.isSafeInteger(minimum)&&minimum>0&&record.revision>=minimum);
      const bytes=await decryptObject(key,record.envelope,objectScope(scope,id,record.revision));
      if(!key){bytes.fill(0);throw Error('Recovery closed.');}
      return bytes;
    }
  });
}

// A separate explicit action replaces all previous device writers. Never run
// automatically from a read-only recovery, a web grant or a regular sign-in.
export async function recoverWriter({issuer,account,info,code,store,send,confirmReplacement,resume=false,alreadyActive}){
  const {id,authority}=info;
  const root=rootScope(issuer,id);
  check(authority,'This vault supports read-only recovery.');
  const prior=resume?await store.load(issuer,account,id):null;
  if(resume)check(prior?.issuer===issuer&&prior.id===id,'Missing local recovery device.');
  const storage=prior?.storage??await createDeviceStorageKey();
  const signing=prior?.signing??await createDeviceSigningKey();
  const {deviceEnvelope}=await recoverVault(code,info.recovery,root,storage);
  check(await confirmReplacement()===true,'Recovery canceled.');
  const device=signing.publicKey;
  const local={issuer,id,storage,deviceEnvelope,signing};
  async function verifySaved(saved){
    check(saved?.issuer===issuer&&saved.id===id&&saved.signing.publicKey===device);
    const source=await protectedCollection(local,'private');
    const probe=await source.write('recovery-check',1,crypto.getRandomValues(new Uint8Array(32)));
    await (await protectedCollection(saved,'private')).read('recovery-check',probe);
    return saved;
  }
  // A retry can lose the final HTTP response after the issuer has already
  // retired the old signers. Recheck the re-entered secret and saved root,
  // then only reuse a sole active replacement. Do not send a second reset.
  if(prior&&await alreadyActive?.(device))return verifySaved(prior);
  const challenge=await send('prepare-recovery',{id,device});
  check(challenge.id===id&&challenge.device===device&&Number.isSafeInteger(challenge.expires)&&
    challenge.expires>Date.now()&&challenge.expires<=Date.now()+300000);
  const signatures=await proveRecovery(code,root,authority,challenge,signing);
  const saved=await verifySaved(prior??await store.enroll(account,local));
  const result=await send('recover-device',{id,device,nonce:challenge.nonce,...signatures});
  check(result?.id===id&&result.device===device,'Check the active device before continuing.');
  return saved;
}
