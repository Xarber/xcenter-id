// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {contactPortraits} from './contact-portraits.ts';
import {contactName,directoryList,folded} from './directory-list.ts';
import {pageWindow} from './list-page.ts';

const book=Array.from({length:2000},(_,i)=>({id:i+'.vcf',title:'Contact '+String(i).padStart(4,'0'),tag:'v'+i,hasPhoto:true}));
const miss=async()=>undefined;
const avatar=async path=>{
  const id=parseInt(path.split('/').pop());
  return {tag:'v'+id,photo:'thumb'+id};
};

test('address book search spans all pages and fields in the current locale without mutating the source',()=>{
  const input=[{id:'y',company:'Zürich',notes:'Exposé',attributes:[{kind:'address',city:'Gdańsk',value:'',label:'Home'}]},
    ...book.slice().reverse()];
  const search=directoryList(input,false,'de');
  const results=search('');
  assert.equal(contactName(results.at(-1)),'Zürich');
  assert.equal(input[0].id,'y');
  assert.equal(results.length,2001);
  assert.equal(results[0].id,'0.vcf');
  for(const key of ['Zurich','Gdansk','expose',' home '])assert.deepEqual(search(folded(key)),[input[0]]);
  assert.deepEqual(search('1999'),[book.at(-1)]);
  assert.equal(search(''),results);
  const a={id:'a',title:'event',start:'20261121'},b={id:'b',title:'event',start:'20261120'};
  assert.deepEqual(directoryList([a,b],true,'it')('event'),[b,a]);
});

test('one page of photos, one subscriber per change, no network on offline reads or inline replacements',async()=>{
  const p=contactPortraits();
  let requests=0,updates=0;
  const {start,end}=pageWindow(book.length,2,25);
  const page=book.slice(start,end);
  const unwatch=p.watch(page[0].id,()=>updates++);
  const get=path=>{requests++;return avatar(path);};
  const hide=p.show(page,false,miss,get);
  await tick();
  assert.equal(requests,25);
  assert.equal(updates,1);
  assert.equal(p.read(book[25]),'thumb25');
  assert.equal(p.read(book[24]),undefined);
  unwatch();
  hide();
  p.show(page,false,miss,get);
  await tick();
  assert.equal(requests,25);
  const other=contactPortraits();
  assert.equal(other.read(book[25]),undefined);
  other.show(page,true,avatar,get);
  await tick();
  assert.equal(other.read(book[25]),'thumb25');
  other.show(book.slice(50,75),true,miss,get);
  await tick();
  assert.equal(requests,25);
  p.show([{...book[50],photo:null},{...book[51],photo:'custom'}],false,miss,get);
  assert.equal(p.read({...book[25],photo:null}),undefined);
  assert.equal(p.read({...book[25],photo:'custom'}),'custom');
  assert.equal(p.read({...book[25],hasPhoto:false}),undefined);
  await tick();
  assert.equal(requests,25);
});

test('rapid page changes discard queued work without creating more than three simultaneous fetches',async()=>{
  const p=contactPortraits(),gate=Promise.withResolvers();
  let peak=0,loads=0,active=0;
  const read=async path=>{
    peak=Math.max(peak,++active);
    loads++;
    await gate.promise;
    active--;
    return avatar(path);
  };
  p.show(book.slice(0,100),false,miss,read);
  await tick();
  assert.equal(loads,3);
  for(let n=1;n<10;n++)p.show(book.slice(n*25,n*25+25),false,miss,read);
  await tick();
  assert.equal(loads,3);
  gate.resolve();
  await tick();
  assert.equal(loads,28);
  assert.equal(peak,3);
  assert.equal(p.read(book[0]),undefined);
  assert.equal(p.read(book[249]),'thumb249');
});

test('a later contact revision or offline transition wins even when an old fetch finishes last',async()=>{
  const p=contactPortraits(),gate=Promise.withResolvers();
  const old=book[0],entry={...old,tag:'new'};
  p.show([old],false,miss,()=>gate.promise);
  await tick();
  p.show([entry],true,async()=>({tag:'new',photo:'fresh'}),miss);
  gate.resolve(await avatar('contacts/photo/0.vcf'));
  await tick();
  assert.equal(p.read(old),undefined);
  assert.equal(p.read(entry),'fresh');
  const q=contactPortraits();
  const close=q.show([old],false,miss,avatar);
  close();
  await tick();
  assert.equal(q.read(old),undefined);
  q.show([old],false,miss,async()=>({tag:'wrong',photo:'old'}));
  await tick();
  assert.equal(q.read(old),undefined);
});

test('failed reads settle, with a working set bounded by the maximum page size',async()=>{
  const p=contactPortraits();
  p.show(book.slice(0,100),false,miss,path=>path.endsWith('/0.vcf')?Promise.reject(Error('offline')):avatar(path));
  await tick();
  assert.equal(p.read(book[0]),undefined);
  assert.equal(p.read(book[99]),'thumb99');
  p.show(book.slice(100,200),false,miss,avatar);
  await tick();
  assert.equal(p.read(book[99]),undefined);
  assert.equal(p.read(book[100]),'thumb100');
});
