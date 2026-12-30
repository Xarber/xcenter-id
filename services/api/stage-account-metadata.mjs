// SPDX-License-Identifier: AGPL-3.0-only
import {mutationPages} from './mutation-pages.mjs';
// Run against an offline snapshot. Never replace or write to the source file.
import {DatabaseSync,backup} from './secure-database.mjs';
import {mkdirSync,readFileSync,renameSync,chmodSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {emailDirectoryKey,stageEmailDirectory} from './email-directory.mjs';
import {hostedDavKey,stageDavResources} from './dav-resources.mjs';
import {accountMetadata,configuredProfileKey,profileEnvelope,readProfileEnvelope} from './account-metadata.mjs';
import {stageUsernameRequests} from './username-requests.mjs';

function verifyKey(db,key){
  const row=db.prepare("SELECT owner,username,given_name FROM identity_profiles WHERE given_name LIKE 'profile-v1:%' LIMIT 1").get();
  if(!row||!readProfileEnvelope(key,row.owner,row.username,row.given_name))
    throw Error('An encrypted profile is required to verify the configured key.');
}

export async function stageMetadata(source,directory,key,{sealDavNames=false,sealDavTags=false,directoryKey,sealUsernameRequests=false}={}){
  const m=accountMetadata(key);
  const original=new DatabaseSync(source,{readOnly:true});
  // A failed migration must never appear under the name used by the API.
  const target=join(directory,'.unverified.sqlite');
  try{
    verifyKey(original,key);
    mkdirSync(directory,{mode:0o700});
    await backup(original,target);
  }finally{original.close();}
  chmodSync(target,0o600);
  const db=new DatabaseSync(target);
  const counts={profiles:0,passkeys:0,devices:0,clients:0,apps:0,events:0};
  try{
    verifyKey(db,key);
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; BEGIN IMMEDIATE');
    const saveProfile=db.prepare("UPDATE identity_profiles SET given_name=?,surname='',age_range='' WHERE owner=?");
    for(const row of mutationPages(db,'* FROM identity_profiles','identity_profiles')){
      const {owner,username,given_name:givenName,surname,age_range:ageRange}=row;
      if(readProfileEnvelope(key,owner,username,givenName)){
        if(surname||ageRange)throw Error('Ambiguous encrypted profile. Review the offline copy.');
        continue;
      }
      const fields={givenName,surname,ageRange};
      const sealed=profileEnvelope(key,owner,username,fields);
      if(JSON.stringify(readProfileEnvelope(key,owner,username,sealed))!==JSON.stringify(fields))
        throw Error('Profile validation failed.');
      saveProfile.run(sealed,owner);
      counts.profiles++;
    }
    for(const [kind,table,column,field,sql] of [
      ['passkey','passkeys','id','passkeys','SELECT id,owner,label FROM passkeys'],
      ['device','account_devices','hash','devices','SELECT hash AS id,owner,label FROM account_devices JOIN account_sessions USING(hash)'],
      ['internet-account','mail_credentials','id','clients','SELECT id,owner,label FROM mail_credentials'],
      ['connected-app','connected_apps','client','apps','SELECT client AS id,owner,label FROM connected_apps']
    ]){
      if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))continue;
      const owned=table==='connected_apps';
      const update=db.prepare('UPDATE '+table+' SET label=? WHERE '+column+'=?'+(owned?' AND owner=?':''));
      for(const row of mutationPages(db,sql.slice(7),table)){
        const binding=[kind,row.owner,row.id];
        const plain=m.readLabel(...binding,row.label);
        if(plain!==row.label)continue;
        const sealed=m.label(...binding,plain);
        if(m.readLabel(...binding,sealed)!==plain)throw Error('Label validation failed.');
        if(update.run(sealed,row.id,...(owned?[row.owner]:[])).changes!==1)throw Error('Unexpected label count.');
        counts[field]++;
      }
    }
    const save=db.prepare('UPDATE account_activity SET subject=?,detail=? WHERE id=?');
    for(const row of mutationPages(db,'* FROM account_activity','account_activity')){
      const {owner,kind,created}=row;
      const decoded=m.readActivity(owner,row);
      if(m.sealedActivity(row))continue;
      const [subject,detail]=m.activity(owner,kind,created,decoded.subject,decoded.detail);
      const back=m.readActivity(owner,{...row,subject,detail});
      if(JSON.stringify(back)!==JSON.stringify(decoded))throw Error('Activity validation failed.');
      save.run(subject,detail,row.id);
      counts.events++;
    }
    if(sealUsernameRequests)counts.usernameRequests=stageUsernameRequests(db,m);
    if(sealDavNames||sealDavTags){
      const {names,tags}=stageDavResources(db,hostedDavKey(key),{sealTags:sealDavTags});
      counts.davNames=names;
      if(sealDavTags)counts.davTags=tags;
    }
    if(directoryKey)counts.emailAddresses=stageEmailDirectory(db,directoryKey);
    if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Inconsistent account references.');
    db.exec('COMMIT; VACUUM');
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Integrity check failed.');
  }finally{db.close();}
  renameSync(target,join(directory,'accounts.sqlite'));
  return counts;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  process.umask(0o077);
  const [source,directory,...options]=process.argv.slice(2);
  const allowed=['--seal-dav-names','--seal-dav-tags','--seal-email-addresses','--seal-username-requests'];
  if(new Set(options).size!==options.length||options.some(option=>!allowed.includes(option)))throw Error('Unsupported staging options.');
  if(!source||!directory)throw Error('Provide an offline database snapshot and a new private directory.');
  const configuration=JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8'));
  const sealDavNames=options.includes('--seal-dav-names');
  const sealDavTags=options.includes('--seal-dav-tags');
  const directoryKey=options.includes('--seal-email-addresses')?emailDirectoryKey(JSON.parse(readFileSync(process.env.AUTHNJS_MAIL_CONFIG,'utf8'))):undefined;
  if(options.includes('--seal-email-addresses')&&!directoryKey)throw Error('Missing mail configuration.');
  const sealUsernameRequests=options.includes('--seal-username-requests');
  console.log(await stageMetadata(source,directory,configuredProfileKey(configuration),{sealDavNames,sealDavTags,directoryKey,sealUsernameRequests}));
}
