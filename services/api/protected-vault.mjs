// The pilot stores only ciphertext. The account credential cannot decrypt or approve device keys.
import {createHash,createPublicKey,randomBytes,verify} from 'node:crypto';
import {stagedRotation} from './staged-rotation.mjs';
import {protectedDocuments} from './protected-documents.mjs';
import {protectedBroker} from './protected-broker.mjs';
import {DatabaseSync} from './secure-database.mjs';

const identifier=/^[A-Za-z0-9_-]{1,100}$/;
const envelopeSize=96*1024;
const lifetime=5*60_000;
const requestId=()=>randomBytes(32).toString('base64url');
const same=(first,second)=>JSON.stringify(first)===JSON.stringify(second);

function bytes(value,length){
  if(typeof value!=='string'||!value.length||value.length>Math.ceil(length*4/3)||!/^[A-Za-z0-9_-]+$/.test(value))return null;
  const data=Buffer.from(value,'base64url');
  return data.length<=length&&data.toString('base64url')===value?data:null;
}

function validEnvelope(value,max){
  if(!value||Object.keys(value).length!==3||value.version!==1||bytes(value.iv,12)?.length!==12)return false;
  return (bytes(value.data,max)?.length??0)>=16;
}

function publicKey(value){
  const raw=bytes(value,65);
  if(raw?.length!==65||raw[0]!==4)return null;
  try{return createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:raw.subarray(1,33).toString('base64url'),y:raw.subarray(33).toString('base64url')}});}
  catch{return null;}
}

function matchesSignature(key,signature,message){
  const signatureBytes=bytes(signature,64);
  return signatureBytes?.length===64&&verify('sha256',Buffer.from(JSON.stringify(message)),{key,dsaEncoding:'ieee-p1363'},signatureBytes);
}

const signedApproval=({scope,requestId,target,mode,expiry,packet})=>[
  'xcenter-protected-v1','signed approval',...scope,requestId,target,mode,String(expiry),packet.sender,packet.envelope.iv,packet.envelope.data,
];

export function openProtectedVault({database,issuer,canProtectAppData,remaining=()=>10485760,now=Date.now}){
  const db=new DatabaseSync(database);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS protected_vaults(owner TEXT PRIMARY KEY,vault TEXT NOT NULL UNIQUE,recovery TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS protected_recovery(owner TEXT PRIMARY KEY REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      authority TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS protected_recovery_requests(owner TEXT PRIMARY KEY REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      session TEXT NOT NULL, device TEXT NOT NULL, nonce TEXT NOT NULL, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS protected_devices(owner TEXT NOT NULL REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      signer TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(owner,signer)) STRICT;
    CREATE TABLE IF NOT EXISTS protected_revocations(owner TEXT PRIMARY KEY REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      nonce TEXT NOT NULL, signer TEXT NOT NULL, target TEXT NOT NULL, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS protected_requests(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      namespace TEXT NOT NULL,session TEXT NOT NULL,target TEXT NOT NULL,expires INTEGER NOT NULL,approval TEXT,
      targetSigner TEXT) STRICT;
    CREATE INDEX IF NOT EXISTS protected_requests_owner ON protected_requests(owner);
    CREATE INDEX IF NOT EXISTS protected_requests_expiry ON protected_requests(expires);
    CREATE TABLE IF NOT EXISTS protected_objects(owner TEXT NOT NULL REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      namespace TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,envelope TEXT NOT NULL,
      PRIMARY KEY(owner,namespace,id)) STRICT;
  `);
  const query=sql=>db.prepare(sql);
  const usage=query('SELECT coalesce(sum(length(envelope)+512),0) AS bytes FROM protected_objects WHERE owner=?');
  const vault=owner=>query('SELECT * FROM protected_vaults WHERE owner=?').get(owner);
  const signer=(owner,value)=>query('SELECT signer FROM protected_devices WHERE owner=? AND signer=?').get(owner,value)&&publicKey(value);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  const namespaceAllowed=(owner,namespace)=>namespace==='private'||(namespace!=='device-root'&&
    typeof namespace==='string'&&identifier.test(namespace)&&canProtectAppData(owner,namespace));
  const requestAllowed=(owner,namespace,targetSigner)=>targetSigner?namespace==='device-root':namespaceAllowed(owner,namespace);
  const scoped=(owner,row)=>[issuer,vault(owner).vault,row.namespace,...(row.targetSigner?[row.targetSigner]:[])];
  function request(owner,namespace,session,target,targetSigner=null){
    if(!vault(owner)||!requestAllowed(owner,namespace,targetSigner)||!session||!publicKey(target)||targetSigner&&(!publicKey(targetSigner)||signer(owner,targetSigner)))return null;
    return transaction(()=>{
      const time=now();
      query('DELETE FROM protected_requests WHERE expires<=?').run(time);
      if(query('SELECT count(*) AS count FROM protected_requests WHERE owner=?').get(owner).count>=10)return null;
      const id=requestId(),expires=time+lifetime;
      query('INSERT INTO protected_requests VALUES(?,?,?,?,?,?,NULL,?)').run(id,owner,namespace,session,target,expires,targetSigner);
      return {id,expires,target,scope:scoped(owner,{namespace,targetSigner})};
    });
  }
  const currentAuthority=owner=>JSON.parse(query('SELECT authority FROM protected_recovery WHERE owner=?').get(owner)?.authority??'null');
  function validAuthority(value){
    if(!value||Object.keys(value).length!==2||!publicKey(value.signer)||!validEnvelope(value.wrapped,512))return false;
    const length=bytes(value.wrapped.data,512).length;
    // The JCA P-256 PKCS#8 writer omits the optional public point. The
    // authenticated envelope then contains 67 DER bytes and a 16-byte tag.
    // The device still reopens and proves the matching public key.
    return length===83||length>=96;
  }
  function setAuthority(owner,authority){
    if(authority)query('INSERT OR REPLACE INTO protected_recovery VALUES(?,?)').run(owner,JSON.stringify(authority));
  }
  function activate(owner,newId,recovery,newDevice,authority){
    if(!authority&&currentAuthority(owner))throw Error('Recovery authority required.');
    setAuthority(owner,authority);
    query('DELETE FROM protected_recovery_requests WHERE owner=?').run(owner);
    query('DELETE FROM protected_stages WHERE owner=?').run(owner);
    query('UPDATE protected_vaults SET vault=?, recovery=? WHERE owner=?').run(newId,JSON.stringify(recovery),owner);
    query('DELETE FROM protected_requests WHERE owner=?').run(owner);
    query('DELETE FROM protected_revocations WHERE owner=?').run(owner);
    query('DELETE FROM protected_devices WHERE owner=?').run(owner);
    query('INSERT INTO protected_devices VALUES(?,?,?)').run(owner,newDevice,now());
  }
  const staged=stagedRotation({db,query,now,issuer,transaction,activate,signer,vault,usage,namespaceAllowed,validAuthority,
    publicKey,validEnvelope,bytes,matchesSignature,requestId,envelopeSize});
  const documents=protectedDocuments({db,query,now,issuer,transaction,vault,signer,matchesSignature,validEnvelope,remaining,envelopeSize});
  const broker=protectedBroker({db,query,issuer,now,vault,signer,requestId,namespaceAllowed,matchesSignature});
  return {
    staged,
    document:documents.access,
    clearDocuments:documents.clear,
    broker(owner,session,client,action,input){return broker(owner,session,client,action,input,this);},
    unlink(owner,client){
      if(typeof client!=='string'||!identifier.test(client)||['private','device-root'].includes(client))return;
      transaction(()=>{
        query('DELETE FROM protected_leases WHERE owner=? AND client=?').run(owner,client);
        query('DELETE FROM protected_requests WHERE owner=? AND namespace=?').run(owner,client);
        query('DELETE FROM protected_objects WHERE owner=? AND namespace=?').run(owner,client);
        query('DELETE FROM protected_stages WHERE owner=?').run(owner);
      });
    },
    prepareRecovery(owner,session,{id,device}){
      if(!session||!publicKey(device)||vault(owner)?.vault!==id||!currentAuthority(owner)||signer(owner,device))return null;
      const nonce=requestId(),expires=now()+lifetime;
      query('INSERT OR REPLACE INTO protected_recovery_requests VALUES(?,?,?,?,?)').run(owner,session,device,nonce,expires);
      return {id,device,nonce,expires};
    },
    recoverDevice(owner,session,{id,device,nonce,signature,proof}){
      if(!session||!publicKey(device)||bytes(nonce,32)?.length!==32)return false;
      return transaction(()=>{
        const request=query('SELECT * FROM protected_recovery_requests WHERE owner=? AND session=? AND device=? AND nonce=? AND expires>?')
          .get(owner,session,device,nonce,now());
        const authority=currentAuthority(owner);
        if(!request||vault(owner)?.vault!==id||!authority||signer(owner,device))return false;
        const statement=['xcenter-protected-v1','restore device',issuer,id,'device-root',authority.signer,device,nonce,String(request.expires)];
        if(!matchesSignature(publicKey(authority.signer),signature,statement)||!matchesSignature(publicKey(device),proof,statement))return false;
        activate(owner,id,JSON.parse(vault(owner).recovery),device,authority);
        return true;
      });
    },
    create(owner,id,recovery,device,authority){
      if(authority!==undefined&&!validAuthority(authority))return false;
      if(bytes(id,32)?.length!==32||!validEnvelope(recovery,48)||bytes(recovery.data,48)?.length!==48||!publicKey(device))return false;
      return transaction(()=>{
        const created=query('INSERT OR IGNORE INTO protected_vaults VALUES(?,?,?)').run(owner,id,JSON.stringify(recovery));
        if(!created.changes)return false;
        setAuthority(owner,authority);
        query('INSERT INTO protected_devices VALUES(?,?,?)').run(owner,device,now());
        return true;
      });
    },
    info(owner){
      const row=vault(owner);
      if(!row)return null;
      const authority=currentAuthority(owner);
      return {id:row.vault,recovery:JSON.parse(row.recovery),...(authority?{authority}:{})};
    },
    requestWeb:(owner,namespace,session,target)=>request(owner,namespace,session,target),
    requestDevice:(owner,session,target,targetSigner)=>targetSigner&&request(owner,'device-root',session,target,targetSigner),
    pending(owner,device){
      if(!signer(owner,device))return [];
      return query('SELECT id,namespace,target,expires,targetSigner FROM protected_requests WHERE owner=? AND expires>? AND approval IS NULL ORDER BY expires')
        .all(owner,now()).map(row=>({id:row.id,target:row.target,expires:row.expires,scope:scoped(owner,row),mode:row.targetSigner?'device':'web'}));
    },
    decline(owner,{device,id,signature}){
      if(typeof device!=='string'||typeof id!=='string')return false;
      return transaction(()=>{
        const key=signer(owner,device);
        const row=query('SELECT * FROM protected_requests WHERE id=? AND owner=? AND expires>? AND approval IS NULL').get(id,owner,now());
        if(!row||!key||!matchesSignature(key,signature,['xcenter-protected-v1','decline request',
          ...scoped(owner,row),id,row.target,String(row.expires)]))return false;
        return query('DELETE FROM protected_requests WHERE owner=? AND id=? AND approval IS NULL').run(owner,id).changes===1;
      });
    },
    approve(owner,device,approval,signature){
      const key=signer(owner,device);
      const id=approval?.requestId;
      if(!key||typeof id!=='string'||!publicKey(approval?.packet?.sender)||!validEnvelope(approval.packet?.envelope,48)||
        bytes(approval.packet.envelope.data,48)?.length!==48)return false;
      return transaction(()=>{
        const row=query('SELECT * FROM protected_requests WHERE id=? AND owner=? AND expires>? AND approval IS NULL').get(id,owner,now());
        if(!row||!requestAllowed(owner,row.namespace,row.targetSigner)||approval.mode!==(row.targetSigner?'device':'web')||approval.target!==row.target||
          approval.expiry!==row.expires||!same(approval.scope,scoped(owner,row))||
          !matchesSignature(key,signature,signedApproval(approval)))return false;
        const packet={requestId:id,scope:approval.scope,target:row.target,mode:approval.mode,expiry:row.expires,
          packet:{sender:approval.packet.sender,envelope:approval.packet.envelope},signature,device};
        query('UPDATE protected_requests SET approval=? WHERE id=?').run(JSON.stringify(packet),id);
        return true;
      });
    },
    claim(owner,id,session,{signature}={},receiveDevice=false){
      return transaction(()=>{
        const row=query('SELECT * FROM protected_requests WHERE id=? AND owner=? AND session=? AND expires>? AND approval IS NOT NULL')
          .get(id,owner,session,now());
        if(!row||(receiveDevice&&!row.targetSigner)||!requestAllowed(owner,row.namespace,row.targetSigner))return null;
        const approval=JSON.parse(row.approval);
        if(!signer(owner,approval.device))return null;
        if(row.targetSigner){
          const proof=['xcenter-protected-v1','claim device',...approval.scope,row.id,row.target];
          const key=publicKey(row.targetSigner);
          if(!key||!matchesSignature(key,signature,proof))return null;
          if(!signer(owner,row.targetSigner)&&query('SELECT count(*) AS total FROM protected_devices WHERE owner=?').get(owner).total>=8)return null;
          // A paired manager first verifies the packet and reopens its saved
          // keys. The final claim rechecks expiry, approval and revocation.
          if(receiveDevice)return approval;
          query('INSERT OR IGNORE INTO protected_devices VALUES(?,?,?)').run(owner,row.targetSigner,now());
        }
        query('DELETE FROM protected_requests WHERE id=?').run(id);
        return approval;
      });
    },
    rotationSource(owner,{id,device}){
      if(typeof device!=='string'||!signer(owner,device)||vault(owner)?.vault!==id||
        usage.get(owner).bytes>2*1024*1024)return null;
      const rows=query('SELECT namespace,id,revision,envelope FROM protected_objects WHERE owner=? ORDER BY namespace,id LIMIT 2049').all(owner);
      if(rows.length>2048||rows.some(row=>!namespaceAllowed(owner,row.namespace)))return null;
      return {id,objects:rows.map(row=>({...row,envelope:JSON.parse(row.envelope)}))};
    },
    rotate(owner,input){
      const {id,device,replacement,objects,signature}=input;
      if(!replacement||!Array.isArray(objects))return false;
      const {id:newId,recovery,device:newDevice,authority}=replacement;
      if(authority!==undefined&&!validAuthority(authority)||!authority&&currentAuthority(owner))return false;
      if(newId===id||bytes(newId,32)?.length!==32||!publicKey(newDevice)||
        !validEnvelope(recovery,48)||bytes(recovery.data,48)?.length!==48)return false;
      return transaction(()=>{
        const source=this.rotationSource(owner,{id,device});
        if(!source||source.objects.length!==objects.length||signer(owner,newDevice))return false;
        const entries=[];
        for(const [index,row] of source.objects.entries()){
          const next=objects[index];
          if(!next||row.namespace!==next.namespace||row.id!==next.id||row.revision!==next.revision||
            !validEnvelope(next.envelope,envelopeSize)||next.envelope.data.length!==row.envelope.data.length||
            next.envelope.data===row.envelope.data)return false;
          entries.push([row.namespace,row.id,row.revision,next.envelope.iv,next.envelope.data]);
        }
        if(!matchesSignature(signer(owner,device),signature,['xcenter-protected-v1','rotate',issuer,id,device,
          newId,newDevice,recovery.iv,recovery.data,...(authority?[authority.signer,authority.wrapped.iv,authority.wrapped.data]:[]),entries]))return false;
        const update=query('UPDATE protected_objects SET envelope=? WHERE owner=? AND namespace=? AND id=?');
        for(const row of objects)update.run(JSON.stringify(row.envelope),owner,row.namespace,row.id);
        activate(owner,newId,recovery,newDevice,authority);
        return true;
      });
    },
    devices(owner){
      return query('SELECT signer,created FROM protected_devices WHERE owner=? ORDER BY created,signer').all(owner);
    },
    prepareRevocation(owner,device,target){
      if(typeof device!=='string'||typeof target!=='string'||!signer(owner,device)||!signer(owner,target)||device===target)return null;
      const nonce=requestId(),expires=now()+lifetime,scope=[issuer,vault(owner).vault];
      query('INSERT OR REPLACE INTO protected_revocations VALUES(?,?,?,?,?)').run(owner,nonce,device,target,expires);
      return {nonce,target,expires,scope};
    },
    revokeDevice(owner,{nonce,device,signature}){
      if(typeof nonce!=='string'||typeof device!=='string')return false;
      return transaction(()=>{
        const key=signer(owner,device);
        const op=query('SELECT * FROM protected_revocations WHERE owner=? AND nonce=? AND signer=? AND expires>?').get(owner,nonce,device,now());
        if(!key||!op||!matchesSignature(key,signature,['xcenter-protected-v1','revoke device',
          issuer,vault(owner).vault,nonce,op.target,String(op.expires)]))return false;
        query('DELETE FROM protected_revocations WHERE owner=?').run(owner);
        query("DELETE FROM protected_requests WHERE owner=? AND (targetSigner=? OR json_extract(approval,'$.device')=?)").run(owner,op.target,op.target);
        return query('DELETE FROM protected_devices WHERE owner=? AND signer=?').run(owner,op.target).changes===1;
      });
    },
    putObject(owner,{namespace,id,revision,envelope,device,signature}){
      const key=signer(owner,device);
      const current=vault(owner);
      if(!key||!current||!namespaceAllowed(owner,namespace)||typeof id!=='string'||!identifier.test(id)||
        namespace==='private'&&/^(doc|blk)_/.test(id)||
        !Number.isSafeInteger(revision)||revision<1||!validEnvelope(envelope,envelopeSize)||
        !matchesSignature(key,signature,['xcenter-protected-v1','object write',issuer,current.vault,namespace,id,
          String(revision),envelope.iv,envelope.data]))return false;
      return transaction(()=>{
        if(vault(owner)?.vault!==current.vault||!signer(owner,device))return false;
        const previous=query('SELECT revision,length(envelope)+512 AS bytes FROM protected_objects WHERE owner=? AND namespace=? AND id=?').get(owner,namespace,id);
        const sealed=JSON.stringify(envelope);
        const increase=sealed.length+512-(previous?.bytes??0);
        if(revision!==(previous?.revision??0)+1||increase>0&&increase>remaining(owner))return false;
        query(`INSERT INTO protected_objects VALUES(?,?,?,?,?) ON CONFLICT(owner,namespace,id)
          DO UPDATE SET envelope=excluded.envelope,revision=excluded.revision`).run(owner,namespace,id,revision,sealed);
        return true;
      });
    },
    object(owner,namespace,id){
      if(!namespaceAllowed(owner,namespace)||typeof id!=='string'||!identifier.test(id))return null;
      const row=query('SELECT revision,envelope FROM protected_objects WHERE owner=? AND namespace=? AND id=?').get(owner,namespace,id);
      return row?{revision:row.revision,envelope:JSON.parse(row.envelope),sha256:createHash('sha256').update(row.envelope).digest('hex')}:null;
    },
    usage:owner=>usage.get(owner).bytes+documents.reserved(owner),
    removeOwner:owner=>query('DELETE FROM protected_vaults WHERE owner=?').run(owner),
    close:()=>db.close(),
  };
}
