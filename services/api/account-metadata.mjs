// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';

// Keep the marker longer than the longest valid user-entered label.
const prefix='xcenter:encrypted-account-metadata:authenticated-envelope:version:1:';
export function accountMetadata(profileKey){
  const key=profileKey&&hkdfSync('sha256',profileKey,'','xcenter.account.metadata.v1',32);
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
    if(!key)throw Error('Missing account metadata key.');
    const packed=Buffer.from(value.slice(prefix.length),'base64url');
    const cipher=createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
    cipher.setAAD(context(binding));
    cipher.setAuthTag(packed.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(packed.subarray(28)),cipher.final()]).toString());
  }
  return {
    label:(kind,owner,id,value)=>key?seal([kind,owner,id],value):value,
    readLabel:(kind,owner,id,value)=>open([kind,owner,id],value),
    activity(owner,kind,created,subject,detail){
      if(!key)return [subject,detail?JSON.stringify(detail):null];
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
