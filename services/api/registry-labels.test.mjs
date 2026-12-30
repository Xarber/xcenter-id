// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from './fixtures/database.mjs';
import {profileEnvelope} from './account-metadata.mjs';
import {openRegistry} from './registry.mjs';
import {stageRegistryLabels} from './stage-registry-labels.mjs';

const key=randomBytes(32);
const owner='fixture',name='Private Atlas Creator',other='Private Lantern Creator';
const github='https://github.com/xid-example-identity',brand='Company before rename';
const info={name:'Map',description:'Route notes',repository:'https://example.test/src',callbacks:['https://example.test/callback'],icon:null};
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'xid-registry-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const db=new DatabaseSync(join(root,'accounts.sqlite'));
  db.exec('CREATE TABLE identity_profiles(owner,username,given_name)');
  db.prepare('INSERT INTO identity_profiles VALUES(?,?,?)').run(owner,owner,profileEnvelope(key,owner,owner,{sample:true}));
  db.close();
  const destination=join(root,'new');
  return {root,source:join(root,'apps.sqlite'),destination,output:join(destination,'apps.sqlite')};
}
function seed(registry){
  const {id}=registry.submit(owner,info.name,info.callbacks[0],{developerName:brand,icon:'synthetic'},false,info);
  assert.ok(registry.approve(id,'maps'));
  assert.equal(registry.brand('maps').developerName,brand);
  assert.equal(registry.saveDeveloper(owner,name,true,github).status,'requested');
  assert.ok(registry.verifyDeveloper(owner,true));
  assert.equal(registry.brand('maps').developerName,name);
  assert.equal(registry.list(owner)[0].developerName,brand);
  return id;
}
const search=(r,q='private',stop=()=>false)=>Array.fromAsync(r.searchAdminDevelopers(q,id=>id,stop));
function ensureHidden(path){
  const data=readFileSync(path);
  for(const label of [name,github,brand,other])assert.ok(!data.includes(label),'developer label present in file');
}
test('keyed registries retain live branding, review, administration and removal behavior',async t=>{
  const {source}=fixture(t);
  const registry=openRegistry(source,key);
  const id=seed(registry);
  try{
    assert.equal(registry.administration().apps[0].developerName,name);
    assert.equal(registry.administration().developers[0].githubProfile,github);
    assert.equal(registry.managed(owner)[0].developerName,brand);
    assert.equal((await search(registry,'xid-example'))[0].title,name);
    assert.equal((await Array.fromAsync(registry.searchAdminApps('atlas',id=>id,()=>false)))[0].description,name);
    assert.equal(registry.saveDeveloper(owner,name,false).status,'verified');
    assert.equal(registry.saveDeveloper(owner,other,false).status,'unverified');
    assert.equal(registry.brand('maps').developerName,other);
    assert.ok(registry.updateBrand(owner,id,{developerName:'Changed',icon:null}));
    registry.saveApp(owner,id,{...info,description:'Map notes'});
    assert.equal(registry.list(owner)[0].developerName,'Changed');
    assert.equal(registry.developer(owner).githubProfile,github);
  }finally{registry.close();}
  ensureHidden(source);
  assert.throws(()=>openRegistry(source));
  assert.throws(()=>openRegistry(source,randomBytes(32)));
  const next=openRegistry(source,key);
  try{
    assert.equal(next.developer(owner).name,other);
    next.removeAccount(owner);
    assert.equal(next.developer(owner).name,'');
    assert.equal(next.brand('maps'),undefined);
  }finally{next.close();}
});
test('migration verifies the source key, every label, IDs and binary display order without changing the source',async t=>{
  const {root,source,destination,output}=fixture(t);
  const original=openRegistry(source);
  let before,admin;
  try{
    seed(original);
    for(let i=0;i<320;i++)original.saveDeveloper('u'+i,['Alice','Private A','Private 한','private B','Private A'][i%5],false);
    original.submit('unlisted','Legacy',info.callbacks[0],{developerName:other,icon:null});
    before=await search(original);
    admin=original.administration();
  }finally{original.close();}
  const plain=readFileSync(source);
  await assert.rejects(stageRegistryLabels(root,destination,randomBytes(32)));
  assert.ok(!existsSync(output));
  assert.deepEqual(await stageRegistryLabels(root,destination,key),{profile:321,github:321,brand:2});
  assert.equal(statSync(output).mode&0o777,0o600);
  assert.deepEqual(readFileSync(source),plain);
  ensureHidden(output);
  await assert.rejects(stageRegistryLabels(root,destination,key));
  const next=openRegistry(output,key);
  try{
    assert.deepEqual(await search(next),before);
    assert.equal((await search(next,'private',()=>true)).length,0);
    assert.deepEqual(next.administration(),admin);
    assert.equal(next.developer(owner).name,name);
    assert.equal(next.brand('maps').developerName,name);
    assert.equal(next.list(owner)[0].developerName,brand);
    assert.equal(next.saveDeveloper(owner,name,false,github).status,'verified');
    assert.equal(next.saveDeveloper(owner,name,false,'').status,'unverified');
  }finally{next.close();}
});
test('sealed labels fail closed on row substitution, plaintext downgrade or a missing key marker',t=>{
  const {source}=fixture(t);
  const registry=openRegistry(source,key);
  const db=new DatabaseSync(source);
  try{
    seed(registry);
    registry.saveDeveloper('second',other,false,github);
    db.exec("UPDATE developer_github_profiles SET sealed_url=(SELECT sealed_url FROM developer_github_profiles WHERE owner='second') WHERE owner='fixture'");
    assert.throws(()=>registry.developer(owner));
    db.exec("UPDATE developer_profiles SET sealed_name='Forged name' WHERE owner='second'");
    assert.throws(()=>registry.developer('second'));
    db.exec("UPDATE clients SET developer='outsider' WHERE client='maps'");
    assert.throws(()=>registry.brand('maps'));
    db.exec('DROP TABLE registry_label_format');
  }finally{db.close();registry.close();}
  assert.throws(()=>openRegistry(source,key),/Unknown/);
  assert.throws(()=>openRegistry(source),/Unknown/);
});
test('existing registries keep their old format on ordinary startup and damaged sources never publish',async t=>{
  const {root,source,destination,output}=fixture(t);
  openRegistry(source).close();
  const registry=openRegistry(source,key);
  try{seed(registry);}finally{registry.close();}
  assert.equal(readFileSync(source).includes(brand),false);
  const db=new DatabaseSync(source);
  db.exec('DELETE FROM clients');
  db.close();
  await assert.rejects(stageRegistryLabels(root,destination,key),/Missing developer/);
  assert.ok(!existsSync(output));
});
test('an interrupted conversion never replaces the source or a previously published output',async t=>{
  const {root,source,destination,output}=fixture(t);
  const registry=openRegistry(source);
  try{seed(registry);}finally{registry.close();}
  const db=new DatabaseSync(source);
  db.prepare('INSERT INTO developer_profiles VALUES(?,?,?)').run('',name,'unverified');
  db.close();
  const before=readFileSync(source);
  await assert.rejects(stageRegistryLabels(root,destination,key),/binding/);
  assert.deepEqual(readFileSync(source),before);
  assert.ok(!existsSync(output));
});

test('legacy staging preserves encrypted group labels and rejects a substituted trigger',async t=>{
  const {root,source,destination,output}=fixture(t);
  openRegistry(source).close();
  const registry=openRegistry(source,key);
  const title='Private travel suite';
  try{
    const id=seed(registry);
    assert.ok(registry.signInGroups.change(owner,{action:'save',name:title,apps:[id]}));
  }finally{registry.close();}
  assert.ok(!readFileSync(source).includes(title));
  await stageRegistryLabels(root,destination,key);
  assert.ok(!readFileSync(output).includes(title));
  const result=openRegistry(output,key);
  try{assert.equal(result.signInGroups.group('maps',owner).name,title);}
  finally{result.close();}
  const db=new DatabaseSync(source);
  db.exec('DROP TRIGGER signin_client_removed; CREATE TRIGGER signin_client_removed AFTER DELETE ON clients BEGIN SELECT 1; END');
  db.close();
  await assert.rejects(stageRegistryLabels(root,join(root,'second'),key),/Unknown/);
  assert.ok(!existsSync(join(root,'second','apps.sqlite')));
});
