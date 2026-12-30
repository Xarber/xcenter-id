// SPDX-License-Identifier: AGPL-3.0-only
import {createHash,randomBytes} from 'node:crypto';
import sharp from 'sharp';
import {toQR} from 'toqr';
import {minuteBudget} from './request-budget.mjs';

const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const hash=value=>createHash('sha256').update(value).digest('base64url');

async function imageFor(url){
  const matrix=toQR(url);
  const width=Math.sqrt(matrix.length);
  const scale=8,pad=4*scale;
  const bytes=await sharp(Buffer.from(matrix).map(pixel=>pixel?0:255),{
    raw:{width,height:width,channels:1}
  }).resize(width*scale,width*scale,{kernel:'nearest'})
    .extend({top:pad,bottom:pad,left:pad,right:pad,background:'#fff'}).png().toBuffer();
  return 'data:image/png;base64,'+bytes.toString('base64');
}

// The scan URL and short code identify a request to approve. Neither can
// redeem it. The initiating app keeps the verifier only in memory.
export function createNativeQr({approvals,origin,now,requireCondition,sourceAddress,issue}){
  const starts=minuteBudget({perSource:12,total:480,now});
  const checks=minuteBudget({perSource:600,total:54000,now});
  const expired=()=>({state:'expired'});
  return async function nativeQr(req,res,input){
    const {action}=input;
    const start=action==='start';
    requireCondition((start?starts:checks)(sourceAddress(req)),429,'Too many requests. Try again shortly.');
    if(start){
      const {challenge}=input;
      requireCondition(valid(challenge),400,'Invalid sign-in request.');
      const request=randomBytes(32).toString('base64url');
      const uid='native-qr:'+hash(request+':'+challenge);
      const entry=approvals.start({uid,exp:now()/1000+180});
      requireCondition(entry,429,'Try again in a moment.');
      entry.account=true;
      try{
        const image=await imageFor(origin+'/account-approval/'+entry.key);
        if(res.destroyed||!approvals.pending(entry)){approvals.remove(entry);return expired();}
        return {state:'waiting',image,code:entry.code,request,expires:entry.expires};
      }catch(error){approvals.remove(entry);throw error;}
    }
    const {request,verifier}=input;
    requireCondition(['check','cancel','finish'].includes(action)&&valid(request)&&valid(verifier),400,'Invalid sign-in request.');
    const entry=approvals.forInteraction('native-qr:'+hash(request+':'+hash(verifier)));
    if(!entry)return expired();
    if(action==='cancel'){approvals.remove(entry);return {state:'canceled'};}
    if(entry.result?.denied){approvals.remove(entry);return {state:'denied'};}
    if(!entry.result)return {state:'waiting'};
    if(action==='check')return {state:'ready'};
    // Consume before creating a session. No await between lookup and issue.
    approvals.remove(entry);
    const token=issue(req,res,entry.result);
    return token?{state:'complete',token}:expired();
  };
}
