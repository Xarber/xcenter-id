// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {sealedBatches} from './sealed-batches.mjs';
import {openRecordNames} from './app-record-names.mjs';
import {accountMetadata} from './account-metadata.mjs';

// Keep the five-column reader table writable by older services during a rollback.
// This derived order contains no record bodies and never grants access by itself.
function prepareIndexes(db){
  db.exec(`CREATE INDEX IF NOT EXISTS app_records_owner_page ON app_records(client,owner,collection,public_key);
    CREATE INDEX IF NOT EXISTS app_records_public_page ON app_records(client,collection,public_key) WHERE public=1;
    CREATE INDEX IF NOT EXISTS app_readers_owner ON app_readers(owner,client);
    CREATE INDEX IF NOT EXISTS app_readers_recipient ON app_readers(reader,client);`);
  const installed=db.prepare(`SELECT count(*) AS n FROM sqlite_schema
    WHERE name IN ('app_reader_pages','app_reader_add','app_reader_remove','app_reader_page')`);
  if(installed.get().n===4)return;
  db.exec('BEGIN IMMEDIATE');
  try{
    if(installed.get().n!==4)db.exec(`
      DROP TRIGGER IF EXISTS app_reader_add;
      DROP TRIGGER IF EXISTS app_reader_remove;
      DROP TABLE IF EXISTS app_reader_pages;
      CREATE TABLE app_reader_pages(
        client TEXT NOT NULL, owner TEXT NOT NULL, collection TEXT NOT NULL,
        id TEXT NOT NULL, reader TEXT NOT NULL, public_key TEXT NOT NULL,
        PRIMARY KEY(client,owner,collection,id,reader)
      ) STRICT, WITHOUT ROWID;
      INSERT INTO app_reader_pages
        SELECT client,owner,collection,id,reader,public_key FROM app_readers JOIN app_records USING(client,owner,collection,id);
      CREATE INDEX app_reader_page ON app_reader_pages(reader,client,collection,public_key);
      CREATE TRIGGER app_reader_add AFTER INSERT ON app_readers BEGIN
        INSERT INTO app_reader_pages
          SELECT client,owner,collection,id,new.reader,public_key FROM app_records
          WHERE client=new.client AND owner=new.owner AND collection=new.collection AND id=new.id;
      END;
      CREATE TRIGGER app_reader_remove AFTER DELETE ON app_readers BEGIN
        DELETE FROM app_reader_pages WHERE client=old.client AND owner=old.owner AND collection=old.collection
          AND id=old.id AND reader=old.reader;
      END;`);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}

// Limit the ordered merge before decoding. Neither branch ranges over other users'
// unrelated records. A shared lookup checks the original grant and bound reader list.
export const ownRecords=`SELECT r.public_key AS address,r.* FROM app_records r
   WHERE r.client=$client AND r.owner=$owner AND r.collection=$collection AND r.public_key>$cursor`;
export const incomingRecords=`SELECT p.public_key AS address,r.* FROM app_reader_pages p
  CROSS JOIN app_readers a USING(client,owner,collection,id,reader)
  CROSS JOIN app_records r ON r.client=p.client AND r.owner=p.owner AND r.collection=p.collection AND r.id=p.id
  WHERE p.reader=$owner AND p.client=$client AND p.collection=$collection AND p.owner<>$owner
    AND r.public_key=p.public_key AND p.public_key`;
export const sharedPage=`${ownRecords} UNION ALL ${incomingRecords}>$cursor ORDER BY address LIMIT 101`;
export const publicRecords='SELECT * FROM app_records WHERE client=? AND collection=? AND public=1 AND public_key';
// Only cache small pages. Include every authenticated source field, including
// the encrypted label and the raw payload. The length delimits each BLOB.
// The query and the per-owner availability checks always run before reuse.
function pageKey(scope,rows){
  if(rows.length<8)return;
  const digest=createHash('sha256').update(scope);
  let bytes=0;
  for(const row of rows){
    bytes+=row.envelope.byteLength;
    if(bytes>128*1024)return;
    digest.update(JSON.stringify([row.client,row.owner,row.collection,row.id,row.public_key,
      row.readers,row.public,row.revision,row.bytes,row.sealed_name,row.envelope.byteLength]));
    digest.update(row.envelope);
  }
  return digest.digest('hex');
}

export function createRecordPages(db,key,accounts,decode,names=openRecordNames(db,key)){
  prepareIndexes(db);
  const metadata=accountMetadata(key);
  const batches=sealedBatches('app-record-page-v1',{maxBytes:4*1024*1024});
  const published=db.prepare(publicRecords+'>? ORDER BY public_key LIMIT 101');
  const publicPoint=db.prepare(publicRecords+'=? LIMIT 1');
  const privatePage=db.prepare(ownRecords+' ORDER BY public_key LIMIT 101');
  const visiblePage=db.prepare(sharedPage);
  const privatePoint=db.prepare('SELECT * FROM app_records WHERE client=? AND owner=? AND collection=? AND id=?');
  const incomingPoint=db.prepare(incomingRecords+'=$cursor LIMIT 1');
  const pointer=/^[a-zA-Z0-9_-]{1,120}$/;
  function unpack(scope,value,client,group){
    if(value===''||pointer.test(value))return names.address(client,group,value);
    if(value.length<=300&&metadata.sealedLabel(value)){
      try{
        const raw=metadata.readLabel('app-page',scope,1,value);
        if(names.sealed&&/^![a-zA-Z0-9_-]{43}$/.test(raw))return raw;
        if(pointer.test(raw))return names.address(client,group,raw);
      }catch{}
    }
    throw Object.assign(Error('Invalid cursor.'),{status:422});
  }
  function read({client,collection,owner=null,includeShares=false,id,cursor}){
    const scope=JSON.stringify([client,collection,owner,includeShares]);
    const address=unpack(scope,cursor,client,collection);
    const group=names.collection(client,collection);
    const availability=new Map([['~app',true]]);
    function allowed(row){
      if(!availability.has(row.owner))availability.set(row.owner,accounts.available(row.owner));
      return availability.get(row.owner)&&(owner===null||row.owner===owner||
        (includeShares&&JSON.parse(row.readers).includes(owner)));
    }
    function view(row){
      const item=decode(row);
      if(owner===null)return {...item,id:row.public_key};
      return {...item,id:row.owner===owner?row.id:row.public_key,shared:row.owner!==owner};
    }
    if(id){
      let row=owner===null?publicPoint.get(client,group,names.address(client,collection,id)):
        privatePoint.get(client,owner,group,names.identifier(client,owner,collection,id));
      if(!row&&includeShares)row=incomingPoint.get({client,collection:group,owner,cursor:names.address(client,collection,id)});
      return row&&allowed(row)?view(names.open(row)):null;
    }
    const rows=owner===null?published.all(client,group,address):
      (includeShares?visiblePage:privatePage).all({client,collection:group,owner,cursor:address});
    const visible=rows.slice(0,100).filter(allowed);
    const slot=pageKey(scope,visible);
    // Keep the last logical address in the sealed value. A following record
    // or an unavailable writer can still change pagination on a cache hit.
    let page=slot&&batches.read(owner,slot);
    if(!page){
      const opened=visible.map(names.open);
      page={records:opened.map(view),last:opened.at(-1)?.public_key};
      if(slot)batches.save(owner,slot,page);
    }
    const nextCursor=rows.length<=100?null:visible.at(-1)===rows[99]?page.last:
      metadata.label('app-page',scope,1,rows[99].public_key);
    return {records:page.records,nextCursor};
  }
  return Object.assign(read,{close:()=>batches.close()});
}

export function checkReaderPages(db){
  if(db.prepare(`WITH expected AS (
    SELECT client,owner,collection,id,reader,public_key FROM app_readers JOIN app_records USING(client,owner,collection,id)
  ) SELECT EXISTS(SELECT * FROM expected EXCEPT SELECT * FROM app_reader_pages) OR
      EXISTS(SELECT * FROM app_reader_pages EXCEPT SELECT * FROM expected) AS mismatch`).get().mismatch)
    throw Error('App reader order mismatch');
}
