// SPDX-License-Identifier: AGPL-3.0-only
// Only compact directory projections and ordinary file indexes may exceed the
// small-screen limit. Never opt arbitrary account endpoints or drafts in here.
export const maxListingBytes=96*1024*1024;
export const listingPageChars=256*1024;
// Durable edits have their own bounded, conflict-checked journal. File upload
// chunks and other screen values do not qualify for the larger edit budget.
const journals=new Set(['pending-edits-v1','pending-mail-drafts-v1','pending-reminders-v1','pending-contacts-v1','pending-calendar-v1']);
export const isEditJournal=(id:string)=>journals.has(id);
export const isEditPath=(path:string)=>path.startsWith('outbox/')&&isEditJournal(path.slice(7));
export function isDirectoryListing(path:string){
  return /^(calendar|contacts|reminders)$/.test(path)||
    /^files:(null|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(path);
}
export function webListing(owner:string,id:string){
  if(!id.startsWith(owner+'/'))return false;
  const path=id.slice(owner.length+1);
  return path.startsWith('screen/')?/^(calendar|contacts|reminders)$/.test(path.slice(7)):
    path==='root'||path!=='null'&&isDirectoryListing('files:'+path);
}

// Expo's bridge should never receive a multi-megabyte value in one call. The
// native adapter publishes the sealed temporary file in one atomic rename.
// An authenticated generation, page number and page count prevent mixing
// pages after an interruption. The enclosing key binds the session and path.
type Transform=(payload:Uint8Array,context:Uint8Array)=>Promise<Uint8Array>;
type Reader={readBytes:(length:number)=>Promise<Uint8Array>};
type Writer={writeBytes:(bytes:Uint8Array)=>Promise<void>};
const magic='xid2:';
const maxParts=Math.ceil(maxListingBytes/(listingPageChars-1));
const maxPacket=listingPageChars*3+100;
function check(ok:boolean){
  if(!ok)throw Error('Incomplete saved directory.');
}
const word=(n:number)=>{
  const data=new Uint8Array(4);
  new DataView(data.buffer).setUint32(0,n);
  return data;
};
const context=(header:string,index:number)=>new TextEncoder().encode(header+'/'+index);

export async function writeListing(writer:Writer,text:string,generation:string,seal:Transform){
  check(text.length>0&&text.length<=maxListingBytes&&/^[a-f0-9-]{36}$/.test(generation));
  const offsets=[0];
  for(let i=listingPageChars;i<text.length;i+=listingPageChars){
    // Never cut an astral character between its two UTF-16 code units.
    if(/[\uD800-\uDBFF]/.test(text[i-1]))i--;
    offsets.push(i);
  }
  const header=magic+generation+String(offsets.length).padStart(4,'0');
  await writer.writeBytes(new TextEncoder().encode(header));
  let total=0;
  for(let i=0;i<offsets.length;i++){
    // The leading space protects a page-initial U+FEFF from BOM handling.
    const plain=new TextEncoder().encode(' '+text.slice(offsets[i],offsets[i+1]));
    try{
      total+=plain.length-1;
      check(total<=maxListingBytes);
      const packet=await seal(plain,context(header,i));
      check(packet.length>0&&packet.length<=maxPacket);
      await writer.writeBytes(word(packet.length));
      await writer.writeBytes(packet);
    }finally{plain.fill(0);}
  }
}

export async function readListing(reader:Reader,size:number,open:Transform){
  const decode=new TextDecoder();
  let remaining=size;
  async function take(length:number){
    check(length>0&&length<=remaining);
    const data=await reader.readBytes(length);
    check(data.length===length);
    remaining-=length;
    return data;
  }
  if(size<magic.length||decode.decode(await take(magic.length))!==magic)return undefined;
  const header=magic+decode.decode(await take(40));
  const count=Number(header.slice(-4));
  check(/^xid2:[a-f0-9-]{36}\d{4}$/.test(header)&&count>0&&count<=maxParts&&size<=maxListingBytes+maxParts*104+45);
  const pages:string[]=[];
  let total=0;
  for(let i=0;i<count;i++){
    const length=await take(4);
    const bytes=new DataView(length.buffer,length.byteOffset,4).getUint32(0);
    check(bytes<=maxPacket);
    const plain=await open(await take(bytes),context(header,i));
    try{
      total+=plain.length-1;
      check(plain[0]===32&&total<=maxListingBytes);
      pages.push(decode.decode(plain).slice(1));
    }finally{plain.fill(0);}
  }
  check(remaining===0);
  return JSON.parse(pages.join(''));
}
