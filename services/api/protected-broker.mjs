// SPDX-License-Identifier: AGPL-3.0-only
// This pilot only returns ciphertext to a first-party account session. The
// independently validated app token and signed device consent must both match.
const digest=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);

export function protectedBroker({db,query,issuer,now,vault,signer,requestId,namespaceAllowed,matchesSignature}){
  db.exec(`CREATE TABLE IF NOT EXISTS protected_leases(
    nonce TEXT PRIMARY KEY,owner TEXT NOT NULL,device TEXT NOT NULL,session TEXT NOT NULL,
    client TEXT NOT NULL,prefix TEXT NOT NULL,mode TEXT NOT NULL,expires INTEGER NOT NULL,
    approved INTEGER DEFAULT 0 NOT NULL,
    FOREIGN KEY(owner,device) REFERENCES protected_devices(owner,signer) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS protected_leases_owner ON protected_leases(owner,client);
  CREATE INDEX IF NOT EXISTS protected_leases_expiry ON protected_leases(expires);`);
  return function broker(owner,session,client,action,input,storage){
    if(!session||!client||client==='private'||!namespaceAllowed(owner,client))return null;
    const time=now(),current=vault(owner)?.vault;
    if(!current)return null;
    if(action==='prepare'){
      const {id,device,prefix,mode}=input;
      if(id!==current||input.client!==client||!digest(prefix)||!['read','write'].includes(mode)||
         typeof device!=='string'||!signer(owner,device))return null;
      query('DELETE FROM protected_leases WHERE expires<=?').run(time);
      if(query('SELECT count(*) AS n FROM protected_leases WHERE owner=?').get(owner).n>=32)return null;
      const nonce=requestId(),expires=time+300000;
      query(`INSERT INTO protected_leases(nonce,owner,device,session,client,prefix,mode,expires)
        VALUES(?,?,?,?,?,?,?,?)`).run(nonce,owner,device,session,client,prefix,mode,expires);
      return {nonce,expires};
    }
    const {nonce}=input;
    if(!digest(nonce))return null;
    const lease=query(`SELECT * FROM protected_leases WHERE nonce=? AND owner=? AND session=? AND
      client=? AND expires>?`).get(nonce,owner,session,client,time);
    if(!lease)return null;
    const {device,prefix,expires,mode}=lease;
    const key=signer(owner,device);
    if(!key)return null;
    if(action==='close'){
      query('DELETE FROM protected_leases WHERE nonce=?').run(nonce);
      return {ok:true};
    }
    if(action==='grant'){
      if(lease.approved||!matchesSignature(key,input.signature,
        ['xcenter-protected-v1','app grant',issuer,current,device,client,prefix,mode,nonce,String(expires)]))return null;
      return query('UPDATE protected_leases SET approved=1 WHERE nonce=? AND approved=0').run(nonce).changes?{ok:true}:null;
    }
    if(!lease.approved)return null;
    if(action==='check')return {ok:true};
    const id=action==='read'?input.id:input.record?.id;
    const start='xid1_'+prefix+'_';
    if(typeof id!=='string'||!id.startsWith(start)||!digest(id.slice(start.length)))return null;
    if(action==='read')return {record:storage.object(owner,client,id)};
    if(action==='write'&&mode==='write'&&input.record.namespace===client&&input.record.device===device){
      return storage.putObject(owner,input.record)?{revision:input.record.revision}:null;
    }
    return null;
  };
}
