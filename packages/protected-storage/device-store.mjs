// SPDX-License-Identifier: AGPL-3.0-only
// For an isolated, installed trusted manager. Do not initialize on temporary
// web access, a shared app origin or inside third-party app content.
import {protectedCollection} from './client.mjs';

function key(issuer,account,vault){
  if(!account||typeof account!=='string'||new URL(issuer).origin!==issuer||
    !issuer.startsWith('https://')||!/^[A-Za-z0-9_-]{43}$/.test(vault))throw Error('Missing device binding.');
  return [issuer,account,vault];
}

async function validate(local){
  const {issuer,id,storage,deviceEnvelope,signing}=local;
  if(storage?.extractable!==false||storage.algorithm.name!=='AES-GCM'||storage.algorithm.length!==256||
    signing?.privateKey?.extractable!==false||signing.privateKey.type!=='private'||
    signing.privateKey.algorithm.namedCurve!=='P-256')throw Error('Invalid device keys.');
  // Prove both keys survived storage, including the public/private binding.
  const challenge=crypto.getRandomValues(new Uint8Array(32));
  const alg={name:'ECDSA',hash:'SHA-256'};
  const raw=Uint8Array.from(atob(signing.publicKey.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const publicKey=await crypto.subtle.importKey('raw',raw,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify(alg,publicKey,await crypto.subtle.sign(alg,signing.privateKey,challenge),challenge))
    throw Error('Device signing key mismatch.');
  await protectedCollection(local,'private');
  return {issuer,id,storage,deviceEnvelope:{version:deviceEnvelope.version,iv:deviceEnvelope.iv,data:deviceEnvelope.data},
    signing:{publicKey:signing.publicKey,privateKey:signing.privateKey}};
}

export async function deviceStore(){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('xid-trusted-devices-v1',2);
    req.onupgradeneeded=event=>{
      if(event.oldVersion<1)req.result.createObjectStore('devices');
      req.result.createObjectStore('revisions');
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
  db.onversionchange=()=>db.close();
  function access(mode,run){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('devices',mode);
      const request=run(tx.objectStore('devices'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error??Error('Device storage unavailable.'));
    });
  }
  async function load(issuer,account,id){
    const value=await access('readonly',store=>store.get(key(issuer,account,id)));
    if(!value)return null;
    if(value.id!==id||value.issuer!==issuer)throw Error('Device belongs to a different vault.');
    return validate(value);
  }
  // Use the existing opaque index so a successful read upgrades numeric
  // revision-only entries in place. Fingerprints cover ciphertext alone.
  async function checkRevision(issuer,account,id,namespace,object,device,revision,envelope,draft){
    if(!Number.isSafeInteger(revision)||revision<0||draft&&revision===0||
       !draft&&revision>0&&(envelope?.version!==1||typeof envelope.iv!=='string'||typeof envelope.data!=='string'))
      throw Error('Invalid protected revision.');
    const digest=fields=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(fields)));
    const [slot,mark]=await Promise.all([
      digest([namespace,object]),!draft&&revision>0?digest([envelope.iv,envelope.data]):null
    ]);
    const fingerprint=mark?btoa(String.fromCharCode(...new Uint8Array(mark))):null;
    const binding=key(issuer,account,id),index=[...binding,slot];
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['devices','revisions'],'readwrite');
      const devices=tx.objectStore('devices'),revisions=tx.objectStore('revisions');
      const enrolled=devices.get(binding),current=revisions.get(index);
      current.onsuccess=()=>{
        const saved=current.result;
        const legacy=typeof saved==='number';
        const floor=saved===undefined?0:legacy?saved:saved?.revision;
        if(!device||enrolled.result?.signing?.publicKey!==device||
          !Number.isSafeInteger(floor)||(saved!==undefined&&floor<1)||
          (saved!==undefined&&!legacy&&(!/^[A-Za-z0-9+/]{43}=$/.test(saved?.fingerprint)))||
          (draft?revision!==floor+1:revision<floor)||
          (!draft&&revision===floor&&revision>0&&!legacy&&saved.fingerprint!==fingerprint)){
          tx.abort();
          return;
        }
        if(!draft&&(revision>floor||legacy))revisions.put({revision,fingerprint},index);
      };
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error??Error('Device changed or protected revision conflicted.'));
    });
  }
  return Object.freeze({
    async enroll(account,local){
      const clean=await validate(local);
      await access('readwrite',store=>store.add(clean,key(clean.issuer,account,clean.id)));
      return load(clean.issuer,account,clean.id);
    },
    load,
    // Only the installed manager supplies verified envelopes. A draft can
    // check the next revision, but cannot move the durable high-water mark.
    observe(issuer,account,id,namespace,object,device,revision,envelope){
      return checkRevision(issuer,account,id,namespace,object,device,revision,envelope,false);
    },
    prepare(issuer,account,id,namespace,object,device,revision){
      return checkRevision(issuer,account,id,namespace,object,device,revision,null,true);
    },
    async forget(issuer,account,id){
      const binding=key(issuer,account,id);
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(['devices','revisions'],'readwrite');
        tx.objectStore('devices').delete(binding);
        tx.objectStore('revisions').delete(IDBKeyRange.bound(binding,[...binding,[]],true,true));
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(tx.error??Error('Could not forget the device.'));
      });
    },
    close:()=>db.close()
  });
}
