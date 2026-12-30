// SPDX-License-Identifier: AGPL-3.0-only
// Operator-only. Upgrade the lookup column of an offline database copy.
// The audio, stored lyric envelopes, display metadata and file hashes are not rewritten.
import {hkdfSync} from 'node:crypto';
import {chmodSync,lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,statfsSync} from 'node:fs';
import {basename,dirname,join,resolve,sep} from 'node:path';
import {backup,DatabaseSync} from './secure-database.mjs';
import {pathToFileURL} from 'node:url';
import {configuredProfileKey,readProfileEnvelope} from './account-metadata.mjs';
import {lyricLookup,openLyrics} from './music-lyrics.mjs';
import {checkFileInventory} from './user-file-inventory.mjs';

const check=ok=>{if(!ok)throw Error('Lyrics copy failed a scope or integrity check.');};
const current=/^v1:[A-Za-z0-9_-]{43}$/;
function reader(path){
  check(lstatSync(path).isFile());
  const db=new DatabaseSync(path,{readOnly:true});
  try{db.exec('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; BEGIN');}
  catch(error){db.close();throw error;}
  return db;
}
function inventory(db){
  check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok');
  check(!db.prepare('PRAGMA foreign_key_check').get());
  check(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND tbl_name='imported_lyrics' COLLATE NOCASE LIMIT 1").get());
  checkFileInventory(db);
  check(!db.prepare(`SELECT 1 FROM imported_lyrics l LEFT JOIN user_files f ON l.file=f.id AND l.owner=f.owner
    WHERE f.id IS NULL LIMIT 1`).get());
  return db.prepare('SELECT count(*) AS n FROM imported_lyrics').get().n;
}

export async function stageLyricLookups(source,directory,profileKey){
  const base=realpathSync(source),parent=realpathSync(dirname(resolve(directory)));
  check(parent!==base&&!parent.startsWith(base+sep));
  directory=join(parent,basename(resolve(directory)));
  const accounts=reader(join(base,'accounts.sqlite'));
  try{
    const row=accounts.prepare("SELECT owner,username,given_name FROM identity_profiles WHERE given_name LIKE 'profile-v1:%' LIMIT 1").get();
    check(row&&readProfileEnvelope(profileKey,row.owner,row.username,row.given_name));
  }finally{accounts.close();}
  const original=reader(join(base,'user-files.sqlite'));
  const key=Buffer.from(hkdfSync('sha256',profileKey,'','authnjs.files.v1',32));
  const lookup=lyricLookup(key);
  const temp=join(directory,'.unverified.sqlite');
  let staged,total,converted=0;
  try{
    total=inventory(original);
    const rows=original.prepare('SELECT owner,file,digest FROM imported_lyrics ORDER BY owner,file');
    for(const {digest} of rows.iterate()){
      if(current.test(digest))continue;
      check(/^[0-9a-f]{64}$/.test(digest));
      converted++;
    }
    if(!converted)return {total,converted,copied:false};
    // Include uncheckpointed pages in the estimate. Allow room for the
    // destination, SQLite's rebuild and its journal on the destination volume.
    const pages=original.prepare('PRAGMA page_count').get().page_count;
    const bytes=original.prepare('PRAGMA page_size').get().page_size;
    const capacity=statfsSync(parent,{bigint:true});
    check(capacity.bavail*capacity.bsize>=BigInt(pages)*BigInt(bytes)*3n+64n*1024n*1024n);
    mkdirSync(directory,{mode:0o700});
    await backup(original,temp);
    chmodSync(temp,0o600);
    staged=new DatabaseSync(temp);
    staged.exec('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; BEGIN IMMEDIATE');
    const before=openLyrics(staged,key);
    const save=staged.prepare('UPDATE imported_lyrics SET digest=? WHERE owner=? AND file=? AND digest=?');
    for(const {owner,file,digest} of rows.iterate()){
      if(current.test(digest))continue;
      // The old digest must authenticate this row under the exact owner and file.
      check(Array.isArray(before.read(owner,file,digest)?.lines));
      check(save.run(lookup(owner,file,digest),owner,file,digest).changes===1);
    }
    staged.exec('COMMIT; ANALYZE imported_lyrics; VACUUM');
    staged.close();
    staged=reader(temp);
    check(inventory(staged)===total);
    const after=openLyrics(staged,key);
    const get=staged.prepare('SELECT digest,envelope FROM imported_lyrics WHERE owner=? AND file=?');
    // Stream from the untouched source, not a cursor on the table being changed.
    for(const {owner,file,digest,envelope} of original.prepare('SELECT * FROM imported_lyrics').iterate()){
      const row=get.get(owner,file);
      check(row&&Buffer.from(envelope).equals(row.envelope));
      if(current.test(digest))check(row.digest===digest);
      else check(row.digest===lookup(owner,file,digest)&&Array.isArray(after.read(owner,file,digest)?.lines));
    }
  }finally{
    try{if(staged?.isOpen)staged.close();}finally{original.close();key.fill(0);}
  }
  renameSync(temp,join(directory,'user-files.sqlite'));
  return {total,converted,copied:true};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  process.umask(0o077);
  try{
    const [snapshot,destination,...extra]=process.argv.slice(2);
    check(snapshot&&destination&&!extra.length);
    const key=configuredProfileKey(JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8')));
    try{console.log(JSON.stringify(await stageLyricLookups(snapshot,destination,key)));}
    finally{key.fill(0);}
  }catch{
    console.error('File copy refused. Check the stopped snapshot, configuration and new destination. Keep any partial files private.');
    process.exitCode=1;
  }
}
