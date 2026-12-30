// SPDX-License-Identifier: AGPL-3.0-only
// Build a replacement from a verified offline snapshot. Never modify or activate the source.
import {DatabaseSync} from './secure-database.mjs';
import {chmodSync,mkdirSync,readFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {oidcStorageCodec} from './oidc-storage-codec.mjs';

export function stageOidcLookups(source,directory,key){
  const original=new DatabaseSync(source,{readOnly:true});
  const target=join(directory,'.unverified.sqlite');
  let output;
  try{
    original.exec('PRAGMA trusted_schema=OFF; BEGIN');
    const before=oidcStorageCodec(original,key);
    if(before.protectedIndexes)throw Error('OIDC indexes are already protected');
    const tables=original.prepare("SELECT name FROM sqlite_schema WHERE type IN ('table','view','trigger')").all();
    const columns=original.prepare('PRAGMA table_info(oidc_objects)').all().map(row=>row.name);
    if(tables.length!==1||tables[0].name!=='oidc_objects'||
       columns.join(',')!=='model,id,grant_id,uid,user_code,expires,consumed,payload')
      throw Error('Unsupported source OIDC schema');
    const expected=original.prepare('SELECT count(*) AS n FROM oidc_objects').get().n;
    if(!expected)throw Error('No encrypted OIDC rows to verify the storage key');
    mkdirSync(directory,{mode:0o700});
    output=new DatabaseSync(target);
    chmodSync(target,0o600);
    const after=oidcStorageCodec(output,key,{initialize:true});
    const rows=original.prepare('SELECT * FROM oidc_objects ORDER BY rowid');
    const insert=output.prepare('INSERT INTO oidc_objects(model,id,grant_id,uid,user_code,expires,consumed,payload) VALUES(?,?,?,?,?,?,?,?)');
    output.exec('BEGIN IMMEDIATE');
    for(const row of rows.iterate()){
      const {model,grant_id,expires,consumed}=row;
      const id=after.lookup(model,'id',row.id);
      const value=before.unpack(row);
      insert.run(model,id,grant_id,after.lookup(model,'uid',row.uid),
        after.lookup(model,'user_code',row.user_code),expires,consumed,after.encode(model,id,value));
    }
    output.exec('COMMIT');
    output.close();
    output=new DatabaseSync(target,{readOnly:true});
    const check=oidcStorageCodec(output,key);
    if(!check.protectedIndexes||output.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||
       output.prepare('SELECT count(*) AS n FROM oidc_objects').get().n!==expected)
      throw Error('OIDC store integrity validation failed');
    const get=output.prepare('SELECT * FROM oidc_objects WHERE model=? AND id=?');
    for(const row of rows.iterate()){
      const reopened=get.get(row.model,check.lookup(row.model,'id',row.id));
      if(!reopened||reopened.grant_id!==row.grant_id||reopened.expires!==row.expires||
         reopened.consumed!==row.consumed||reopened.uid!==check.lookup(row.model,'uid',row.uid)||
         reopened.user_code!==check.lookup(row.model,'user_code',row.user_code)||
         !isDeepStrictEqual(check.unpack(reopened),before.unpack(row)))
        throw Error('OIDC row validation failed');
    }
    output.close();
    output=undefined;
    renameSync(target,join(directory,'oidc.sqlite'));
    return {verified:expected};
  }finally{
    try{if(output?.isOpen)output.close();}finally{original.close();}
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  process.umask(0o077);
  const [source,directory]=process.argv.slice(2);
  if(!source||!directory)throw Error('Provide an offline database snapshot and a new private directory.');
  const config=JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8'));
  if(!/^[a-f0-9]{64}$/i.test(config.storageKey))throw Error('Invalid storage key');
  console.log(stageOidcLookups(source,directory,Buffer.from(config.storageKey,'hex')));
}
