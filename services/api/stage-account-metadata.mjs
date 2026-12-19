// SPDX-License-Identifier: AGPL-3.0-only
// Run against an offline snapshot. Never replace or write to the source file.
import {createDecipheriv} from 'node:crypto';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {accountMetadata} from './account-metadata.mjs';

function verifyKey(db,key){
  const row=db.prepare("SELECT owner,username,given_name FROM identity_profiles WHERE given_name LIKE 'profile-v1:%' LIMIT 1").get();
  if(!row)throw Error('An encrypted profile is required to verify the configured key.');
  const packed=Buffer.from(row.given_name.slice(11),'base64url');
  const cipher=createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
  cipher.setAAD(Buffer.from(JSON.stringify(['authnjs.profile.v1',row.owner,row.username])));
  cipher.setAuthTag(packed.subarray(12,28));
  cipher.update(packed.subarray(28));
  cipher.final();
}

export async function stageMetadata(source,directory,key){
  const original=new DatabaseSync(source,{readOnly:true});
  const target=join(directory,'accounts.sqlite');
  try{
    verifyKey(original,key);
    mkdirSync(directory,{mode:0o700});
    await backup(original,target);
  }finally{original.close();}
  const db=new DatabaseSync(target);
  const counts={passkeys:0,devices:0,events:0};
  try{
    verifyKey(db,key);
    const m=accountMetadata(key);
    db.exec('PRAGMA secure_delete=ON; BEGIN IMMEDIATE');
    for(const [kind,table,column,field,sql] of [
      ['passkey','passkeys','id','passkeys','SELECT id,owner,label FROM passkeys'],
      ['device','account_devices','hash','devices','SELECT hash AS id,owner,label FROM account_devices JOIN account_sessions USING(hash)']
    ]){
      const update=db.prepare('UPDATE '+table+' SET label=? WHERE '+column+'=?');
      for(const row of db.prepare(sql).iterate()){
        const binding=[kind,row.owner,row.id];
        const plain=m.readLabel(...binding,row.label);
        if(plain!==row.label)continue;
        const sealed=m.label(...binding,plain);
        if(m.readLabel(...binding,sealed)!==plain)throw Error('Label validation failed.');
        update.run(sealed,row.id);
        counts[field]++;
      }
    }
    const save=db.prepare('UPDATE account_activity SET subject=?,detail=? WHERE id=?');
    for(const row of db.prepare('SELECT * FROM account_activity').iterate()){
      const {owner,kind,created}=row;
      const decoded=m.readActivity(owner,row);
      if(m.sealedActivity(row))continue;
      const [subject,detail]=m.activity(owner,kind,created,decoded.subject,decoded.detail);
      const back=m.readActivity(owner,{...row,subject,detail});
      if(JSON.stringify(back)!==JSON.stringify(decoded))throw Error('Activity validation failed.');
      save.run(subject,detail,row.id);
      counts.events++;
    }
    if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Inconsistent account references.');
    db.exec('COMMIT; VACUUM');
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Integrity check failed.');
    return counts;
  }finally{db.close();}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  process.umask(0o077);
  const [source,directory]=process.argv.slice(2);
  if(!source||!directory)throw Error('Provide an offline database snapshot and a new private directory.');
  const {profileKey}=JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8'));
  console.log(await stageMetadata(source,directory,Buffer.from(profileKey,'hex')));
}
