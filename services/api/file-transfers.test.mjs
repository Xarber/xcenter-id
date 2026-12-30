// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {randomBytes} from 'node:crypto';
import {authorizedChunks,mediaHeaders,mediaRange,openFileTransfers,uploadChunkSize as block} from './file-transfers.mjs';

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const files=openFileTransfers(db,randomBytes(32));
  const size=block*3+9;
  files.begin.run('id','owner',null,Date.now(),size,randomBytes(24),null);
  const bytes=randomBytes(size),get=()=>files.byId.get('owner','id');
  for(let offset=0;offset<size;offset+=block)files.append(get(),offset,bytes.subarray(offset,offset+block));
  files.complete.run('id');
  return {files,db,bytes,row:get()};
}

test('media requests share exact HTTP boundaries for full, prefix, suffix and open seeks',()=>{
  const ranges=[[undefined,0,10,200],['bytes=0-0',0,1,206],['bytes=9-20',9,10,206],
    ['bytes=3-',3,10,206],['bytes=-1',9,10,206],['bytes=-23',0,10,206],['Bytes=3-5',3,6,206]];
  for(const [header,start,end,status] of ranges){
    const range=mediaRange(header,10);
    assert.deepEqual(range,{start,end,status});
    const result=mediaHeaders('video/mp4',10,range);
    assert.equal(result['Content-Length'],end-start);
    assert.equal(result['Content-Range'],status===206?'bytes '+start+'-'+(end-1)+'/10':undefined);
    assert.equal(result['Accept-Ranges'],'bytes');
  }
  for(const invalid of ['bytes=-','bytes=10-','bytes=8-5','bytes=-0','bytes=0-2,3-4',
    'bytes=-9007199254740993','bytes=0-9007199254740993','items=0-1','',null]){
    assert.equal(mediaRange(invalid,10),null);
  }
  assert.equal(mediaRange('bytes=0-',0),null);
});

test('direct encrypted seeks never touch unrelated chunks and always verify the requested chunks',t=>{
  const {db,files,row,bytes}=fixture(t);
  db.prepare('DELETE FROM file_transfer_chunks WHERE id=? AND position=?').run(row.id,block);
  assert.throws(()=>[...files.read(row)],/unavailable/);
  const start=block*3-47;
  assert.deepEqual(Buffer.concat([...files.read(row,start)]),bytes.subarray(start));
  assert.deepEqual(files.readRange(row,start,50),bytes.subarray(start,start+50));
  assert.equal(files.readRange(row,block,0).length,0);
  assert.deepEqual([...files.read(row,row.size)],[]);
  for(const [from,to] of [[-1,2],[5,4],[1,row.size+1],[1,1.5],[NaN,1]])
    assert.throws(()=>[...files.read(row,from,to)],RangeError);
  db.prepare('UPDATE file_transfer_chunks SET content=zeroblob(length(content)) WHERE position=?').run(block*3);
  assert.throws(()=>[...files.read(row,row.size-1)]);
  assert.deepEqual(files.readRange(row,block*2,block),bytes.subarray(block*2,block*3));
});

test('changing metadata or losing permission interrupts a partial read before the next bytes are sent',async t=>{
  const {db,files,row,bytes}=fixture(t);
  let live=true;
  const stream=authorizedChunks(files.read(row,block-1),async()=>live);
  assert.deepEqual((await stream.next()).value,bytes.subarray(block-1,block));
  live=false;
  await assert.rejects(stream.next(),/access changed/);
  const pending=files.read(row,block);
  assert.equal(pending.next().value.length,block);
  db.prepare('UPDATE file_transfers SET metadata=? WHERE id=?').run(randomBytes(24),row.id);
  assert.throws(()=>pending.next(),/changed while reading/);
});

test('render inputs authenticate chunks, respect limits, yield and stop on changes or disconnect',async t=>{
  const {files,db,row,bytes}=fixture(t);
  assert.deepEqual(await files.readForRendering(row,{}),bytes);
  await assert.rejects(files.readForRendering({...row,committed:0},{}),/size/);
  await assert.rejects(files.readForRendering({...row,size:129*1024**2},{}),/size/);
  await assert.rejects(files.readForRendering(row,{destroyed:true}),/closed/);
  const size=block*5;
  files.begin.run('id2','owner',null,Date.now(),size,randomBytes(24),null);
  const get=()=>files.byId.get('owner','id2');
  for(let offset=0;offset<size;offset+=block)files.append(get(),offset,bytes.subarray(0,block));
  files.complete.run('id2');
  const reading=files.readForRendering(get(),{});
  db.prepare("UPDATE file_transfers SET metadata=? WHERE id='id2'").run(randomBytes(24));
  await assert.rejects(reading,/changed/);
});
