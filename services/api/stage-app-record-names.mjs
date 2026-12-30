// SPDX-License-Identifier: AGPL-3.0-only
// Operator-only. Read an already stopped, verified snapshot and publish
// only a fully checked copy in a new private directory. No live cutover.
import {hkdfSync} from 'node:crypto';
import {chmodSync,mkdirSync,readFileSync,realpathSync,renameSync} from 'node:fs';
import {dirname,join,resolve,sep} from 'node:path';
import {backup,DatabaseSync} from './secure-database.mjs';
import {pathToFileURL} from 'node:url';
import {configuredProfileKey,readProfileEnvelope} from './account-metadata.mjs';
import {checkAppContainerUsage} from './app-container-usage.mjs';
import {checkReaderPages} from './app-record-pages.mjs';
import {createRecordNameGuard,openRecordNames,readRecordPayload,recordNameCodec,publicRecordAddress} from './app-record-names.mjs';
import {normalizeSnapshotSelection} from './app-snapshots.mjs';

const requireMatch=value=>{if(!value)throw Error('App data staging failed an integrity or scope check.');};
const tables=['app_records','app_snapshot_record_versions'];
const selections=['app_snapshot_policies','app_snapshots'];
const indexTables=['app_readers','app_reader_pages'];
const privateRead=path=>{
  const db=new DatabaseSync(path,{readOnly:true});
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; BEGIN');
  return db;
};
function check(db){
  requireMatch(db.prepare('PRAGMA integrity_check').get()?.integrity_check==='ok');
  requireMatch(!db.prepare('PRAGMA foreign_key_check').get());
  checkAppContainerUsage(db,{legacy:true});
  checkReaderPages(db);
  requireMatch(!db.prepare(`SELECT 1 FROM app_readers a LEFT JOIN app_records r USING(client,owner,collection,id)
    WHERE r.id IS NULL OR NOT EXISTS(SELECT 1 FROM json_each(r.readers) WHERE value=a.reader) LIMIT 1`).get());
}
const namesFor=row=>[row.client,row.owner,row.collection,row.id];
function protect(source,copy,key){
  const names=recordNameCodec(key,true);
  const rename=indexTables.map((table,i)=>copy.prepare('UPDATE '+table+' SET collection=?,id=?'+
    (i?',public_key=?':'')+' WHERE client=? AND owner=? AND collection=? AND id=?'));
  for(const table of tables){
    copy.exec('ALTER TABLE '+table+" ADD COLUMN sealed_name TEXT NOT NULL DEFAULT ''");
    const current=table==='app_records';
    const put=copy.prepare('UPDATE '+table+' SET collection=?,id=?,public_key=?,sealed_name=? WHERE '+
      (current?'client=? AND owner=? AND collection=? AND id=?':'version=?'));
    for(const row of source.prepare('SELECT * FROM '+table).iterate()){
      requireMatch(publicRecordAddress(key,row.client,row.owner,row.id)===row.public_key);
      readRecordPayload(key,row);
      const stored=names.pack(row);
      const {collection,id,public_key,sealed_name}=stored;
      if(current){
        const readers=rename[0].run(collection,id,...namesFor(row)).changes;
        requireMatch(readers===rename[1].run(collection,id,public_key,...namesFor(row)).changes);
      }
      requireMatch(put.run(collection,id,public_key,sealed_name,...(current?namesFor(row):[row.version])).changes===1);
    }
  }
  for(const table of selections){
    const select=table==='app_snapshots'?'id':'client';
    const put=copy.prepare('UPDATE '+table+' SET selection=? WHERE '+select+'=?');
    for(const row of source.prepare('SELECT * FROM '+table).iterate()){
      requireMatch(normalizeSnapshotSelection(JSON.parse(row.selection)));
      requireMatch(put.run(names.encodeSelection(row),row[select]).changes===1);
    }
  }
  createRecordNameGuard(copy,key);
}
function verify(source,db,key){
  check(db);
  const names=openRecordNames(db,key);
  requireMatch(names.sealed);
  const counts={};
  for(const table of [...tables,...selections,...indexTables]){
    const count='SELECT count(*) n FROM '+table;
    counts[table]=db.prepare(count).get().n;
    requireMatch(counts[table]===source.prepare(count).get().n);
  }
  for(const table of tables){
    const current=table==='app_records';
    const original=source.prepare('SELECT * FROM '+table+' WHERE '+
      (current?'client=? AND owner=? AND collection=? AND id=?':'version=?'));
    for(const stored of db.prepare('SELECT * FROM '+table).iterate()){
      const row=names.open(stored);
      const expected=original.get(...(current?namesFor(row):[row.version]));
      requireMatch(expected&&Object.keys(expected).every(k=>k==='envelope'?
        Buffer.from(row.envelope).equals(expected.envelope):expected[k]===row[k]));
      readRecordPayload(key,row);
    }
  }
  for(const table of selections){
    const select=table==='app_snapshots'?'id':'client';
    const original=source.prepare('SELECT selection FROM '+table+' WHERE '+select+'=?');
    for(const row of db.prepare('SELECT * FROM '+table).iterate())
      requireMatch(names.decodeSelection(row).selection===original.get(row[select])?.selection);
  }
  return counts;
}
export async function stageAppRecordNames(source,directory,profileKey){
  const base=realpathSync(source);
  const parent=realpathSync(dirname(resolve(directory)));
  requireMatch(parent!==base&&!parent.startsWith(base+sep));
  const accounts=privateRead(join(base,'accounts.sqlite'));
  try{
    const row=accounts.prepare("SELECT owner,username,given_name FROM identity_profiles WHERE given_name LIKE 'profile-v1:%' LIMIT 1").get();
    requireMatch(row&&readProfileEnvelope(profileKey,row.owner,row.username,row.given_name));
  }finally{accounts.close();}
  const key=Buffer.from(hkdfSync('sha256',profileKey,'','xcenter.appdata.v1',32));
  const original=privateRead(join(base,'app-data.sqlite'));
  const temp=join(directory,'.unverified.sqlite');
  let copy,counts;
  try{
    requireMatch(!openRecordNames(original,key).sealed);
    check(original);
    mkdirSync(directory,{mode:0o700});
    await backup(original,temp);
    chmodSync(temp,0o600);
    copy=new DatabaseSync(temp);
    copy.exec('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; BEGIN IMMEDIATE');
    protect(original,copy,key);
    // Rebuild any planner samples as well as compacting the newly written database.
    copy.exec('COMMIT; ANALYZE; VACUUM');
    copy.close();
    copy=privateRead(temp);
    counts=verify(original,copy,key);
  }finally{
    try{if(copy?.isOpen)copy.close();}finally{original.close();}
  }
  renameSync(temp,join(directory,'app-data.sqlite'));
  return counts;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [snapshot,destination,...extra]=process.argv.slice(2);
  if(!snapshot||!destination||extra.length)throw Error('Supply a stopped snapshot directory and a new destination.');
  try{
    const key=configuredProfileKey(JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8')));
    console.log(JSON.stringify(await stageAppRecordNames(snapshot,destination,key)));
  }catch{
    console.error('App record copy refused. Check the snapshot, private configuration, schema and destination. Treat any partial output as sensitive.');
    process.exitCode=1;
  }
}
