// SPDX-License-Identifier: AGPL-3.0-only
// The trusted manager holds the root. A reader receives only a scoped key.
import {
  createVault,createDeviceSigningKey,createDeviceStorageKey,createHandoffKey,
  deriveVaultScope,recoverVault,encryptObject,decryptObject,signObjectWrite,
  acceptDeviceHandoff,wrapDeviceHandoff,verifyApproval,signApproval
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
    registration:{id,recovery:created.recoveryEnvelope,device:signing.publicKey},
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
