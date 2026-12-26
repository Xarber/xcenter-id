// SPDX-License-Identifier: AGPL-3.0-only
import {createHmac,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

export class CredentialWorkBusy extends Error {
  constructor(){super('Internet Account verification is busy. Please retry.');}
}

// Bound native crypto work across all Internet Account listeners in this
// process. Waiting requests have not started allocating the KDF scratch space.
export function boundedCredentialWork(work,{parallel=4,backlog=128}={}){
  const waiting=[];
  let active=0;
  return async(...args)=>{
    if(active<parallel)active++;
    else{
      if(waiting.length>=backlog)throw new CredentialWorkBusy();
      await new Promise(resolve=>waiting.push(resolve));
    }
    try{return await work(...args);}
    finally{
      if(waiting.length)waiting.shift()();
      else active--;
    }
  };
}
// Folder and Internet Account requests share one native-work ceiling.
export const deriveCredential=boundedCredentialWork(promisify(scrypt));
export const deriveInternetCredential=deriveCredential;

// Share a successful proof of the *same* random app password for a short DAV
// burst. This neither authenticates a session nor grants an access decision.
// Each caller checks the profile, current verifier and restrictions in SQLite.
export function credentialProofs({derive=deriveInternetCredential,now=Date.now,maxProofs=2048}={}){
  const secret=randomBytes(32),proofs=new Map(),pending=new Map();
  let closed=false;
  async function match({name,owner,credentials},password){
    if(closed)return null;
    const time=now();
    for(const [key,proof] of proofs){
      if(proof.until>time)break;
      proofs.delete(key);
    }
    const keys=[];
    for(const credential of credentials){
      const key=createHmac('sha256',secret)
        .update(JSON.stringify([name,owner,credential.id,password]))
        .update(credential.salt).update(credential.hash).digest('base64url');
      if((proofs.get(key)?.until??0)>time)return credential;
      keys.push(key);
    }
    for(const [n,credential] of credentials.entries()){
      if(closed)return null;
      const key=keys[n];
      let work=pending.get(key);
      if(!work){
        work=derive(password,credential.salt,32).then(value=>{
          try{return value.length===credential.hash.length&&timingSafeEqual(value,credential.hash);}
          finally{value.fill(0);}
        });
        if(pending.size<132)pending.set(key,work);
      }
      try{
        if(await work&&!closed){
          if(!proofs.has(key)&&maxProofs>0){
            if(proofs.size>=maxProofs)proofs.delete(proofs.keys().next().value);
            proofs.set(key,{id:credential.id,until:now()+60000});
          }
          return credential;
        }
      }finally{
        if(pending.get(key)===work)pending.delete(key);
      }
    }
    return null;
  }
  return {
    match,
    revoke(id){for(const [key,entry] of proofs)if(entry.id===id)proofs.delete(key);},
    close(){closed=true;secret.fill(0);pending.clear();proofs.clear();}
  };
}
