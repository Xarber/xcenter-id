// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import {randomUUID,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {listingPageChars,readListing,writeListing,webListing,isDirectoryListing,isEditJournal,isEditPath} from './listing-pages.ts';

test('all edit journals use the edit cap and conflict protection without expanding other cache paths',()=>{
  for(const kind of ['edits','contacts','calendar','mail-drafts','reminders']){
    const id='pending-'+kind+'-v1';
    assert.ok(isEditJournal(id)&&isEditPath('outbox/'+id));
    for(const prefix of ['screen/','outbox/cache/','/outbox/',''])assert.equal(isEditPath(prefix+id),false);
  }
  for(const key of ['pending-uploads-v1','pending-reminders-v1/abc','pending-mail-v1','pending-reminders-v2']){
    assert.equal(isEditPath('outbox/'+key),false);
  }
});

const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
async function open(data,additionalData){
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData},key,data.subarray(12)));
}
async function seal(data,additionalData){
  const iv=randomBytes(12);
  return Buffer.concat([iv,new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,data))]);
}
async function encode(source){
  const packets=[];
  await writeListing({writeBytes:async data=>packets.push(Buffer.from(data))},JSON.stringify(source),randomUUID(),seal);
  return packets;
}
function read(packets){
  let i=0;
  const data=Buffer.concat(packets);
  return readListing({readBytes:async n=>data.subarray(i,(i+=n))},data.length,open);
}
test('only allow larger snapshots for regular file directories and hosted listings',()=>{
  const id=randomUUID(),owner=randomUUID();
  for(const name of ['contacts','reminders','calendar']){
    assert.ok(webListing(owner,owner+'/screen/'+name)&&isDirectoryListing(name));
    assert.ok(!webListing(id,owner+'/screen/'+name));
  }
  assert.ok(webListing(owner,owner+'/root')&&webListing(owner,owner+'/'+id));
  assert.ok(isDirectoryListing('files:null')&&isDirectoryListing('files:'+id));
  for(const suffix of ['outbox/pending-edits-v1','screen/calendar/other','screen/contacts/photo','screen/mail','screen/secure','null','other','screen/me']){
    assert.ok(!webListing(owner,owner+'/'+suffix));
    assert.ok(!isDirectoryListing(suffix));
  }
});
test('large multi-page JSON round trips UTF-16 boundaries, including a leading BOM',async()=>{
  const title='x'.repeat(listingPageChars-'{"title":"'.length-1)+'🔔'+'a'.repeat(listingPageChars-2)+'\uFEFF end';
  const items=Array.from({length:2000},(_,i)=>({id:i+'.ics',title:'Task '+i,notes:'Λ'.repeat(650)}));
  const source={title,items};
  const packets=await encode(source);
  assert.ok(packets.length>=9);
  assert.ok(packets.every(p=>p.length<1024*1024));
  assert.deepEqual(await read(packets),source);
  assert.equal(await read([Buffer.from('xid1:previous')]),undefined);
  assert.equal(await read([Buffer.from('{}')]),undefined);
});
test('truncated, reordered, extended or mixed generations cannot become a valid snapshot',async()=>{
  const source={title:'a'.repeat(3*listingPageChars)};
  const a=await encode(source),b=await encode(source);
  await assert.rejects(read(a.slice(0,-1)));
  await assert.rejects(read([a[0],...a.slice(3,5),...a.slice(1,3),...a.slice(5)]));
  await assert.rejects(read([...a,Buffer.from('extra')]));
  await assert.rejects(read([a[0],b[1],b[2],...a.slice(3)]));
  const truncated=Buffer.from(a[0]);
  truncated.write('0001',41);
  await assert.rejects(read([truncated,a[1],a[2]]));
  await assert.rejects(read([a[0],Buffer.alloc(4,255),...a.slice(2)]));
});
test('interrupted writes release the temporary plaintext',async()=>{
  let captured;
  await assert.rejects(writeListing({writeBytes:async()=>{}},'["abc"]',randomUUID(),async data=>{
    captured=data;
    throw Error('interrupted');
  }),/interrupted/);
  assert.ok(captured.every(n=>n===0));
});
