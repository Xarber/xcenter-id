// SPDX-License-Identifier: AGPL-3.0-only
import {createHash,randomBytes} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {contactPhoto,makePortrait} from './directory-attributes.mjs';
import {DirectoryBusy} from './directory-dashboard.mjs';
import {createRenderQueue} from './render-capacity.mjs';

// DAV names can contain personal data. Key work by an opaque digest of the
// authenticated scope and the exact sealed source, including its nonce.
function version(row){
  return createHash('sha256').update(JSON.stringify([row.owner,row.kind,row.name,row.tag]))
    .update(row.encrypted).digest('base64url');
}

export function directoryPortraits({item,encrypt,decrypt,now=Date.now,render=makePortrait,
  reserve=createRenderQueue({slots:3,limit:48,perOwner:12,maxRetained:16*1024**2}),
  maxEntries=512,maxBytes=4*1024**2}){
  const key=randomBytes(32);
  const stored=new Map(),pending=new Map();
  let bytes=0,timer,closed=false;
  function drop(id){
    bytes-=stored.get(id).encrypted.length;
    stored.delete(id);
  }
  function clean(){
    clearTimeout(timer);
    timer=undefined;
    stored.clear();
    bytes=0;
  }
  function store(owner,id,photo){
    if(maxEntries<=0||Buffer.byteLength(photo)+28>maxBytes)return;
    const encrypted=encrypt(owner,'portrait',id,photo,key);
    while(stored.size>=maxEntries||bytes+encrypted.length>maxBytes)drop(stored.keys().next().value);
    stored.set(id,{encrypted,owner,until:now()+30_000});
    bytes+=encrypted.length;
    timer??=setTimeout(clean,30_000).unref();
  }
  function abandon(job){
    if(job.signal.destroyed)return;
    job.signal.destroyed=true;
    job.signal.emit('close');
    if(pending.get(job.version)===job)pending.delete(job.version);
  }
  async function produce(row,job){
    const done=await reserve({owner:row.owner,envelope:row.encrypted},job.signal);
    if(!done)throw new DirectoryBusy();
    try{
      if(job.signal.destroyed)return;
      const source=contactPhoto(decrypt(row));
      if(!source)return;
      const photo=await render(source,true);
      if(job.signal.destroyed||closed)return;
      const current=item.get(row.owner,'contacts',row.name);
      if(!current||version(current)!==job.version)return;
      store(row.owner,job.version,photo);
      return {tag:row.tag,photo};
    }finally{done();}
  }
  async function read(owner,name,res={}){
    if(closed||res.destroyed||res.writableEnded)throw new DirectoryBusy();
    const row=item.get(owner,'contacts',name);
    if(!row)return;
    const id=version(row),cached=stored.get(id);
    if(cached){
      if(cached.until>now())return {tag:row.tag,photo:decrypt({owner,kind:'portrait',name:id,encrypted:cached.encrypted},key)};
      drop(id);
    }
    let job=pending.get(id);
    if(!job){
      job={owner,version:id,signal:new EventEmitter(),readers:0};
      pending.set(id,job);
      job.work=produce(row,job);
    }
    if(job.readers>=32)throw new DirectoryBusy();
    job.readers++;
    let detached=false;
    const release=()=>{
      if(detached)return;
      detached=true;
      res.off?.('close',release);
      if(--job.readers===0)abandon(job);
    };
    res.once?.('close',release);
    try{
      const answer=await job.work;
      if(!detached&&!job.signal.destroyed)return answer;
    }finally{release();}
  }
  function forget(owner){
    for(const job of pending.values())if(job.owner===owner)abandon(job);
    for(const [id,value] of stored)if(value.owner===owner)drop(id);
  }
  function close(){
    closed=true;
    for(const job of pending.values())abandon(job);
    clean();
    key.fill(0);
  }
  return {read,forget,close};
}
