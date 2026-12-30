// SPDX-License-Identifier: AGPL-3.0-only
import {randomBytes} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

// Each reader owns a bounded window with its own ephemeral key. Only the
// digest of current inputs and the sealed value survive a request. Callers
// recheck authorization and supply the current inputs on every lookup.
export function sealedBatches(scope,{maxEntries=512,maxBytes=8*1024*1024,now=Date.now}={}){
  const entries=new Map();
  let sealed=accountMetadata(randomBytes(32)),retained=0,timer;
  function drop(slot){
    const value=entries.get(slot);
    if(value){retained-=value.bytes;entries.delete(slot);}
  }
  function flush(){
    clearTimeout(timer);
    timer=undefined;
    entries.clear();
    retained=0;
  }
  return {
    get closed(){return sealed===null;},
    read(owner,slot){
      const entry=entries.get(slot);
      if(!entry)return;
      if(entry.until<=now()){drop(slot);return;}
      try{
        const data=sealed.readLabel(scope,owner,slot,entry.envelope);
        entries.delete(slot);
        entries.set(slot,entry);
        return data;
      }catch{drop(slot);}
    },
    save(owner,slot,data){
      if(!sealed||maxEntries<=0||maxBytes<=0)return;
      const envelope=sealed.label(scope,owner,slot,data);
      if(envelope.length>Math.min(maxBytes,256*1024))return;
      drop(slot);
      while(entries.size>=maxEntries||retained+envelope.length>maxBytes)drop(entries.keys().next().value);
      // The envelope is ASCII, so its length is its serialized byte count.
      entries.set(slot,{owner,envelope,until:now()+30_000,bytes:envelope.length});
      retained+=envelope.length;
      timer??=setTimeout(flush,30_000).unref();
    },
    forget(owner){
      for(const [slot,entry] of entries)if(entry.owner===owner)drop(slot);
    },
    close(){sealed=null;flush();}
  };
}
