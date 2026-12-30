// SPDX-License-Identifier: AGPL-3.0-only
import {createRenderQueue} from './render-capacity.mjs';

// Admission covers both disk work and the lifetime of the response buffer.
// Only descriptors wait. Check requests and asset transfers alternate whenever
// both are waiting, so a client fetching a whole release cannot monopolize it.
export function updateDelivery(slots,{limit=128,waitMs=2500}={}){
  const acquire=createRenderQueue({slots,limit,perOwner:limit,waitMs});
  const pending=new Map();
  return {
    async begin(response,manifest){
      if(slots<1)return null;
      const release=await acquire({owner:manifest?'checks':'assets'},response);
      if(!release)return null;
      if(response.destroyed||response.writableEnded||response.closed){
        release();
        return null;
      }
      let transmitted=false,settled=false;
      function transmittedOrClosed(){
        response.off('finish',transmittedOrClosed);
        response.off('close',transmittedOrClosed);
        transmitted=true;
        if(settled)release();
      }
      response.once('finish',transmittedOrClosed);
      response.once('close',transmittedOrClosed);
      return ()=>{
        settled=true;
        if(transmitted)release();
        else if(response.destroyed||response.writableFinished||response.closed)transmittedOrClosed();
      };
    },
    // The map belongs to exactly one configured publication root and trust
    // context. Only an overlapping read can join. No value or error remains
    // after settlement, including negative results and rollback directives.
    read(key,load){
      let current=pending.get(key);
      if(!current){
        current=Promise.resolve().then(load).finally(()=>pending.delete(key));
        pending.set(key,current);
      }
      return current;
    }
  };
}
