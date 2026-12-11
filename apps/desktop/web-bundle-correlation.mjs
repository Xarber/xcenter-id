// SPDX-License-Identifier: AGPL-3.0-only

function validID(value){
  return typeof value==='string'&&
    value.length>0&&
    value.length<=256;
}

function validURL(value){
  return typeof value==='string'&&
    value.length>0&&
    value.length<=16384;
}

function resourceType(value){
  // Chromium reported Network Fetch events as XHR
  // in the corresponding Fetch interception events.
  return value==='Fetch'?'XHR':value;
}

export function createRequestCorrelation({
  maxEntries=2048,
  waitMs=1000,
  ttlMs=30000
}={}){
  if(!Number.isSafeInteger(maxEntries)||
     maxEntries<1||
     maxEntries>10000||
     !Number.isSafeInteger(waitMs)||
     waitMs<1||
     waitMs>10000||
     !Number.isSafeInteger(ttlMs)||
     ttlMs<waitMs||
     ttlMs>300000)
    throw new Error('Invalid request correlation limits');

  const entries=new Map();

  let closed=false;

  function touch(entry){
    entry.expiresAt=Date.now()+ttlMs;
  }

  function settle(entry,value){
    const waiting=entry.waiting;

    if(!waiting)return;

    entry.waiting=null;

    clearTimeout(waiting.timer);

    waiting.resolve(value);
  }

  function terminate(entry){
    entry.terminal=true;
    entry.metadata=null;
    entry.last=null;

    settle(entry,null);

    touch(entry);
  }

  function close(){
    if(closed)return;

    closed=true;

    for(const entry of entries.values())
      terminate(entry);

    entries.clear();
  }

  function sweep(){
    const now=Date.now();

    for(const [id,entry] of entries){
      if(entry.expiresAt<=now){
        settle(entry,null);

        entries.delete(id);
      }
    }
  }

  function get(id){
    if(closed)return null;

    sweep();

    let entry=entries.get(id);

    if(!entry){
      if(entries.size>=maxEntries){
        // Never evict active request identities
        // merely to make room for new ones.
        close();

        return null;
      }

      entry={
        metadata:null,
        waiting:null,
        last:null,
        terminal:false,
        expiresAt:0
      };

      touch(entry);

      entries.set(id,entry);
    }

    return entry;
  }

  function complete(entry){
    if(!entry.metadata||!entry.waiting)
      return true;

    const metadata=entry.metadata;
    const fetch=entry.waiting.fetch;

    const previous=entry.last;

    const expectedRedirect=
      previous?.fetchRequestId??null;

    const compatible=
      metadata.url===fetch.url&&
      metadata.method===fetch.method&&
      metadata.frameId===fetch.frameId&&
      metadata.resourceType===fetch.resourceType&&
      metadata.redirected===!!previous&&
      fetch.redirectedRequestId===expectedRedirect&&
      (!previous||(
        previous.loaderId===metadata.loaderId&&
        previous.frameId===metadata.frameId&&
        previous.fetchRequestId!==fetch.fetchRequestId
      ));

    if(!compatible){
      terminate(entry);

      return false;
    }

    const result=Object.freeze({
      ...metadata,
      fetchRequestId:fetch.fetchRequestId
    });

    entry.last=result;
    entry.metadata=null;

    touch(entry);

    settle(entry,result);

    return true;
  }

  return Object.freeze({
    record(event){
      if(closed)return false;

      const id=event?.requestId;

      if(!validID(id))
        return false;

      const entry=get(id);

      if(!entry||entry.terminal)
        return false;

      const metadata={
        networkId:id,
        loaderId:event.loaderId,
        frameId:event.frameId,
        url:event.request?.url,
        method:event.request?.method,
        resourceType:resourceType(event.type),
        redirected:!!event.redirectResponse
      };

      if(!validID(metadata.loaderId)||
         !validID(metadata.frameId)||
         !validURL(metadata.url)||
         !validID(metadata.method)||
         !validID(metadata.resourceType)||
         entry.metadata||
         metadata.redirected!==!!entry.last){
        terminate(entry);

        return false;
      }

      entry.metadata=Object.freeze(metadata);

      touch(entry);

      return complete(entry);
    },

    wait(event){
      if(closed)
        return Promise.resolve(null);

      const id=event?.networkId;

      // A Fetch request without a Network identity
      // is never correlated by URL or arrival order.
      if(!validID(id))
        return Promise.resolve(null);

      const entry=get(id);

      if(!entry||entry.terminal)
        return Promise.resolve(null);

      const fetch={
        fetchRequestId:event.requestId,
        frameId:event.frameId,
        url:event.request?.url,
        method:event.request?.method,
        resourceType:resourceType(event.resourceType),

        redirectedRequestId:
          event.redirectedRequestId??null
      };

      if(!validID(fetch.fetchRequestId)||
         !validID(fetch.frameId)||
         !validURL(fetch.url)||
         !validID(fetch.method)||
         !validID(fetch.resourceType)||
         entry.waiting||
         fetch.fetchRequestId===entry.last?.fetchRequestId||
         fetch.redirectedRequestId!==
           (entry.last?.fetchRequestId??null)){
        terminate(entry);

        return Promise.resolve(null);
      }

      return new Promise(resolve=>{
        const timer=setTimeout(()=>{
          // Late metadata must not revive an
          // interception that already timed out.
          terminate(entry);
        },waitMs);

        entry.waiting={
          fetch:Object.freeze(fetch),
          resolve,
          timer
        };

        touch(entry);

        complete(entry);
      });
    },

    finish(networkId){
      if(closed)return;

      const entry=entries.get(networkId);

      if(entry)
        terminate(entry);
    },

    snapshot(){
      sweep();

      let pending=0;
      let unmatched=0;
      let terminal=0;

      for(const entry of entries.values()){
        if(entry.waiting)pending++;
        if(entry.metadata)unmatched++;
        if(entry.terminal)terminal++;
      }

      return Object.freeze({
        closed,
        entries:entries.size,
        pending,
        unmatched,
        terminal
      });
    },

    close
  });
}
