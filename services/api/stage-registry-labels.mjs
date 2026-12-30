// SPDX-License-Identifier: AGPL-3.0-only
// Operate only on a stopped, verified snapshot and a new private destination.
// The old service must never open the replacement before a compatible rollback exists.
import {DatabaseSync,backup} from './secure-database.mjs';
import {chmodSync,mkdirSync,readFileSync,renameSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {configuredProfileKey,readProfileEnvelope} from './account-metadata.mjs';
import {registryGroupTriggers} from './sign-in-groups.mjs';
import {createRegistryGuard,registryCipher,registryColumns,registryLabels} from './registry-labels.mjs';

function verifyKey(source,key){
  const db=new DatabaseSync(join(source,'accounts.sqlite'),{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF');
    const profile=db.prepare("SELECT owner,username,given_name FROM identity_profiles WHERE given_name LIKE 'profile-v1:%' LIMIT 1").get();
    if(!profile||!readProfileEnvelope(key,profile.owner,profile.username,profile.given_name))
      throw Error('A sealed profile is required to verify the configured key.');
  }finally{db.close();}
}

function verifySchema(db){
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY');
  // A familiar trigger name alone is insufficient. Compare the entire SQL
  // definition to the provider's canonical trigger before any write.
  if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='view' OR name='registry_label_format'").get()||
     db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger'").all().some(row=>!registryGroupTriggers.includes(row.sql)))
    throw Error('Unknown or already protected registry.');
  for(const [table,id,column,kind] of registryColumns){
    const columns=db.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid').all(table).map(row=>row.name);
    const rest={profile:['status'],github:[],brand:['icon']};
    if(columns.join(',')!==[id,column,...rest[kind]].join(','))throw Error('Unsupported registry schema.');
  }
  if(db.prepare('SELECT 1 FROM client_brand b LEFT JOIN clients c USING(id) WHERE c.developer IS NULL').get())
    throw Error('Missing developer for app brand.');
}
function check(db){
  if(db.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())
    throw Error('Developer registry integrity check failed.');
}

const select=([table,id,column,kind])=>'SELECT a.'+id+' AS id,a.'+column+' AS label,'+
  (kind==='brand'?'c.developer':'a.owner')+' AS owner FROM '+table+' a'+
  (kind==='brand'?' JOIN clients c ON c.id=a.id':'')+' ORDER BY a.'+id;

export async function stageRegistryLabels(source,directory,key){
  verifyKey(source,key);
  const cipher=registryCipher(key);
  const original=new DatabaseSync(join(source,'apps.sqlite'),{readOnly:true});
  const target=join(directory,'.unverified.sqlite');
  const counts={};
  let copy;
  try{
    verifySchema(original);
    check(original);
    const groups=db=>db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='signin_groups'").get()
      ?db.prepare('SELECT * FROM signin_groups ORDER BY id').all().map(row=>[row.id,row.developer,row.version,cipher.open('sign-in-group',row.developer,row.id,row.label)])
      :[];
    const originalGroups=groups(original);
    mkdirSync(directory,{mode:0o700});
    await backup(original,target);
    chmodSync(target,0o600);
    copy=new DatabaseSync(target);
    verifySchema(copy);
    copy.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; BEGIN IMMEDIATE; DROP INDEX IF EXISTS developer_profiles_name');
    for(const entry of registryColumns){
      const [table,id,column,kind]=entry;
      copy.exec('ALTER TABLE '+table+' RENAME COLUMN '+column+' TO sealed_'+column);
      const put=copy.prepare('UPDATE '+table+' SET sealed_'+column+'=? WHERE '+id+'=? AND sealed_'+column+'=?');
      let n=0;
      for(const row of original.prepare(select(entry)).iterate()){
        const sealed=cipher.seal(kind,row.owner,row.id,row.label);
        if(put.run(sealed,row.id,row.label).changes!==1)throw Error('Source changed during staging.');
        n++;
      }
      counts[kind]=n;
    }
    createRegistryGuard(copy,cipher);
    copy.exec('COMMIT; VACUUM');
    check(copy);
    copy.close();
    copy=new DatabaseSync(target,{readOnly:true});
    if(JSON.stringify(groups(copy))!==JSON.stringify(originalGroups))throw Error('Sign-in group labels did not round-trip.');
    const labels=registryLabels(copy,key);
    if(!labels.sealed)throw Error('Protected registry is missing its marker.');
    // Read every field from the final file through the normal SQL functions.
    for(const entry of registryColumns){
      const [table,id,,kind]=entry;
      const statement=kind==='brand'?' FROM client_brand b JOIN clients c ON c.id=b.id WHERE b.id=?':
        ' FROM '+table+(kind==='profile'?' d':' g')+' WHERE '+id+'=?';
      const get=copy.prepare('SELECT '+(kind==='profile'?labels.name:labels[kind])+' AS label'+statement);
      let verified=0;
      for(const row of original.prepare(select(entry)).iterate()){
        if(get.get(row.id)?.label!==row.label)throw Error('Developer label did not round-trip.');
        verified++;
      }
      if(verified!==counts[kind]||copy.prepare('SELECT count(*) n FROM '+table).get().n!==verified)
        throw Error('Developer label count changed.');
    }
  }finally{copy?.close();original.close();}
  renameSync(target,join(directory,'apps.sqlite'));
  return counts;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [source,directory,...extra]=process.argv.slice(2);
  if(!source||!directory||extra.length)throw Error('Provide a snapshot folder and a new private destination.');
  const key=configuredProfileKey(JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8')));
  console.log(await stageRegistryLabels(source,directory,key));
}
