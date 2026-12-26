// SPDX-License-Identifier: AGPL-3.0-only
import {isIP} from 'node:net';

function address(value){
  if(typeof value!=='string'||value.includes('%'))return null;
  switch(isIP(value)){
    case 4:return value;
    case 6:{
      if(/^::ffff:/i.test(value)&&isIP(value.slice(7))===4)return value.slice(7);
      return new URL('http://['+value+']/').hostname;
    }
    default:return null;
  }
}

// Accept a single address overwritten by the explicitly configured reverse proxy.
// Neither a forwarded chain nor a public client's header can select a bucket.
export function requestAddress(trustedProxy){
  const trusted=address(trustedProxy);
  if(trustedProxy&&!trusted)throw Error('AUTHNJS_TRUSTED_PROXY must be a single proxy address.');
  return req=>{
    const peer=address(req.socket?.remoteAddress);
    if(trusted&&peer===trusted)return address(req.headers['x-forwarded-for'])??peer;
    return peer??'unavailable';
  };
}

// No timers or per-request scans. Bound both the number of sources and total
// admissions. A full table may still serve existing sources within their quota.
export function minuteBudget({perSource,sources=4096,total=perSource*sources,now=Date.now}){
  let start,admitted=0;
  const counts=new Map();
  return source=>{
    const time=now();
    if(start===undefined||time<start||time-start>=60000){
      counts.clear();
      admitted=0;
      start=time;
    }
    const used=counts.get(source)??0;
    if(used>=perSource||admitted>=total||(!used&&counts.size>=sources))return false;
    counts.set(source,used+1);
    admitted++;
    return true;
  };
}
