// SPDX-License-Identifier: AGPL-3.0-only
import {blockSize} from './offline-download.ts';

const nonce=12,tag=16,frame=nonce+tag;
type Identity={owner:string;folder:string|null;id:string;sha256:string;size:number;mime:string;storage?:'file'};

const binding=(track:Identity,part:number)=>new TextEncoder().encode(JSON.stringify([
  'xid-offline-block-v1',track.owner,track.folder,track.id,track.sha256,track.size,
  track.mime,track.storage??'music',part
]));

// Blob-backed blocks keep the JS heap bounded while IndexedDB commits the
// complete replacement as a single transaction. No staging files survive a crash.
export async function sealBlock(key:CryptoKey,track:Identity,part:number,data:Uint8Array<ArrayBuffer>){
  const iv=crypto.getRandomValues(new Uint8Array(nonce));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:binding(track,part)},key,data);
  return new Blob([iv,encrypted]);
}

export async function openBlocks(key:CryptoKey,track:Identity,source:Blob,canRead:()=>boolean){
  if(!(source instanceof Blob)||!Number.isSafeInteger(track.size)||track.size<1||
      source.size!==track.size+Math.ceil(track.size/blockSize)*frame)throw Error('The file download is incomplete.');
  const pieces:Blob[]=[];
  for(let offset=0;offset<source.size;offset+=blockSize+frame){
    if(!canRead())throw Error('Refresh this download while connected.');
    const bytes=await source.slice(offset,offset+blockSize+frame).arrayBuffer();
    const block=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(bytes,0,nonce),
      additionalData:binding(track,pieces.length)},key,new Uint8Array(bytes,nonce));
    try{pieces.push(new Blob([block]));}finally{new Uint8Array(block).fill(0);}
  }
  if(!canRead())throw Error('Refresh this download while connected.');
  return new Blob(pieces,{type:track.mime});
}
