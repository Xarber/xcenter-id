// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {catalogQueue,decodeDescriptor,encodeDescriptor,descriptorLimit,orphanDownload,
  transferCatalog,readCatalogKey,boundTrack} from './native-download-catalog.ts';

const id=randomUUID(),owner=randomUUID(),sha256='b'.repeat(64);
const saved={id,owner,folder:null,name:'Memo.txt',sha256,size:24,leaseExpiresAt:1798311120000,
  storage:'file',file:id+'-'+sha256+'.bin'};
function access(secret){
  const key=id=>crypto.subtle.importKey('raw',createHash('sha256').update(secret+id).digest(),'AES-GCM',false,['encrypt','decrypt']);
  return {
    seal:async(id,plain)=>{
      const iv=randomBytes(12);
      const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(id),plain);
      return Buffer.concat([iv,Buffer.from(bytes)]).toString('base64');
    },
    unseal:async(id,raw)=>{
      const bytes=Buffer.from(raw,'base64');
      return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},await key(id),bytes.subarray(12)));
    }
  };
}
test('legacy downloads migrate only during upgrade and sealed records bind account, key and file',async()=>{
  const keys=access('test');
  const raw=JSON.stringify(saved);
  assert.deepEqual(await decodeDescriptor(raw,owner,id,keys,true),{track:saved,legacy:true});
  await assert.rejects(decodeDescriptor(raw,owner,id,keys));
  const sealed=await encodeDescriptor(saved,owner,keys);
  assert.ok(!sealed.includes(saved.name));
  assert.deepEqual(await decodeDescriptor(sealed,owner,id,keys),{track:saved,legacy:false});
  await assert.rejects(decodeDescriptor(sealed,owner,id,access('wrong'),true));
  await assert.rejects(decodeDescriptor(sealed,owner,randomUUID(),keys));
  await assert.rejects(decodeDescriptor(sealed,randomUUID(),id,keys));
  await assert.rejects(decodeDescriptor(sealed.slice(0,-6),owner,id,keys,true));
  await assert.rejects(decodeDescriptor(' '.repeat(descriptorLimit+1),owner,id,keys,true));
  const audio={...saved,file:id+'-'+sha256+'.m4a',storage:undefined,artwork:id+'-'+sha256+'.jpg',lyrics:{lines:[]}};
  const song=await encodeDescriptor(audio,owner,keys);
  assert.equal((await decodeDescriptor(song,owner,id,keys)).track.artwork,audio.artwork);
});
test('migration rejects ambiguous paths, substituted bodies and invalid fields',async()=>{
  for(const delta of [{owner:randomUUID()},{id:randomUUID()},{file:'../memo'},{folder:'x'},
    {artwork:'other.jpg'},{file:id+'-'+sha256+'.mp3'},{size:-1},{leaseExpiresAt:null},{name:''},{storage:'other'}])
    await assert.rejects(decodeDescriptor(JSON.stringify({...saved,...delta}),owner,id,access('a'),true));
  const named=new Set([id]);
  assert.equal(orphanDownload(saved.file,named,0),false);
  assert.equal(orphanDownload(id+'-'+sha256+'.jpg',named,0),false);
  assert.equal(orphanDownload(saved.file,new Set(),0),true);
  assert.equal(orphanDownload('pending-'+id,named,1000,1001),false);
  assert.equal(orphanDownload('pending-'+id,named,1000,86401001),true);
  assert.equal(orphanDownload(id+'.json',new Set(),0),false);
});
test('passkey reauthentication can keep the same device catalogue only after durable publication',async()=>{
  const encoded=JSON.stringify({owner,secret:randomBytes(32).toString('hex'),version:1,migrating:false});
  const old={id:owner,token:'one'},next={id:owner,token:'two'};
  const epoch=randomUUID();
  const expected=JSON.stringify({...JSON.parse(encoded),leaseEpoch:epoch});
  const values=new Map([[old.token,encoded]]);
  const storage={stored:async token=>values.get(token)??null,
    attach:async (token,data)=>values.set(token,data),detach:async token=>values.delete(token)};
  assert.throws(()=>readCatalogKey(randomUUID(),encoded));
  await assert.rejects(transferCatalog(old,{...next,id:randomUUID()},storage,assert.fail,epoch));
  await assert.rejects(transferCatalog(old,next,storage,async()=>{
    assert.equal(values.get(next.token),expected);
    throw Error('restart');
  },epoch),/restart/);
  assert.deepEqual([...values],[[old.token,encoded]]);
  await assert.rejects(transferCatalog(old,next,{...storage,attach:async()=>{}},assert.fail,epoch));
  await transferCatalog(old,next,storage,async()=>assert.equal(values.get(old.token),encoded),epoch);
  assert.deepEqual([...values],[[next.token,expected]]);
  const key=readCatalogKey(owner,expected);
  assert.equal(boundTrack(key,saved).leaseExpiresAt,0);
  assert.equal(boundTrack(key,{...saved,leaseEpoch:epoch}).leaseExpiresAt,saved.leaseExpiresAt);
  assert.equal(boundTrack(key,{...saved,leaseEpoch:randomUUID()}).leaseExpiresAt,0);
  assert.throws(()=>boundTrack(key,{...saved,owner:randomUUID()}));
  await assert.rejects(transferCatalog(next,old,storage,assert.fail,epoch));
  await assert.rejects(transferCatalog(next,old,storage,assert.fail,'x'));
});
test('competing descriptor commits are serialized per account and failures never stall subsequent writes',async()=>{
  const run=catalogQueue();
  const order=[];
  let release;
  const wait=new Promise(resolve=>{release=resolve;});
  const start=run(owner,async()=>{order.push('start');await wait;throw Error('locked');});
  const next=run(owner,async()=>order.push('committed'));
  await run('independent',async()=>order.push('other'));
  assert.deepEqual(order,['start','other']);
  release();
  await assert.rejects(start,/locked/);
  await next;
  assert.deepEqual(order,['start','other','committed']);
});
