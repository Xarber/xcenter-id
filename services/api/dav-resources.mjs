// SPDX-License-Identifier: AGPL-3.0-only
// Clients choose DAV filenames. Keep them out of the database search keys,
// while preserving wire paths, validators, body AAD and initial sync ordering.
import {createCipheriv,createDecipheriv,createHmac,hkdfSync,randomBytes} from 'node:crypto';

export const hostedDavKey=key=>Buffer.from(hkdfSync('sha256',key,'','xcenter.hosted-dav.v1',32));

function codec(key){
  const lookup=Buffer.from(hkdfSync('sha256',key,'','xcenter.hosted-dav.names.index.v1',32));
  const secret=Buffer.from(hkdfSync('sha256',key,'','xcenter.hosted-dav.names.label.v1',32));
  const aad=(owner,kind,name)=>Buffer.from(JSON.stringify([owner,kind,name]));
  const token=(owner,kind,name)=>'!'+createHmac('sha256',lookup).update(aad(owner,kind,name)).digest('base64url');
  function encrypt(owner,kind,name,body,cipherKey=key){
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',cipherKey,iv);
    cipher.setAAD(aad(owner,kind,name));
    const data=Buffer.concat([cipher.update(body,'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),data]);
  }
  function decrypt(row,cipherKey=key){
    const bytes=Buffer.from(row.encrypted.buffer,row.encrypted.byteOffset,row.encrypted.byteLength);
    const cipher=createDecipheriv('aes-256-gcm',cipherKey,bytes.subarray(0,12));
    cipher.setAAD(aad(row.owner,row.kind,row.name));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');
  }
  function seal(owner,kind,name){
    const id=token(owner,kind,name);
    return [id,encrypt(owner,kind,id,name,secret)];
  }
  function open(row){
    const {owner,kind,name:id,resource_label}=row;
    const name=decrypt({owner,kind,name:id,encrypted:resource_label},secret);
    if(token(owner,kind,name)!==id)throw Error('Inconsistent DAV resource name.');
    row.name=name;
    delete row.resource_label;
    return row;
  }
  return {token,encrypt,decrypt,seal,open};
}

const sealedStore=db=>db.prepare("SELECT 1 FROM pragma_table_info('hosted_dav_objects') WHERE name='resource_label'").get();

export function davResources(db,key){
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS hosted_dav_objects(
      owner TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
      encrypted BLOB NOT NULL, tag TEXT NOT NULL, size INTEGER NOT NULL,
      modified INTEGER NOT NULL, resource_label BLOB NOT NULL,
      PRIMARY KEY(owner,kind,name)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS dav_owner_usage ON hosted_dav_objects(owner,size);`);
  const sealed=!!sealedStore(db);
  const {token,encrypt,decrypt,seal,open}=codec(key);
  const fields='owner,kind,name,tag,size,modified'+(sealed?',resource_label':'');
  function single(columns){
    const select=db.prepare('SELECT '+columns+' FROM hosted_dav_objects WHERE owner=? AND kind=? AND name=?');
    if(!sealed)return select;
    return {get(owner,kind,name){
      const row=select.get(owner,kind,token(owner,kind,name));
      if(!row)return;
      // The exact name was supplied by this caller. The HMAC lookup covers
      // owner, collection and name. The payload opens only with that AAD.
      row.name=name;
      delete row.resource_label;
      return row;
    }};
  }
  const item=single('*'),metadata=single(fields);
  // Short-lived verified *names* only. Always re-read ownership, ciphertext,
  // membership and validators from SQLite, including after another process writes.
  const labels=new Map();
  let expiry;
  function clear(){
    clearTimeout(expiry);
    expiry=undefined;
    labels.clear();
  }
  function reveal(row,now){
    const id=row.name;
    const cached=labels.get(id);
    if(cached&&cached.owner===row.owner&&cached.kind===row.kind&&cached.until>now&&
        cached.label.equals(row.resource_label)){
      row.name=cached.name;
      delete row.resource_label;
      return row;
    }
    const label=Buffer.from(row.resource_label);
    open(row);
    if(labels.size>=4096)labels.delete(labels.keys().next().value);
    expiry??=setTimeout(clear,30_000).unref();
    labels.set(id,{owner:row.owner,kind:row.kind,name:row.name,until:now+30_000,label});
    return row;
  }
  const page=db.prepare('SELECT '+fields+' FROM hosted_dav_objects WHERE owner=? AND kind=? AND name>? ORDER BY name');
  const scan=sealed
    ?db.prepare('SELECT '+fields+',CASE WHEN length(encrypted)<=2048 THEN encrypted END AS encrypted FROM hosted_dav_objects WHERE owner=? AND kind=?')
    :db.prepare('SELECT * FROM hosted_dav_objects WHERE owner=? AND kind=? ORDER BY name');
  function *ordered(entries,after,withBody){
    // At most 2,000 metadata rows, with small bodies capped at 4 MiB total.
    // Preserve binary ordering (ASCII paths) for existing encrypted cursors.
    const rows=[],now=Date.now();
    for(const entry of entries){
      const row=reveal(entry,now);
      if(row.name>after)rows.push(row);
    }
    rows.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
    for(const entry of rows){
      if(!withBody||entry.encrypted){yield entry;continue;}
      const row=item.get(entry.owner,entry.kind,entry.name);
      if(!row||entry.tag!==row.tag)throw Error('DAV resource changed during enumeration.');
      yield row;
    }
  }
  const list=!sealed?page:{iterate:(owner,kind,after)=>ordered(page.iterate(owner,kind,''),after,false)};
  const objects=!sealed?scan:{iterate:(owner,kind)=>ordered(scan.iterate(owner,kind),'',true)};
  // Page by the opaque storage key. Consume and finalize the cursor before
  // yielding to another request. A single record is capped at 512 KiB.
  const cards=db.prepare('SELECT * FROM hosted_dav_objects WHERE owner=? AND kind=? AND name>? ORDER BY name LIMIT 32');
  function summaries(owner,kind,after){
    const rows=[],now=Date.now();
    let bytes=0,next;
    for(const row of cards.iterate(owner,kind,after)){
      next=row.name;
      rows.push(sealed?reveal(row,now):row);
      bytes+=row.encrypted.byteLength;
      if(bytes>=1024*1024)break;
    }
    return {rows,next};
  }
  const quota=db.prepare('SELECT count(*) AS count,coalesce(sum(size),0) AS bytes FROM hosted_dav_objects WHERE owner=?');
  const write=db.prepare(`INSERT INTO hosted_dav_objects VALUES(?,?,?,?,?,?,?${sealed?',?':''})
    ON CONFLICT(owner,kind,name) DO UPDATE SET encrypted=excluded.encrypted,tag=excluded.tag,size=excluded.size,modified=excluded.modified`);
  const put=!sealed?write:{run(owner,kind,name,...values){
    const [id,label]=seal(owner,kind,name);
    return write.run(owner,kind,id,...values,label);
  }};
  const drop=db.prepare('DELETE FROM hosted_dav_objects WHERE owner=? AND kind=? AND name=?');
  const remove=!sealed?drop:{run(owner,kind,name){
    const id=token(owner,kind,name);
    labels.delete(id);
    return drop.run(owner,kind,id);
  }};
  const erase=db.prepare('DELETE FROM hosted_dav_objects WHERE owner=?');
  const purge={run(owner){
    for(const [id,value] of labels)if(value.owner===owner)labels.delete(id);
    return erase.run(owner);
  }};
  return {item,metadata,list,objects,summaries,quota,put,remove,purge,encrypt,decrypt,clear};
}

// Only run against the unpublished copy made by stage-account-metadata.
// The caller owns the transaction, source validation, vacuum and integrity checks.
export function stageDavNames(db,key){
  if(!db.isTransaction)throw Error('DAV staging requires a transaction.');
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='hosted_dav_objects'").get())return 0;
  const {seal,open,decrypt}=codec(key);
  const sealed=!!sealedStore(db);
  if(!sealed)db.exec('ALTER TABLE hosted_dav_objects ADD COLUMN resource_label BLOB');
  // Page by unchanged rowid. No live cursor spans the indexed updates.
  const rows=db.prepare('SELECT rowid FROM hosted_dav_objects WHERE rowid>=? ORDER BY rowid LIMIT 128');
  function *sourceIds(){
    let next=-9223372036854775808n;
    for(;;){
      const ids=rows.all(next);
      if(!ids.length)return;
      yield* ids;
      next=BigInt(ids.at(-1).rowid)+1n;
    }
  }
  const save=db.prepare('UPDATE hosted_dav_objects SET name=?,resource_label=? WHERE rowid=?');
  const read=db.prepare('SELECT * FROM hosted_dav_objects WHERE rowid=?');
  let changed=0;
  for(const id of sourceIds()){
    const row=read.get(id.rowid);
    if(sealed)open(row);
    const original=decrypt(row);
    if(Buffer.byteLength(original)!==row.size)throw Error('Inconsistent DAV resource length.');
    if(sealed)continue;
    const {owner,kind,name}=row;
    save.run(...seal(owner,kind,name),id.rowid);
    const check=open(read.get(id.rowid));
    if(check.name!==name||decrypt(check)!==original)throw Error('DAV staging verification failed.');
    changed++;
  }
  return changed;
}
