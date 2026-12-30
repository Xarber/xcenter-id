// SPDX-License-Identifier: AGPL-3.0-only
import { DatabaseSync } from './secure-database.mjs';
import { oidcStorageCodec } from './oidc-storage-codec.mjs';

export function openOidcStore(path, key) {
  const db = new DatabaseSync(path);
  let codec;
  try { codec=oidcStorageCodec(db,key,{initialize:true}); }
  catch(error) { db.close(); throw error; }
  const {lookup,encode,decode}=codec;
  const put = db.prepare(`INSERT INTO oidc_objects(model,id,grant_id,uid,user_code,expires,payload) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(model,id) DO UPDATE SET grant_id=excluded.grant_id,uid=excluded.uid,user_code=excluded.user_code,
    expires=excluded.expires,payload=excluded.payload`);
  const get = db.prepare('SELECT * FROM oidc_objects WHERE model=? AND id=? AND expires>?');
  const updateGrantExpiry=db.prepare("UPDATE oidc_objects SET expires=?,payload=? WHERE model='Grant' AND id=?");
  const byUid = db.prepare('SELECT * FROM oidc_objects WHERE model=? AND uid=? AND expires>?');
  const byCode = db.prepare('SELECT * FROM oidc_objects WHERE model=? AND user_code=? AND expires>?');
  const rm = db.prepare('DELETE FROM oidc_objects WHERE model=? AND id=?');
  const consume = db.prepare('UPDATE oidc_objects SET consumed=? WHERE model=? AND id=? AND consumed IS NULL AND expires>?');
  const revoke = db.prepare('DELETE FROM oidc_objects WHERE model=? AND grant_id=?');
  // Expiry is enforced on access. Drain physical rows in short transactions
  // so an idle period cannot make a single token write clear the entire DB.
  const purgeBatch=128;
  const purge=db.prepare(`DELETE FROM oidc_objects WHERE rowid IN (
    SELECT rowid FROM oidc_objects WHERE expires<=? ORDER BY expires LIMIT ?)`);
  const now = () => Math.floor(Date.now() / 1000);
  let nextPurge = 0;
  const revision=db.prepare('SELECT total_changes() AS local,(SELECT data_version FROM pragma_data_version) AS remote');

  return class Adapter {
    constructor(model) { this.model = model; }
    // A queued private record write may only reuse a just-completed provider
    // decision if the token store hasn't changed since BEFORE the lookup.
    // Expiration can pass without an edit, so fail closed on a clock tick.
    static unchangedThisSecond(){
      const tick=now();
      const before=revision.get();
      return ()=>{
        const after=revision.get();
        return tick===now()&&before.local===after.local&&before.remote===after.remote;
      };
    }
    async upsert(input, value, ttl) {
      const id=lookup(this.model,'id',input);
      const time = now();
      if(time>=nextPurge){
        const {changes}=purge.run(time,purgeBatch);
        nextPurge=changes===purgeBatch?time:time+3600;
      }
      if(this.model==='DeviceCode'){
        const old=decode(get.get(this.model,id,time));
        if(old?.nativeApproval||old?.nativeCompleted)throw new Error('Device authorization already handled');
      }
      put.run(this.model, id, value.grantId ?? null,
        lookup(this.model,'uid',value.uid),lookup(this.model,'user_code',value.userCode),
        ttl === undefined ? Number.MAX_SAFE_INTEGER : time + ttl, encode(this.model,id,value));
    }
    nativeDevice(input,operation,details={}) {
      const id=lookup('DeviceCode','id',input);
      const time=now();
      db.exec('BEGIN IMMEDIATE');
      try{
        const row=get.get('DeviceCode',id,time);
        const value=decode(row);
        const allowed=value&&!value.accountId&&!value.error&&!value.consumed&&
          (operation==='claim'?!value.inFlight:value.nativeApproval===true);
        if(allowed){
          const result={...value,inFlight:operation!=='release',nativeApproval:operation==='claim',
            nativeCompleted:operation==='finish',...details};
          put.run('DeviceCode',id,result.grantId??null,row.uid,row.user_code,row.expires,encode('DeviceCode',id,result));
        }
        db.exec('COMMIT');
        return !!allowed;
      }catch(error){db.exec('ROLLBACK');throw error;}
    }
    async find(id) { return decode(get.get(this.model,lookup(this.model,'id',id),now())); }
    async findByUid(uid) { return decode(byUid.get(this.model,lookup(this.model,'uid',uid),now())); }
    async findByUserCode(code) { return decode(byCode.get(this.model,lookup(this.model,'user_code',code),now())); }
    async consume(input) {
      const id=lookup(this.model,'id',input);
      const time=now();
      if(consume.run(time,this.model,id,time).changes!==1){
        const prior=get.get(this.model,id,time);
        throw Object.assign(new Error('Authorization artifact already consumed'),{code:'already_consumed',grantId:prior?.grant_id});
      }
    }
    renewGrant(id,ttl) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const time=now();
        const grant=decode(get.get('Grant',id,time));
        if(grant){
          grant.exp=time+ttl;
          updateGrantExpiry.run(grant.exp,encode('Grant',id,grant),id);
        }
        db.exec('COMMIT');
        return !!grant;
      } catch(error) { db.exec('ROLLBACK'); throw error; }
    }
    copyGrant(id,replacement,owner,client) {
      const time=now();
      const row=get.get('Grant',id,time);
      const grant=decode(row);
      if(!grant||grant.accountId!==owner||grant.clientId!==client)return false;
      const selection=get.get('ClaimSelection',id,time);
      db.exec('BEGIN IMMEDIATE');
      try{
        put.run('Grant',replacement,null,null,null,row.expires,encode('Grant',replacement,{...grant,jti:replacement}));
        if(selection)put.run('ClaimSelection',replacement,null,null,null,selection.expires,
          encode('ClaimSelection',replacement,decode(selection)));
        db.exec('COMMIT');
        return true;
      }catch(error){db.exec('ROLLBACK');throw error;}
    }
    async destroy(id) { rm.run(this.model,lookup(this.model,'id',id)); }
    async revokeByGrantId(id) { revoke.run(this.model,id); }
  };
}
