// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';

// Keep the marker longer than the longest valid user-entered label.
const prefix='xcenter:encrypted-account-metadata:authenticated-envelope:version:1:';
export function configuredProfileKey(configuration){
  const key=configuration?.profileKey;
  if(typeof key!=='string'||!/^[a-f0-9]{64}$/i.test(key))
    throw Error('Set a valid profile key in the private identity configuration.');
  return Buffer.from(key,'hex');
}

export function accountMetadata(profileKey){
  if(!(profileKey instanceof Uint8Array)||profileKey.length!==32)throw Error('Missing or invalid account encryption key.');
  const key=hkdfSync('sha256',profileKey,'','xcenter.account.metadata.v1',32);
  const context=binding=>Buffer.from(JSON.stringify([prefix,...binding]));
  function seal(binding,value){
    const nonce=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(context(binding));
    const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
    return prefix+Buffer.concat([nonce,cipher.getAuthTag(),data]).toString('base64url');
  }
  function open(binding,value){
    if(!value.startsWith(prefix))return value;
    const packed=Buffer.from(value.slice(prefix.length),'base64url');
    const cipher=createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
    cipher.setAAD(context(binding));
    cipher.setAuthTag(packed.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(packed.subarray(28)),cipher.final()]).toString());
  }
  return {
    sealedLabel:value=>typeof value==='string'&&value.startsWith(prefix),
    label:(kind,owner,id,value)=>seal([kind,owner,id],value),
    readLabel:(kind,owner,id,value)=>open([kind,owner,id],value),
    activity(owner,kind,created,subject,detail){
      return [null,JSON.stringify({sealed:seal(['activity',owner,kind,created],{subject,detail})})];
    },
    sealedActivity:item=>item.subject===null&&JSON.parse(item.detail)?.sealed?.startsWith?.(prefix)===true,
    readActivity(owner,item){
      const detail=item.detail?JSON.parse(item.detail):null;
      if(typeof detail?.sealed!=='string'||!detail.sealed.startsWith(prefix))return {...item,detail};
      const value=open(['activity',owner,item.kind,item.created],detail.sealed);
      return {...item,subject:value.subject,detail:value.detail};
    }
  };
}

// Preserve the deployed profile-v1 envelope for both ordinary account writes
// and the copy-only metadata migration. The username is the lookup key.
export const profilePrefix='profile-v1:';
const profileContext=(owner,username)=>Buffer.from(JSON.stringify(['authnjs.profile.v1',owner,username]));
export function profileEnvelope(key,owner,username,fields){
  const nonce=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(profileContext(owner,username));
  const data=Buffer.concat([cipher.update(JSON.stringify(fields)),cipher.final()]);
  return profilePrefix+Buffer.concat([nonce,cipher.getAuthTag(),data]).toString('base64url');
}

export function readProfileEnvelope(key,owner,username,value){
  if(!value.startsWith(profilePrefix))return null;
  const packed=Buffer.from(value.slice(profilePrefix.length),'base64url');
  const cipher=createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
  cipher.setAAD(profileContext(owner,username));
  cipher.setAuthTag(packed.subarray(12,28));
  const fields=JSON.parse(Buffer.concat([cipher.update(packed.subarray(28)),cipher.final()]).toString());
  if(!fields||typeof fields!=='object'||Array.isArray(fields))throw Error('Invalid profile envelope.');
  return fields;
}
