// SPDX-License-Identifier: AGPL-3.0-only
import {sha256} from '@noble/hashes/sha2.js';

export const blockSize=1024*1024;
type Shape={size:number;sha256:string};
type Reader={read:()=>Promise<{done:boolean;value?:Uint8Array}>;cancel:()=>Promise<unknown>};

export function requireDownloadSpace(size:number,free:number|undefined){
  if(!Number.isSafeInteger(size)||size<=0)throw Error('This file is unavailable for offline storage.');
  // A browser quota estimate is advisory. Commit must also handle real
  // out-of-space errors without exchanging the good copy for a partial one.
  if(typeof free==='number'&&Number.isFinite(free)&&free>=0&&size+16*1024*1024>free)
    throw Error('There is not enough space on this device for the download.');
}

// Never allocate a file-sized buffer from a server length. Store each verified
// block in an unpublished destination and only swap after the final descriptor.
export async function receiveDownload(reader:Reader,expected:Shape,signal:AbortSignal,
  save:(chunk:Uint8Array<ArrayBuffer>,part:number)=>Promise<void>,
  progress:(received:number,size:number)=>void){
  const hash=sha256.create();
  let received=0,part=0;
  let buffer:Uint8Array<ArrayBuffer>|undefined;
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try{
    requireDownloadSpace(expected.size,undefined);
    signal.throwIfAborted();
    buffer=new Uint8Array(Math.min(blockSize,expected.size));
    let filled=0;
    while(true){
      const {done,value}=await reader.read();
      signal.throwIfAborted();
      if(done)break;
      if(!value||value.byteLength>expected.size-received)throw Error('The file changed during the download.');
      for(let offset=0;offset<value.byteLength;){
        const length=Math.min(buffer.byteLength-filled,value.byteLength-offset);
        buffer.set(value.subarray(offset,offset+length),filled);
        filled+=length;
        received+=length;
        offset+=length;
        if(filled===buffer.byteLength){
          hash.update(buffer);
          try{await save(buffer,part++);}finally{buffer.fill(0);}
          signal.throwIfAborted();
          progress(received,expected.size);
          signal.throwIfAborted();
          buffer=new Uint8Array(Math.min(blockSize,expected.size-received));
          filled=0;
        }
      }
    }
    if(received!==expected.size)throw Error('The file download is incomplete.');
    const digest=Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==expected.sha256)throw Error('The downloaded bytes did not match the file.');
    return {received,digest};
  }finally{
    signal.removeEventListener('abort',cancel);
    buffer?.fill(0);
    hash.destroy();
    await reader.cancel().catch(()=>{});
  }
}
