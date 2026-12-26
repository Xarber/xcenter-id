// SPDX-License-Identifier: AGPL-3.0-only
// One bounded queue for account and application files, including thumbnail decoders.
// Only the waiting request retains the encrypted row. No preview bytes are cached.
export function createRenderQueue({slots=2,limit=64,perOwner=32,maxRetained=24*1024**2,waitMs=8000}={}){
  const waiting=new Map();
  let active=0,retained=0,queued=0,lastOwner;
  function grant(owner,cost){
    active+=cost;
    lastOwner=owner;
    let released=false;
    return ()=>{
      if(released)return;
      released=true;
      active-=cost;
      drain();
    };
  }
  function remove(job){
    const jobs=waiting.get(job.owner);
    if(!jobs?.delete(job))return false;
    if(!jobs.size)waiting.delete(job.owner);
    retained-=job.bytes;
    queued--;
    clearTimeout(job.timer);
    job.response.off?.('close',job.cancel);
    return true;
  }
  function drain(){
    while(active<slots&&waiting.size){
      const owners=waiting.keys();
      let owner=owners.next().value;
      if(waiting.size>1&&owner===lastOwner)owner=owners.next().value;
      const jobs=waiting.get(owner);
      const job=jobs.values().next().value;
      // Let larger jobs run once the remaining slot drains.
      if(job.cost+active>slots)return;
      remove(job);
      if(jobs.size){
        waiting.delete(owner);
        waiting.set(owner,jobs);
      }
      job.resolve(grant(owner,job.cost));
    }
  }
  return function acquire(row,response,exclusive=false){
    if(response.destroyed||response.writableEnded)return null;
    const owner=row.owner;
    const cost=exclusive||row.size>32*1024**2?slots:1;
    if(active+cost<=slots&&!waiting.size)return grant(owner,cost);
    const bytes=row.envelope?.byteLength??0;
    const jobs=waiting.get(owner)??new Set();
    if(queued>=limit||jobs.size>=perOwner||retained+bytes>maxRetained)return null;
    return new Promise(resolve=>{
      const job={owner,cost,bytes,response,resolve};
      job.cancel=()=>{
        if(remove(job)){
          resolve(null);
          drain();
        }
      };
      job.timer=setTimeout(job.cancel,waitMs);
      response.once?.('close',job.cancel);
      retained+=bytes;
      queued++;
      jobs.add(job);
      waiting.set(owner,jobs);
    });
  };
}

export const reserveRender=createRenderQueue();

export function busyRender(res,respond){
  if(res.destroyed||res.writableEnded)return;
  res.setHeader?.('Retry-After','2');
  return respond(429,{error:'Preview busy. Try again shortly.'});
}
