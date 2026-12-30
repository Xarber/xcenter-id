// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {davResources,stageDavNames,stageDavResources} from './dav-resources.mjs';

const key=randomBytes(32);
function legacy(db){
  db.exec('CREATE TABLE hosted_dav_objects(owner TEXT NOT NULL,kind TEXT NOT NULL,name TEXT NOT NULL,encrypted BLOB NOT NULL,tag TEXT NOT NULL,size INTEGER NOT NULL,modified INTEGER NOT NULL,PRIMARY KEY(owner,kind,name)) STRICT');
  return davResources(db,key);
}
function save(store,name,owner='a',body='synthetic'){
  const kind=name.endsWith('.ics')?'calendar':'contacts';
  store.put.run(owner,kind,name,store.encrypt(owner,kind,name,body),'"one"',Buffer.byteLength(body),42);
}
function store(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  return db;
}

test('staged validators stay opaque on disk and consistent across listings, reports and individual reads',t=>{
  const db=store(t),rows=legacy(db);
  const body='synthetic ü'.repeat(500);
  const tag='"'+createHash('sha256').update(body).digest('hex')+'"';
  const random='"'+randomBytes(32).toString('hex')+'"';
  const resources=[['a','contacts','one.vcf'],['a','contacts','two.vcf'],['b','contacts','one.vcf'],['a','calendar','one.ics']];
  for(const path of resources)rows.put.run(...path,rows.encrypt(...path,body),tag,Buffer.byteLength(body),42);
  const extra=['a','contacts','random.vcf'];
  rows.put.run(...extra,rows.encrypt(...extra,body),random,Buffer.byteLength(body),44);
  db.exec('BEGIN');
  assert.deepEqual(stageDavResources(db,key,{sealTags:true}),{names:5,tags:4});
  assert.deepEqual(stageDavResources(db,key,{sealTags:true}),{names:0,tags:0});
  db.exec('COMMIT');
  const raw=db.prepare('SELECT rowid,tag,modified FROM hosted_dav_objects ORDER BY rowid').all();
  assert.equal(new Set(raw.map(row=>row.tag)).size,5);
  assert.equal(raw.at(-1).tag,random);
  assert.ok(!raw.some(row=>row.tag===tag));
  const next=davResources(db,key);
  const expected=[tag,random,tag];
  for(const path of resources){
    assert.equal(next.item.get(...path).tag,tag);
    assert.equal(next.metadata.get(...path).tag,tag);
  }
  const list=()=>[...next.list.iterate('a','contacts','')].map(row=>row.tag);
  assert.deepEqual(list(),expected);
  assert.deepEqual(list(),expected);
  assert.deepEqual([...next.objects.iterate('a','contacts')].map(row=>row.tag),expected);
  assert.deepEqual(next.summaries('a','contacts','').rows.map(row=>row.tag).sort(),[...expected].sort());
  for(const invalid of [raw[1].tag,raw[2].tag,raw[3].tag,raw[0].tag+'=']){
    db.exec('BEGIN');
    db.prepare('UPDATE hosted_dav_objects SET tag=? WHERE rowid=?').run(invalid,raw[0].rowid);
    assert.throws(list);
    assert.throws(()=>next.metadata.get(...resources[0]));
    assert.throws(()=>stageDavResources(db,key,{sealTags:true}));
    db.exec('ROLLBACK');
  }
  next.clear();
});

test('fresh resource names are opaque, account-scoped, authenticated and usable for direct reads and reports',t=>{
  const db=store(t),rows=davResources(db,key);
  const title='Private-Contact.vcf';
  save(rows,title,'a','long'.repeat(800));
  save(rows,title,'b');
  save(rows,'A.vcf');
  save(rows,'Calendar.ics');
  const raw=db.prepare('SELECT * FROM hosted_dav_objects').all();
  assert.equal(new Set(raw.map(r=>r.name)).size,4);
  for(const entry of raw){
    assert.match(entry.name,/^![A-Za-z0-9_-]{43}$/);
    for(const field of ['resource_label','encrypted'])assert.ok(!Buffer.from(entry[field]).includes(title));
  }
  assert.equal(rows.decrypt(rows.item.get('a','contacts',title)),'long'.repeat(800));
  assert.equal(rows.metadata.get('c','contacts',title),undefined);
  assert.equal(rows.metadata.get('a','contacts',title).tag,'"one"');
  assert.equal(rows.metadata.get('a','contacts',title).encrypted,undefined);
  assert.equal(rows.metadata.get('a','calendar',title),undefined);
  assert.equal(rows.item.get('a','contacts',raw[0].name),undefined);
  const inventory=()=>[...rows.list.iterate('a','contacts','')].map(e=>e.name);
  const scan=()=>[...rows.objects.iterate('a','contacts')].map(e=>[e.name,rows.decrypt(e)]);
  assert.deepEqual(inventory(),['A.vcf',title]);
  assert.deepEqual(scan(),[['A.vcf','synthetic'],[title,'long'.repeat(800)]]);
  assert.deepEqual([...rows.list.iterate('a','contacts','A.vcf')].map(e=>e.name),[title]);
  // Another process (or an offline edit) cannot launder a copied label through a warm cache.
  db.exec('BEGIN');
  db.prepare('UPDATE hosted_dav_objects SET resource_label=? WHERE name=?').run(raw[1].resource_label,raw[0].name);
  assert.throws(inventory);
  assert.throws(scan);
  db.exec('ROLLBACK');
  assert.deepEqual(inventory(),['A.vcf',title]);
  save(rows,title,'a','updated');
  assert.equal(scan()[1][1],'updated');
  rows.remove.run('a','contacts',title);
  assert.deepEqual(inventory(),['A.vcf']);
  rows.purge.run('a');
  assert.deepEqual(inventory(),[]);
  assert.equal(rows.decrypt(rows.item.get('b','contacts',title)),'synthetic');
});

test('legacy DAV staging checks every body across pages, keeps validators and cursors and fails closed',t=>{
  const db=store(t),original=legacy(db);
  for(let i=0;i<257;i++)save(original,'file'+i+'.vcf','owner',String(i));
  const names=r=>[...r.list.iterate('owner','contacts','file10.vcf')].map(e=>e.name);
  const expected=names(original);
  assert.throws(()=>stageDavNames(db,key));
  db.exec('BEGIN');
  assert.throws(()=>stageDavNames(db,randomBytes(32)));
  db.exec('ROLLBACK');
  assert.deepEqual(names(original),expected);
  db.exec('BEGIN');
  assert.equal(stageDavNames(db,key),257);
  assert.equal(stageDavNames(db,key),0);
  db.exec('COMMIT');
  const next=davResources(db,key);
  assert.deepEqual(names(next),expected);
  const row=next.item.get('owner','contacts','file1.vcf');
  assert.equal(next.decrypt(row),'1');
  assert.equal(row.tag,'"one"');
  assert.equal(row.modified,42);
  assert.equal(db.prepare("SELECT count(*) n FROM hosted_dav_objects WHERE name LIKE 'file%'").get().n,0);
  db.exec('BEGIN; UPDATE hosted_dav_objects SET resource_label=zeroblob(91) WHERE rowid=211');
  assert.throws(()=>stageDavNames(db,key));
  db.exec('ROLLBACK');
  assert.deepEqual(names(next),expected);
});
