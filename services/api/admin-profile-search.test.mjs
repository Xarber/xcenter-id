// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {adminProfileSearch} from './admin-profile-search.mjs';
import {profileEnvelope,readProfileEnvelope} from './account-metadata.mjs';

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE identity_profiles(owner TEXT PRIMARY KEY, username TEXT UNIQUE, given_name TEXT NOT NULL, surname TEXT);
    CREATE TABLE account_restrictions(owner TEXT PRIMARY KEY,status TEXT);`);
  const key=Buffer.alloc(32,7),opened=[];
  const add=db.prepare('INSERT INTO identity_profiles VALUES(?,?,?,?)');
  function insert(owner,username,givenName,surname=''){
    add.run(owner,username,profileEnvelope(key,owner,username,{givenName,surname,ageRange:'adult',picture:'private'}),'');
  }
  for(let i=0;i<257;i++){
    const name='person'+String(i).padStart(3,'0');
    insert(name,name,'Test',i===128?'König':'Example');
  }
  const search=adminProfileSearch(db,row=>{
    opened.push(row.owner);
    return readProfileEnvelope(key,row.owner,row.username,row.givenName)??row;
  });
  return {db,add,insert,opened,search};
}

test('broad handle hits open only the requested page, clamp and never include private profile fields',async t=>{
  const {db,search,opened}=fixture(t);
  db.exec("INSERT INTO account_restrictions VALUES('person001','deleted'),('person010','locked')");
  const page=await search('@person',()=>false,1,10);
  assert.equal(page.total,256);
  assert.deepEqual(opened,page.items.map(r=>r.id));
  assert.equal(opened.length,10);
  assert.equal(page.items[1].username,'person002');
  assert.deepEqual(page.items.at(-1),{id:'person010',title:'Test Example',description:'@person010',username:'person010'});
  opened.length=0;
  const last=await search('person',()=>false,Number.MAX_SAFE_INTEGER,25);
  assert.equal(last.page,11);
  assert.equal(last.items.length,6);
  assert.equal(opened.length,6);
  assert.equal(last.items.at(-1).username,'person256');
});

test('display names, legacy name fields, partial usernames and literal punctuation still participate in the same order',async t=>{
  const {add,search,insert}=fixture(t);
  add.run('a','annies','KÖNIG','Health');
  insert('z','zoe','Person128','Studio');
  insert('y','yellow','','');
  insert('x','x.dot-1_2','Team','Öffice');
  const get=async q=>(await search(q,()=>false,1,10)).items.map(item=>item.title);
  assert.deepEqual(await get('könig'),['KÖNIG Health','Test König']);
  assert.deepEqual(await get('person128'),['Test König','Person128 Studio']);
  assert.deepEqual(await get('m öff'),['Team Öffice']);
  assert.deepEqual(await get('dot-1_2'),['Team Öffice']);
  assert.deepEqual(await get('ell'),['@yellow']);
  assert.deepEqual(await get('%_'),[]);
});

test('admin access loss or a reassigned handle during the scan cannot disclose a new owner',async t=>{
  const {db,search,insert,opened}=fixture(t);
  const stopped=await search('person',()=>true,1,10);
  assert.deepEqual(stopped.items,[]);
  assert.equal(opened.length,0);
  let changed=false;
  const page=await search('person',()=>{
    if(!changed){
      changed=true;
      db.exec("DELETE FROM identity_profiles WHERE username='person000'; INSERT INTO account_restrictions VALUES('person001','deleted')");
      insert('other','person000','Other','Name');
    }
    return false;
  },1,10);
  assert.equal(changed,true);
  assert.deepEqual(page.items.map(row=>row.username),Array.from({length:8},(_,i)=>'person00'+(i+2)));
  assert.equal(opened.includes('other'),false);
});

test('time slices resume at the next handle without missing or double-counting rows',async t=>{
  const {search,opened}=fixture(t);
  let tick=0,checks=0;
  t.mock.method(performance,'now',()=>tick+=5);
  const hits=await search('person',()=>{checks++;return false;},6,50);
  assert.equal(hits.total,257);
  assert.equal(hits.page,6);
  assert.deepEqual(hits.items.map(item=>item.id),Array.from({length:7},(_,i)=>'person'+(250+i)));
  assert.equal(opened.length,7);
  assert.ok(checks>=32+7);
});
