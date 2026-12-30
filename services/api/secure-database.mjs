// SPDX-License-Identifier: AGPL-3.0-only
// Application-managed page encryption for every persistent X-Center store.
// The only unkeyed production database is the private, in-memory search index.
import {copySnapshot} from './copy-snapshot.mjs';
import {createRequire} from 'node:module';
import {hkdfSync} from 'node:crypto';
import {constants,openSync,closeSync,readFileSync,fstatSync,lstatSync} from 'node:fs';
import {isAbsolute} from 'node:path';

const require=createRequire(import.meta.url);
const handles=new WeakMap();
export function storageKey(){
  const path=process.env.XID_STORAGE_KEY_FILE??'/config/xid-storage.key';
  if(!isAbsolute(path))throw Error('Use an absolute storage key location.');
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const info=fstatSync(fd);
    if(!info.isFile()||info.size!==32||(info.mode&0o077)!==0||info.nlink!==1)
      throw Error('Storage key must be a private, 32-byte regular file.');
    const key=readFileSync(fd);
    if(key.length!==32||key.every(byte=>byte===0))throw Error('Invalid storage key.');
    return key;
  }finally{closeSync(fd);}
}

function pageSecret(){
  const root=storageKey();
  // SQLite3MC adds an independent random salt for each database.
  try{return Buffer.from(hkdfSync('sha256',root,'','xcenter.sqlite-pages.chacha20.v1',32));}
  finally{root.fill(0);}
}

function validatePath(path,readOnly,exclusive=false){
  if(typeof path!=='string'||!path||path!==path.trim()||path.includes('\0')||/^file:/i.test(path))
    throw Error('Use a regular database path.');
  const info=lstatSync(path,{throwIfNoEntry:false});
  if(info&&(exclusive||!info.isFile()||info.nlink!==1||info.size===0))throw Error('Invalid or already used database file.');
  for(const suffix of ['-journal','-wal','-shm']){
    const sidecar=lstatSync(path+suffix,{throwIfNoEntry:false});
    if(sidecar&&(!info||!sidecar.isFile()||sidecar.nlink!==1))throw Error('Invalid database journal.');
  }
  if(!info){
    if(readOnly)throw Error('Database does not exist.');
    closeSync(openSync(path,constants.O_CREAT|constants.O_EXCL|constants.O_RDWR|constants.O_NOFOLLOW,0o600));
  }
}

function open(path,readOnly,key,exclusive){
  const Driver=require('better-sqlite3-multiple-ciphers');
  if(key)validatePath(path,readOnly,exclusive);
  const db=new Driver(path,{readonly:readOnly,fileMustExist:!!key,timeout:3000});
  try{
    if(key){
      if(db.pragma("cipher='chacha20'",{simple:true})!=='chacha20'||db.key(key)!==0)
        throw Error('Database encryption unavailable.');
      // Force authentication before any schema change. Plain or incorrectly
      // keyed files fail here and are never initialized as empty accounts.
      db.prepare('SELECT count(*) FROM sqlite_schema').get();
      // A file with no page yet has no shared salt. Initialize it before
      // any second service opens the same new database.
      if(db.pragma('page_count',{simple:true})===0){
        if(readOnly)throw Error('Empty database.');
        db.pragma('user_version=0');
      }
    }
    db.exec('PRAGMA temp_store=MEMORY; PRAGMA mmap_size=0; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON;');
    return db;
  }catch(error){db.close();throw error;}
}

export class DatabaseSync {
  #db;
  constructor(path,{readOnly=false,exclusive=false}={}){
    const key=path===':memory:'?null:pageSecret();
    try{
      this.#db=open(path,readOnly,key,exclusive);
      handles.set(this,key);
    }catch(error){key?.fill(0);throw error;}
  }
  get isTransaction(){return this.#db.inTransaction;}
  get isOpen(){return this.#db.open;}
  exec(sql){this.#db.exec(sql);}
  prepare(sql){return this.#db.prepare(sql);}
  function(...args){this.#db.function(...args);}
  attachStorage(path){
    const key=handles.get(this);
    if(!key){
      if(path!==':memory:')throw Error('Persistent attachments require storage encryption.');
      this.#db.prepare('ATTACH DATABASE ? AS hosted_config').run(path);
      return;
    }
    validatePath(path,true);
    this.#db.prepare('ATTACH DATABASE ? AS hosted_config KEY ?').run(path,key);
  }
  close(){
    try{this.#db.close();}
    finally{handles.get(this)?.fill(0);handles.delete(this);}
  }
}

export function verifyEncryptedDatabase(file,{full=false}={}){
  const reader=new DatabaseSync(file,{readOnly:true});
  try{
    const check=full?'integrity_check':'quick_check';
    const rows=reader.prepare('PRAGMA '+check).all();
    if(rows.length!==1||rows[0][check]!=='ok'||reader.prepare('PRAGMA foreign_key_check').get())
      throw Error('Encrypted database failed verification.');
  }finally{reader.close();}
}

export async function backup(db,path){
  if(!handles.get(db))throw Error('Only open encrypted stores can be backed up.');
  if(lstatSync(path,{throwIfNoEntry:false}))throw Error('Use a new snapshot file.');
  // SQLite's native backup opens a plaintext target, and VACUUM is
  // illegal in an existing read transaction and may renumber rowids.
  const target=new DatabaseSync(path,{exclusive:true});
  const own=!db.isTransaction;
  try{
    if(own)db.exec('BEGIN');
    copySnapshot(db,target);
  }finally{
    try{if(own&&db.isTransaction)db.exec('ROLLBACK');}
    finally{target.close();}
  }
  verifyEncryptedDatabase(path);
}
