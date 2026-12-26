// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {checkLeases,unchangedCopy} from './offline-leases.ts';
const owner=randomUUID(),sha256='f'.repeat(64),live=()=>true;
const copies=Array.from({length:135},()=>({id:randomUUID(),owner,folder:null,storage:'file',size:10,sha256,leaseExpiresAt:5000}));
const grant=ids=>({owner,leaseExpiresAt:10000,items:ids.map(id=>({id,available:true,folder:null,storage:'file',size:10,sha256}))});
const now=()=>2000;
test('verified sessions renew only unchanged ordinary bytes and avoid per-file requests',async()=>{
  const sizes=[];
  const results=await checkLeases(owner,copies,async(path,body)=>{
    assert.equal(path,'files/offline-leases');
    assert.equal(body.owner,owner);
    sizes.push(body.ids.length);
    return grant(body.ids);
  },live,now);
  assert.deepEqual(sizes,[64,64,7]);
  assert.ok(results.every(row=>row.result==='current'&&row.expires===10000));
  assert.ok(unchangedCopy(copies[1],{...copies[1]}));
  for(const [field,changed] of Object.entries({owner:randomUUID(),id:randomUUID(),storage:undefined,size:12,
    sha256:'e'.repeat(64),folder:randomUUID(),leaseExpiresAt:1})){
    assert.equal(unchangedCopy(copies[1],{...copies[1],[field]:changed}),false);
  }
});
test('revocation, changed content, folder moves and a missing index have distinct meanings',async()=>{
  const results=await checkLeases(owner,copies.slice(0,6),async(path,body)=>{
    const data=grant(body.ids);
    data.items[0]={id:body.ids[0],available:false};
    data.items[1].size=4;
    data.items[2].sha256=null;
    data.items[3].folder=randomUUID();
    data.items[4].storage='music';
    data.items[5].sha256='0'.repeat(64);
    return data;
  },live,now);
  assert.deepEqual(results.map(r=>r.result),['unavailable','changed','unknown','unavailable','unavailable','changed']);
});
test('a malformed or partial result, session switch or lost response can never grant or remove a lease',async()=>{
  const selected=copies.slice(0,2);
  for(const replace of [
    data=>{data.owner=randomUUID();},data=>{data.items.reverse();},data=>{data.items.pop();},
    data=>{data.items[1].available=false;},data=>{data.items[1].available=undefined;},data=>{data.items[1].sha256='bad';},data=>{data.items[1].folder=undefined;},
    data=>{data.items[1].storage='other';},data=>{data.items[1].size=-1;},
    data=>{data.leaseExpiresAt=now();},data=>{data.leaseExpiresAt=Number.MAX_SAFE_INTEGER;}
  ])await assert.rejects(checkLeases(owner,selected,async(p,body)=>{
    const data=grant(body.ids);replace(data);return data;
  },live,now));
  let valid=true;
  await assert.rejects(checkLeases(owner,selected,async(p,body)=>{valid=false;return grant(body.ids);},()=>valid,now));
  await assert.rejects(checkLeases(owner,copies,async(p,body)=>{
    if(body.ids.length<64)throw Error('reset');
    return grant(body.ids);
  },live,now),/reset/);
  await assert.rejects(checkLeases(owner,[copies[0],copies[0]],assert.fail,live,now));
  await assert.rejects(checkLeases(randomUUID(),selected,assert.fail,live,now));
});
