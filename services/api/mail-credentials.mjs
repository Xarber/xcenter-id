// SPDX-License-Identifier: AGPL-3.0-only
import {mailboxSuffix} from './service-domains.mjs';
import {createHash,randomBytes,scryptSync,timingSafeEqual,randomUUID} from 'node:crypto';
import {DatabaseSync} from './secure-database.mjs';
import {credentialProofs,deriveInternetCredential,CredentialWorkBusy} from './internet-credential-work.mjs';

export function openMailCredentials(path,metadata){
  const db=new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=3000;'+
    'CREATE TABLE IF NOT EXISTS mail_credentials(id TEXT PRIMARY KEY,owner TEXT NOT NULL,label TEXT NOT NULL,salt BLOB NOT NULL,hash BLOB NOT NULL,created INTEGER NOT NULL,last_used INTEGER) STRICT;'+
    'CREATE INDEX IF NOT EXISTS mail_credentials_by_owner ON mail_credentials(owner,created DESC);');
  const rates=new Map(),proofs=credentialProofs();
  const candidates=db.prepare('SELECT id,salt,hash FROM mail_credentials WHERE owner=?');
  const listing=db.prepare('SELECT id,label,created,last_used AS lastUsed FROM mail_credentials WHERE owner=? ORDER BY created DESC');
  const count=db.prepare('SELECT count(*) AS n FROM mail_credentials WHERE owner=?');
  const insert=db.prepare('INSERT INTO mail_credentials SELECT ?,?,?,?,?,?,NULL WHERE (SELECT COUNT(*) FROM mail_credentials WHERE owner=?)<10');
  const revoke=db.prepare('DELETE FROM mail_credentials WHERE owner=? AND id=?');
  // Identity tables may be installed by the account service after this store opens.
  let statements,closed=false;
  function identity(){
    const available='FROM mail_credentials c JOIN accounts a ON a.id=c.owner WHERE c.owner=? AND c.id=? '+
      'AND NOT EXISTS(SELECT 1 FROM account_restrictions r WHERE r.owner=c.owner)';
    const unchanged=available+' AND c.salt=? AND c.hash=? AND EXISTS(SELECT 1 FROM identity_profiles p WHERE p.owner=c.owner AND p.username=?)';
    return statements??={
      owner:db.prepare('SELECT p.owner FROM identity_profiles p WHERE p.username=? AND NOT EXISTS(SELECT 1 FROM account_restrictions r WHERE r.owner=p.owner)'),
      valid:db.prepare('SELECT 1 '+available),
      check:db.prepare('SELECT c.last_used '+unchanged),
      touch:db.prepare('UPDATE mail_credentials SET last_used=? WHERE id=(SELECT c.id '+unchanged+')')
    };
  }
  function begin(username,password,ip='unknown'){
    const now=Date.now();
    // Fixed windows are inserted in deadline order. Successful requests never
    // extend the window or clear failures from another pending attempt.
    for(const [key,entry]of rates){
      if(now<=entry.until)break;
      rates.delete(key);
    }
    if(closed||typeof username!=='string'||username.length>254||typeof password!=='string'||password.length>256)return null;
    const name=username.trim().toLowerCase().replace(mailboxSuffix,'');
    const key=createHash('sha256').update(JSON.stringify([ip,name])).digest('hex');
    const rate=rates.get(key)??{count:0,until:now+600000};
    const peerKey='ip:'+createHash('sha256').update(String(ip)).digest('hex');
    const peer=rates.get(peerKey)??{count:0,until:now+600000};
    if(rate.count>=15||peer.count>=60||rates.size>=10000)return null;
    rate.count++;rates.set(key,rate);
    peer.count++;rates.set(peerKey,peer);
    const owner=identity().owner.get(name)?.owner;
    if(!owner)return null;
    function release(){
      for(const [bucket,entry] of [[key,rate],[peerKey,peer]]){
        if(rates.get(bucket)===entry&&--entry.count===0)rates.delete(bucket);
      }
    }
    return {owner,name,credentials:candidates.all(owner),release,accept({id,hash,salt}){
      if(closed)return null;
      // Re-read even on a warm match. A separate service can revoke access,
      // replace credentials, rename or restrict the account during verification.
      const current=identity().check.get(owner,id,salt,hash,name);
      if(!current)return null;
      const used=Date.now();
      if((!current.last_used||used-current.last_used>=60000)&&
         !identity().touch.run(used,owner,id,salt,hash,name).changes)return null;
      release();
      return {owner,id,username:name};
    }};
  }
  async function authenticateAsync(username,password,ip){
    const attempt=begin(username,password,ip);
    if(!attempt)return null;
    try{
      const credential=await proofs.match(attempt,password);
      return credential?attempt.accept(credential):null;
    }catch(error){
      if(error instanceof CredentialWorkBusy)attempt.release();
      throw error;
    }
  }
  function issue(owner,label){
    if(typeof label!=='string'||!label.trim()||label.length>64||/[\p{Cc}\p{Cf}]/u.test(label))throw Error('Name this app password.');
    if(count.get(owner).n>=10)throw Error('Revoke an old app password first.');
    if(!metadata)throw Error('Internet Account management requires encrypted storage.');
    const password=randomBytes(32).toString('base64url'),salt=randomBytes(16),id=randomUUID();
    return {password,salt,save(hash){
      try{
        const encrypted=metadata.label('internet-account',owner,id,label.trim());
        if(!insert.run(id,owner,encrypted,salt,hash,Date.now(),owner).changes)throw Error('Revoke an old app password first.');
        return {id,password};
      }finally{hash.fill(0);}
    }};
  }
  return {
    list:owner=>listing.all(owner).map(row=>({...row,label:metadata.readLabel('internet-account',owner,row.id,row.label)})),
    create(owner,label){
      const request=issue(owner,label);
      return request.save(scryptSync(request.password,request.salt,32));
    },
    async createForSession(owner,label,confirm){
      const request=issue(owner,label);
      const hash=await deriveInternetCredential(request.password,request.salt,32);
      try{
        if(confirm()!==true)throw Error('Confirm your identity to continue.');
        return request.save(hash);
      }
      finally{hash.fill(0);}
    },
    revoke(owner,id){
      if(!revoke.run(owner,id).changes)return false;
      proofs.revoke(id);
      return true;
    },
    valid:(owner,id)=>!closed&&!!identity().valid.get(owner,id),
    // Retained for synchronous, non-network callers. All listeners use workers.
    authenticate(username,password,ip){
      const attempt=begin(username,password,ip);
      if(!attempt)return null;
      for(const credential of attempt.credentials){
        const value=scryptSync(password,credential.salt,32);
        try{if(timingSafeEqual(credential.hash,value))return attempt.accept(credential);}
        finally{value.fill(0);}
      }
      return null;
    },
    authenticateAsync,authenticateDav:authenticateAsync,
    close(){closed=true;proofs.close();rates.clear();db.close();}
  };
}
