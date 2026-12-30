// SPDX-License-Identifier: AGPL-3.0-only
// Keep the app directory's display labels distinct from names on the sign-in
// account. A fresh keyed store uses sealed_* columns. Existing registries are
// upgraded only on an isolated copy with stage-registry-labels.mjs.
import {DatabaseSync} from './secure-database.mjs';
import {hkdfSync} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';
import {nextSearchBatch} from './admin-search.mjs';

export const registryColumns=[
  ['developer_profiles','owner','name','profile'],
  ['developer_github_profiles','owner','url','github'],
  ['client_brand','id','developer_name','brand'],
];
export function registryCipher(profileKey){
  if(!(profileKey instanceof Uint8Array)||profileKey.byteLength!==32)
    throw Error('A valid profile key is required to open protected developer labels.');
  const codec=accountMetadata(Buffer.from(hkdfSync('sha256',profileKey,'','xcenter.registry.labels.v1',32)));
  function seal(field,owner,id,value){
    if(typeof value!=='string'||!owner||!id)throw Error('Missing developer binding.');
    return codec.label('registry-'+field,owner,id,value);
  }
  function open(field,owner,id,value){
    if(!codec.sealedLabel(value)||!owner||!id)throw Error('Invalid protected developer label.');
    const text=codec.readLabel('registry-'+field,owner,id,value);
    if(typeof text!=='string')throw Error('Invalid protected developer label.');
    return text;
  }
  return {seal,open};
}

const table=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name=? AND type='table'").get(name);
export function createRegistryGuard(db,cipher){
  db.exec('CREATE TABLE registry_label_format(version INTEGER PRIMARY KEY CHECK(version=1),proof TEXT NOT NULL) STRICT');
  db.prepare('INSERT INTO registry_label_format VALUES(1,?)').run(cipher.seal('guard','registry','v1','developer-labels'));
}
export function registryLabels(db,profileKey){
  db.exec('PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY');
  if(profileKey&&!table(db,'clients')&&!table(db,'registry_label_format')){
    db.exec('BEGIN IMMEDIATE');
    try{
      if(!table(db,'clients')&&!table(db,'registry_label_format')){
        if(registryColumns.some(([name])=>table(db,name)))throw Error('Incomplete developer registry.');
        createRegistryGuard(db,registryCipher(profileKey));
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const sealed=table(db,'registry_label_format');
  const field=name=>sealed?'sealed_'+name:name;
  for(const [name,,column] of registryColumns){
    if(table(db,name)&&!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(name,field(column)))
      throw Error('Unknown developer registry format.');
  }
  const cipher=sealed?registryCipher(profileKey):null;
  if(sealed){
    const proof=db.prepare('SELECT proof FROM registry_label_format WHERE version=1').get()?.proof;
    if(cipher.open('guard','registry','v1',proof)!=='developer-labels')throw Error('Invalid registry key.');
    // Direct-only functions keep decrypted values out of persisted indexes,
    // triggers, generated columns and views. Nulls occur in outer joins.
    db.function('xid_label',{directOnly:true,deterministic:true},(kind,owner,id,value)=>
      value===null?null:cipher.open(kind,owner,id,value));
  }
  const read=(kind,owner,id,name)=>sealed?"xid_label('"+kind+"',"+owner+','+id+','+name+')':name;
  return {sealed,field,
    name:read('profile','d.owner','d.owner','d.'+field('name')),
    github:read('github','g.owner','g.owner','g.'+field('url')),
    brand:read('brand','c.developer','b.id','b.'+field('developer_name')),
    seal:(kind,owner,id,value)=>sealed?cipher.seal(kind,owner,id,value):value,
  };
}

// A ciphertext index cannot reproduce the old binary display order. Scan by
// owner with bounded batches. Only matching profiles enter this disposable
// memory index. Never write opened names to a persistent SQLite sort file.
export async function* orderedProfiles(scan,match,aborted){
  const memory=new DatabaseSync(':memory:');
  try{
    memory.exec(`PRAGMA temp_store=MEMORY;
      CREATE TABLE hits(name TEXT NOT NULL, owner TEXT NOT NULL, PRIMARY KEY(name,owner)) STRICT, WITHOUT ROWID`);
    const add=memory.prepare('INSERT INTO hits VALUES(?,?)');
    let after='';
    for(;;){
      const rows=scan.all(after);
      for(const row of rows)if(match(row))add.run(row.name,row.owner);
      if(rows.length<128)break;
      after=rows.at(-1).owner;
      if(!await nextSearchBatch(aborted))return;
    }
    const page=memory.prepare('SELECT name,owner FROM hits WHERE (name,owner)>(?,?) ORDER BY name,owner LIMIT 128');
    let next={name:'',owner:''};
    for(;;){
      const rows=page.all(next.name,next.owner);
      if(rows.length)yield rows;
      if(rows.length<128||!await nextSearchBatch(aborted))return;
      next=rows.at(-1);
    }
  }finally{memory.close();}
}
