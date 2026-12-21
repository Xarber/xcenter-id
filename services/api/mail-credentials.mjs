import {mailboxSuffix} from './service-domains.mjs';
import {createHash,randomBytes,scrypt,scryptSync,timingSafeEqual,randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {DatabaseSync} from 'node:sqlite';
const derive=promisify(scrypt);
export function openMailCredentials(path,metadata){
 const db=new DatabaseSync(path);db.exec(`PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS mail_credentials(id TEXT PRIMARY KEY,owner TEXT NOT NULL,label TEXT NOT NULL,salt BLOB NOT NULL,hash BLOB NOT NULL,created INTEGER NOT NULL,last_used INTEGER) STRICT;`);
 const rates=new Map();
 function begin(username,password,ip='unknown'){
   const now=Date.now();for(const [key,entry]of rates)if(now>entry.until)rates.delete(key);
   if(typeof username!=='string'||username.length>254||typeof password!=='string'||password.length>256)return null;
   const name=username.trim().toLowerCase().replace(mailboxSuffix,'');
   const key=createHash('sha256').update(JSON.stringify([ip,name])).digest('hex');
   const rate=rates.get(key)??{count:0,until:now+600000};
   const peerKey='ip:'+createHash('sha256').update(String(ip)).digest('hex');
   const peer=rates.get(peerKey)??{count:0,until:now+600000};
   if(rate.count>=15||peer.count>=60||rates.size>=10000)return null;
   rate.count++;rates.set(key,rate);
   peer.count++;rates.set(peerKey,peer);
   const owner=db.prepare('SELECT owner FROM identity_profiles WHERE username=?').get(name)?.owner;
   if(!owner||db.prepare('SELECT 1 FROM account_restrictions WHERE owner=?').get(owner))return null;
   const credentials=db.prepare('SELECT id,salt,hash FROM mail_credentials WHERE owner=?').all(owner);
   return {credentials,accept({id}){
    // A worker may finish after a revoke, account lock, or username change.
    const updated=db.prepare(`UPDATE mail_credentials SET last_used=?
      WHERE owner=? AND id=? AND EXISTS(SELECT 1 FROM identity_profiles WHERE owner=? AND username=?)
      AND EXISTS(SELECT 1 FROM accounts WHERE id=?)
      AND NOT EXISTS(SELECT 1 FROM account_restrictions WHERE owner=?)`).run(Date.now(),owner,id,owner,name,owner,owner);
    if(!updated.changes)return null;
    for(const [bucket,entry] of [[key,rate],[peerKey,peer]]){
     if(rates.get(bucket)===entry&&--entry.count===0)rates.delete(bucket);
    }
    return {owner,id,username:name};
   }};
 }
 return {
  list:owner=>db.prepare('SELECT id,label,created,last_used AS lastUsed FROM mail_credentials WHERE owner=? ORDER BY created DESC').all(owner)
    .map(row=>({...row,label:metadata.readLabel('internet-account',owner,row.id,row.label)})),
  create(owner,label){if(typeof label!=='string'||!label.trim()||label.length>64||/[\p{Cc}\p{Cf}]/u.test(label))throw new Error('Name this app password.');
   if(db.prepare('SELECT count(*) AS n FROM mail_credentials WHERE owner=?').get(owner).n>=10)throw new Error('Revoke an old app password first.');
   if(!metadata)throw Error('Internet Account management requires encrypted storage.');
   const password=randomBytes(32).toString('base64url'),salt=randomBytes(16),id=randomUUID();
   db.prepare('INSERT INTO mail_credentials VALUES(?,?,?,?,?,?,NULL)').run(id,owner,metadata.label('internet-account',owner,id,label.trim()),salt,scryptSync(password,salt,32),Date.now());return {id,password};
  },
  revoke:(owner,id)=>db.prepare('DELETE FROM mail_credentials WHERE owner=? AND id=?').run(owner,id).changes===1,
  valid:(owner,id)=>!!db.prepare('SELECT 1 FROM mail_credentials c JOIN accounts a ON a.id=c.owner WHERE c.owner=? AND c.id=? AND NOT EXISTS(SELECT 1 FROM account_restrictions r WHERE r.owner=c.owner)').get(owner,id),
  authenticate(username,password,ip){
   const attempt=begin(username,password,ip);
   if(!attempt)return null;
   for(const credential of attempt.credentials){
    if(timingSafeEqual(credential.hash,scryptSync(password,credential.salt,32)))return attempt.accept(credential);
   }
   return null;
  },
  async authenticateDav(username,password,ip){
   const attempt=begin(username,password,ip);
   if(!attempt)return null;
   for(const credential of attempt.credentials){
    const candidate=await derive(password,credential.salt,32);
    if(timingSafeEqual(credential.hash,candidate))return attempt.accept(credential);
   }
   return null;
  },
  close(){db.close();},
 };
}
