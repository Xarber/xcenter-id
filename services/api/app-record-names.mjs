// SPDX-License-Identifier: AGPL-3.0-only
// Protect app-selected names independently of the payload. Keep the existing
// v1 payload AAD and the public API's stable, owner-scoped record addresses.
import {createDecipheriv,createHmac,hkdfSync} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

const has=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name=? AND type='table'").get(name);
const format='app_record_name_format';
const tables=['app_records','app_snapshot_record_versions'];
const valid=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
const requireValid=ok=>{if(!ok)throw Error('Invalid protected app record metadata.');};

export const recordContext=row=>Buffer.from(JSON.stringify([
  'xcenter.appdata.v1',row.client,row.owner,row.collection,row.id,row.revision,row.public,row.readers,
]));

export function readRecordPayload(key,row){
  const encrypted=Buffer.from(row.envelope);
  const decipher=createDecipheriv('aes-256-gcm',key,encrypted.subarray(0,12));
  decipher.setAAD(recordContext(row));
  decipher.setAuthTag(encrypted.subarray(12,28));
  return Buffer.concat([decipher.update(encrypted.subarray(28)),decipher.final()]);
}

export function publicRecordAddress(key,client,owner,id){
  return createHmac('sha256',key).update(JSON.stringify([client,owner])).digest('hex').slice(0,24)+'_'+id;
}

export function recordNameCodec(key,sealed){
  const metadata=sealed?accountMetadata(key):null;
  const lookup=sealed?hkdfSync('sha256',key,'','xcenter.record.names.lookup.v1',32):null;
  const token=(...parts)=>'!'+createHmac('sha256',lookup).update(JSON.stringify(parts)).digest('base64url');
  function collection(client,value){
    return sealed?token('collection',client,value):value;
  }
  function identifier(client,owner,group,id){
    return sealed&&id?token('id',client,owner,group,id):id;
  }
  function address(client,group,publicKey){
    return sealed&&publicKey?token('address',client,group,publicKey):publicKey;
  }
  function keys({client,owner,collection:group,id}){
    const publicKey=publicRecordAddress(key,client,owner,id);
    return {collection:collection(client,group),id:identifier(client,owner,group,id),
      public_key:address(client,group,publicKey)};
  }
  const binding=(client,row)=>JSON.stringify([client,row.collection,row.id,row.public_key]);
  function pack(row){
    const stored=keys(row);
    if(sealed){
      requireValid(valid(row.collection)&&valid(row.id));
      stored.sealed_name=metadata.label('app-record-name',row.owner,binding(row.client,stored),[row.collection,row.id]);
    }
    return stored;
  }
  function open(row){
    if(!sealed)return row;
    requireValid(metadata.sealedLabel(row.sealed_name));
    const names=metadata.readLabel('app-record-name',row.owner,binding(row.client,row),row.sealed_name);
    requireValid(Array.isArray(names)&&names.length===2&&names.every(valid));
    const [group,id]=names;
    const value={...row,collection:group,id,public_key:publicRecordAddress(key,row.client,row.owner,id)};
    // The label binds the full persisted tuple. Also check the reverse mapping
    // when reading a staged or restored store.
    requireValid(collection(row.client,group)===row.collection&&identifier(row.client,row.owner,group,id)===row.id&&
      address(row.client,group,value.public_key)===row.public_key);
    return value;
  }
  function selection(row,value,writing){
    if(!sealed)return value;
    const policy=row.id===undefined;
    const kind=policy?'app-backup-policy':'app-backup-selection';
    const owner=policy?row.client:row.owner;
    const scope=JSON.stringify(policy?[row.version,row.restore]:[row.client,row.id,row.version]);
    if(writing)return metadata.label(kind,owner,scope,value);
    requireValid(metadata.sealedLabel(value));
    const text=metadata.readLabel(kind,owner,scope,value);
    requireValid(typeof text==='string');
    return text;
  }
  return {
    sealed,collection,identifier,address,pack,open,
    extraColumn:sealed?',sealed_name TEXT NOT NULL':'',
    extraPlaceholder:sealed?',?':'',
    labelValues:row=>sealed?[row.sealed_name]:[],
    encodeSelection:row=>selection(row,row.selection,true),
    decodeSelection:row=>row&&({...row,selection:selection(row,row.selection,false)}),
  };
}

export function createRecordNameGuard(db,key){
  const proof=accountMetadata(key).label('app-record-format','store',1,'record-names');
  db.exec('CREATE TABLE app_record_name_format(version INTEGER PRIMARY KEY CHECK(version=1),proof TEXT NOT NULL) STRICT');
  db.prepare('INSERT INTO app_record_name_format VALUES(1,?)').run(proof);
}

export function openRecordNames(db,key,{initialize=false}={}){
  // Never switch an existing database or rewrite a single row at startup.
  const fresh=()=>!has(db,format)&&!has(db,'app_records');
  if(initialize&&fresh()){
    db.exec('BEGIN IMMEDIATE');
    try{
      if(fresh()){
        if(['app_readers','app_snapshots','app_storage',...tables].some(table=>has(db,table)))
          throw Error('Incomplete app record store.');
        createRecordNameGuard(db,key);
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const sealed=has(db,format);
  for(const name of tables){
    if(has(db,name)){
      const column=db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name='sealed_name'").get(name);
      requireValid(!!column===sealed);
    }
  }
  if(sealed){
    const metadata=accountMetadata(key);
    const proof=db.prepare('SELECT proof FROM app_record_name_format WHERE version=1').get()?.proof;
    requireValid(metadata.sealedLabel(proof)&&metadata.readLabel('app-record-format','store',1,proof)==='record-names');
  }
  return recordNameCodec(key,sealed);
}
