// SPDX-License-Identifier: AGPL-3.0-only
// Copy only. The caller retains the original snapshot and an opaque transfer ID.
// The transport must reject failed reads and return null only for absent objects.
const block=96*1024-16;
function requireMatch(value){
  if(!value)throw Error('Protected copy could not be verified.');
}
function path(id){
  requireMatch(typeof id==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id));
  return 'copy_'+id;
}
function equal(a,b){
  return a.length===b.length&&a.every((v,i)=>v===b[i]);
}
async function chain(previous,bytes){
  const payload=new Uint8Array(previous.length+bytes.length);
  payload.set(previous);
  payload.set(bytes,previous.length);
  return new Uint8Array(await crypto.subtle.digest('SHA-256',payload));
}
function manifest(size,hash){
  return new TextEncoder().encode(JSON.stringify({version:1,size,block,chain:Array.from(hash)}));
}
async function verified(reader,transport,id){
  const row=await transport.get(id);
  requireMatch(row?.revision===1);
  return reader.read(id,row);
}
async function copyBlock(writer,reader,transport,id,bytes){
  const prior=await transport.get(id);
  if(prior===null){
    requireMatch(await transport.put(await writer.write(id,1,bytes)));
  }
  const restored=await verified(reader,transport,id);
  try{requireMatch(equal(restored,bytes));}finally{restored.fill(0);}
}

export async function copySnapshot({id,source,writer,reader,transport}){
  const prefix=path(id);
  requireMatch(source instanceof Blob&&Number.isSafeInteger(source.size));
  let hash=new Uint8Array(32);
  const marker=await transport.get(prefix);
  if(marker!==null){
    requireMatch(marker.revision===1);
    const saved=JSON.parse(new TextDecoder().decode(await reader.read(prefix,marker)));
    requireMatch(saved.size===source.size);
  }
  for(let offset=0;offset<source.size;offset+=block){
    const data=new Uint8Array(await source.slice(offset,offset+block).arrayBuffer());
    try{
      requireMatch(data.length===Math.min(block,source.size-offset));
      hash=await chain(hash,data);
      await copyBlock(writer,reader,transport,prefix+'_'+offset/block,data);
    }finally{data.fill(0);}
  }
  await copyBlock(writer,reader,transport,prefix,manifest(source.size,hash));
  return {id,size:source.size};
}

// Use a temporary destination. Publish only after every block and the final
// ordering digest validate. Discard partial output on any failed read.
export async function restoreSnapshot({id,reader,transport,destination,maxBytes}){
  const prefix=path(id);
  try{
    const marker=await verified(reader,transport,prefix);
    const {size}=JSON.parse(new TextDecoder().decode(marker));
    requireMatch(Number.isSafeInteger(size)&&size>=0&&Number.isSafeInteger(maxBytes)&&size<=maxBytes);
    let hash=new Uint8Array(32);
    for(let offset=0;offset<size;offset+=block){
      const data=await verified(reader,transport,prefix+'_'+offset/block);
      try{
        requireMatch(data.length===Math.min(block,size-offset));
        hash=await chain(hash,data);
        await destination.write(data);
      }finally{data.fill(0);}
    }
    requireMatch(equal(marker,manifest(size,hash)));
    await destination.commit();
  }catch(error){
    await destination.abort();
    throw error;
  }
}
