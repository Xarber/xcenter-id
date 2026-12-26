// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {receiveDownload,requireDownloadSpace,blockSize} from './offline-download.ts';
import {sealBlock,openBlocks} from './offline-blob.web.ts';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const signal=()=>new AbortController().signal;
const stream=bytes=>new ReadableStream({
  start(controller){
    for(let i=0;i<bytes.length;i+=43521)controller.enqueue(bytes.subarray(i,i+43521));
    controller.close();
  },
}).getReader();

test('uneven network chunks are streamed into bounded blocks and reassembled exactly',async()=>{
  const bytes=randomBytes(2*blockSize+83);
  const identity={owner:'owner',folder:null,id:'item',sha256:digest(bytes),size:bytes.length,mime:'video/mp4'};
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const blobs=[],progress=[],used=[];
  const result=await receiveDownload(stream(bytes),identity,signal(),async(chunk,index)=>{
    used.push(chunk);
    assert.ok(chunk.length<=blockSize);
    assert.equal(index,blobs.length);
    blobs.push(await sealBlock(key,identity,index,chunk));
  },count=>progress.push(count));
  assert.deepEqual(result,{received:bytes.length,digest:identity.sha256});
  assert.deepEqual(progress,[blockSize,blockSize*2,bytes.length]);
  assert.ok(used.every(chunk=>chunk.every(n=>n===0)));
  const body=new Blob(blobs);
  const original=await openBlocks(key,identity,body,()=>true);
  assert.equal(original.type,identity.mime);
  assert.equal(digest(new Uint8Array(await original.arrayBuffer())),identity.sha256);
  for(const field of ['id','owner','folder','mime','sha256','storage'])
    await assert.rejects(openBlocks(key,{...identity,[field]:'different'},body,()=>true));
  await assert.rejects(openBlocks(key,identity,new Blob([blobs[1],blobs[0],blobs[2]]),()=>true));
  await assert.rejects(openBlocks(key,identity,body.slice(0,-1),()=>true),/incomplete/);
  let checks=0;
  await assert.rejects(openBlocks(key,identity,body,()=>checks++<2),/Refresh/);
});

test('rejects short, excessive, corrupted, failed writes and interrupted downloads',async()=>{
  const bytes=randomBytes(173);
  const expected={size:bytes.length,sha256:digest(bytes)};
  const run=(source,save=async()=>{})=>receiveDownload(stream(source),expected,signal(),save,()=>{});
  await assert.rejects(run(bytes.subarray(1)),/incomplete/);
  await assert.rejects(run(Buffer.concat([bytes,bytes])),/changed/);
  await assert.rejects(run(Buffer.alloc(bytes.length)),/match/);
  let part;
  await assert.rejects(run(bytes,async chunk=>{part=chunk;throw Error('no space');}),/no space/);
  assert.ok(part.every(n=>n===0));
  const stop=new AbortController();
  const waiting=new ReadableStream().getReader();
  const result=receiveDownload(waiting,expected,stop.signal,async()=>assert.fail(),()=>assert.fail());
  stop.abort();
  await assert.rejects(result,{name:'AbortError'});
  for(const invalid of [-1,0,3.5,NaN,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>requireDownloadSpace(invalid,Infinity),/unavailable/);
  assert.throws(()=>requireDownloadSpace(129,16*1024*1024),/space/);
  requireDownloadSpace(5*1024**3,8*1024**3);
  requireDownloadSpace(5*1024**3,undefined);
});
