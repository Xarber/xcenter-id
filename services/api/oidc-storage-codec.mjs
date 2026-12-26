// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,createHmac,hkdfSync,randomBytes} from 'node:crypto';

// These identifiers join registry or account grant rows. They are never bearer credentials.
const relationships=new Set(['Client','Grant','ClaimSelection']);

export function oidcStorageCodec(db,key,{initialize=false}={}){
  if(!(key instanceof Uint8Array)||key.byteLength!==32)throw Error('OIDC storage requires a 32-byte key');
  const lookupKey=hkdfSync('sha256',key,'','xcenter.oidc.lookup.v1',32);
  const mac=parts=>createHmac('sha256',lookupKey).update(JSON.stringify(parts)).digest('base64url');
  const exists=name=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name);
  if(initialize){
    db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE');
    try{
      if(!exists('oidc_objects')&&!exists('oidc_storage')){
        db.exec('CREATE TABLE oidc_storage (version INTEGER PRIMARY KEY, check_key TEXT NOT NULL) STRICT');
        db.prepare('INSERT INTO oidc_storage VALUES(1,?)').run(mac(['format',1]));
      }
      db.exec(`
        CREATE TABLE IF NOT EXISTS oidc_objects (
          model TEXT NOT NULL, id TEXT NOT NULL, grant_id TEXT, uid TEXT, user_code TEXT,
          expires INTEGER NOT NULL, consumed INTEGER, payload BLOB NOT NULL, PRIMARY KEY(model,id)
        ) STRICT;
        CREATE INDEX IF NOT EXISTS oidc_by_grant ON oidc_objects(grant_id);
        CREATE INDEX IF NOT EXISTS oidc_by_uid ON oidc_objects(model,uid);
        CREATE INDEX IF NOT EXISTS oidc_by_code ON oidc_objects(model,user_code);
        CREATE INDEX IF NOT EXISTS oidc_expiry ON oidc_objects(expires);
        COMMIT;
      `);
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  if(!exists('oidc_objects'))throw Error('Missing OIDC object store');
  // Existing stores keep their original format until an offline migration.
  // Never fall back to treating a protected index value as a bearer token.
  const protectedIndexes=exists('oidc_storage');
  if(protectedIndexes){
    const rows=db.prepare('SELECT version,check_key FROM oidc_storage LIMIT 2').all();
    if(rows.length!==1||rows[0].version!==1||rows[0].check_key!==mac(['format',1]))
      throw Error('Unsupported OIDC storage format or incorrect storage key');
  }
  const lookup=(model,field,input)=>{
    if(input==null)return null;
    if(typeof input!=='string')throw TypeError('Expected an OIDC identifier');
    return !protectedIndexes||(field==='id'&&relationships.has(model))?input:mac([model,field,input]);
  };
  function encode(model,id,value) {
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(JSON.stringify([model,id])));
    const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),data]);
  }
  function unpack(row) {
    const packed=Buffer.from(row.payload);
    const cipher=createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
    cipher.setAAD(Buffer.from(JSON.stringify([row.model,row.id])));
    cipher.setAuthTag(packed.subarray(12,28));
    const value=JSON.parse(Buffer.concat([cipher.update(packed.subarray(28)),cipher.final()]).toString());
    if(protectedIndexes&&(lookup(row.model,'uid',value.uid)!==row.uid||
       lookup(row.model,'user_code',value.userCode)!==row.user_code))
      throw Error('Inconsistent OIDC lookup fields');
    return value;
  }
  function decode(row){
    if(!row)return undefined;
    const value=unpack(row);
    if(row.consumed!==null)value.consumed=row.consumed;
    return value;
  }
  return {protectedIndexes,lookup,encode,unpack,decode};
}
