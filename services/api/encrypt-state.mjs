// SPDX-License-Identifier: AGPL-3.0-only
// Operator-only. Input is a trusted, stopped or independently verified legacy
// snapshot on a read-only mount. No production service imports this module.
import {createRequire} from 'node:module';
import {chmodSync,closeSync,constants,lstatSync,mkdirSync,openSync,readdirSync,realpathSync,renameSync,statfsSync} from 'node:fs';
import {basename,dirname,join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {copySnapshot} from './copy-snapshot.mjs';
import {DatabaseSync,storageKey,verifyEncryptedDatabase} from './secure-database.mjs';

const require=createRequire(import.meta.url);
const check=value=>{if(!value)throw Error('Storage inventory or integrity check failed.');};
const required=['accounts','app-data','apps','mail','oidc','sample-data','user-files'].map(name=>name+'.sqlite');
const marker='.secure-folders-enabled';
export function databaseNames(directory){
  const files=readdirSync(directory).filter(name=>name.endsWith('.sqlite')).sort();
  check(required.every(name=>files.includes(name)));
  for(const name of files){
    const meta=lstatSync(join(directory,name));
    check(/^[a-z][a-z-]*\.sqlite$/.test(name)&&meta.isFile()&&meta.nlink===1&&meta.size>0);
  }
  return files;
}

export function verifyState(directory){
  const files=databaseNames(directory);
  for(const name of files)verifyEncryptedDatabase(join(directory,name),{full:true});
  return files.length;
}

export function encryptState(input,output){
  storageKey().fill(0);
  const source=realpathSync(input),parent=realpathSync(dirname(resolve(output)));
  check(parent!==source&&!parent.startsWith(source+sep));
  const destination=join(parent,basename(resolve(output)));
  check(!lstatSync(destination,{throwIfNoEntry:false}));
  const files=databaseNames(source),entries=readdirSync(source).sort();
  let bytes=0n;
  for(const name of entries){
    const info=lstatSync(join(source,name),{bigint:true});
    check(info.isFile()&&info.nlink===1n);
    // Standalone snapshots only. WAL or journal files must be folded into
    // an online SQLite backup or cleanly checkpointed before migration.
    check(files.includes(name)||name==='backup-receipt.txt'||name===marker&&info.size===0n);
    bytes+=info.size;
  }
  const space=statfsSync(parent,{bigint:true});
  check(space.bavail*space.bsize>=bytes*2n+67108864n);
  const stage=destination+'.unverified';
  mkdirSync(stage,{mode:0o700});
  const Driver=require('better-sqlite3-multiple-ciphers');
  for(const name of files){
    const original=new Driver(join(source,name),{fileMustExist:true,readonly:true});
    const path=join(stage,name);
    try{
      original.exec('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA query_only=ON; BEGIN');
      check(original.pragma('integrity_check',{simple:true})==='ok');
      const target=new DatabaseSync(path,{exclusive:true});
      try{copySnapshot(original,target);}finally{target.close();}
    }finally{original.close();}
    const unkeyed=new Driver(path,{readonly:true,fileMustExist:true});
    let rejected=false;
    try{unkeyed.prepare('SELECT count(*) FROM sqlite_schema').get();}
    catch(error){rejected=error.code==='SQLITE_NOTADB';}finally{unkeyed.close();}
    check(rejected);
  }
  check(verifyState(stage)===files.length);
  if(entries.includes(marker)){
    const path=join(stage,marker);
    closeSync(openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL,0o400));
    chmodSync(path,0o400);
  }
  check(entries.join('\n')===readdirSync(source).sort().join('\n'));
  check(!lstatSync(destination,{throwIfNoEntry:false}));
  renameSync(stage,destination);
  return files.length;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  process.umask(0o077);
  try{
    const [mode,source,target,...extra]=process.argv.slice(2);
    check(source&&!extra.length&&(mode==='verify'&&!target||mode==='encrypt'&&target));
    const count=mode==='verify'?verifyState(source):encryptState(source,target);
    console.log(JSON.stringify({verified:count,format:'xid-pages-v1'}));
  }catch(error){
    const code=typeof error?.code==='string'&&/^(?:E[A-Z_]+|SQLITE_[A-Z_]+)$/.test(error.code)?error.code:'invalid';
    console.error('Encrypted state verification failed ('+code+'). Keep the source, key and any incomplete output private.');
    process.exitCode=1;
  }
}
