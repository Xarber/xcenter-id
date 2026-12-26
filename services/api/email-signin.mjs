import {emailDirectory} from './email-directory.mjs';
import {mailboxHost} from './service-domains.mjs';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const lifetime=5*60_000;
const minute=60_000;
const nonce=()=>randomBytes(32).toString('base64url');
const validTicket=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const proofHash=value=>createHash('sha256').update(value).digest('hex');
const failure=(status,error)=>({status,error});
const unavailable=()=>failure(401,'The sign-in request is incorrect, expired or unavailable. Request a new code or use a passkey.');
const lockedMessage='Email sign-in attempts exceeded the limit. Unlock your account with a passkey or contact support.';

export function openEmailSignIn(db,{send,secret,directory=emailDirectory(db),incoming=false,now=Date.now,eligible=()=>true,onLock=()=>{}}) {
  db.exec('BEGIN IMMEDIATE');
  try{
    db.exec(`CREATE TABLE IF NOT EXISTS email_signins(
    owner TEXT PRIMARY KEY REFERENCES accounts(id), ticket TEXT NOT NULL UNIQUE,
    digest BLOB NOT NULL, channel TEXT NOT NULL, attempts INTEGER NOT NULL,
    created INTEGER NOT NULL, expires INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS email_signin_preferences(owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,address TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS email_signin_limits(owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    day INTEGER NOT NULL,requests INTEGER NOT NULL,failed INTEGER NOT NULL,locked INTEGER NOT NULL,last_request INTEGER NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS email_signin_sessions(hash TEXT PRIMARY KEY) STRICT;`);
  const columns=new Set(db.prepare('PRAGMA table_info(email_signins)').all().map(column=>column.name));
  for(const [name,definition] of [['address',"TEXT NOT NULL DEFAULT ''"],['method',"TEXT NOT NULL DEFAULT 'code'"],['proof','TEXT'],['approved','INTEGER NOT NULL DEFAULT 0']]){
    if(!columns.has(name))db.exec('ALTER TABLE email_signins ADD COLUMN '+name+' '+definition);
  }
    const preferences=new Set(db.prepare('PRAGMA table_info(email_signin_preferences)').all().map(column=>column.name));
    if(!preferences.has('otp_enabled'))db.exec('ALTER TABLE email_signin_preferences ADD COLUMN otp_enabled INTEGER NOT NULL DEFAULT 1');
    if(!preferences.has('incoming_enabled'))db.exec('ALTER TABLE email_signin_preferences ADD COLUMN incoming_enabled INTEGER NOT NULL DEFAULT 0');
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS email_signins_incoming_proof ON email_signins(proof) WHERE proof IS NOT NULL;
      CREATE INDEX IF NOT EXISTS email_signin_request_time ON email_signin_limits(last_request);
      UPDATE email_signins SET expires=0 WHERE address='' AND expires>0;`);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  // Older challenges have no selected address. They cannot be redeemed under the new policy.
  const recent=db.prepare('SELECT * FROM email_signin_limits WHERE owner=?');
  const total=db.prepare('SELECT count(*) AS count FROM email_signin_limits WHERE last_request>?');
  const save=db.prepare(`INSERT INTO email_signins(owner,ticket,digest,channel,attempts,created,expires,address,method,proof,approved)
    VALUES (?,?,?,?,?,?,?,?,?,?,0) ON CONFLICT(owner) DO UPDATE SET ticket=excluded.ticket,digest=excluded.digest,
    channel=excluded.channel,attempts=excluded.attempts,created=excluded.created,expires=excluded.expires,
    address=excluded.address,method=excluded.method,proof=excluded.proof,approved=0`);
  const used=db.prepare('UPDATE email_signins SET expires=0,proof=NULL,approved=0 WHERE ticket=?');
  const hash=(ticket,code)=>createHmac('sha256',secret).update(ticket+':'+code).digest();
  const transaction=work=>{
    db.exec('BEGIN IMMEDIATE');
    try{const result=work();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  };
  const requestRecord=db.prepare(`INSERT INTO email_signin_limits VALUES(?,?,1,0,0,?)
    ON CONFLICT(owner) DO UPDATE SET requests=CASE WHEN day=excluded.day THEN requests+1 ELSE 1 END,
    day=excluded.day,last_request=excluded.last_request`);
  const records=db.prepare('SELECT * FROM email_signins WHERE ticket=? AND channel=? AND expires>? AND attempts>0');
  const lookup={get(...args){
    const row=records.get(...args);
    return row?directory.reveal(row.owner,row):row;
  }};
  const failAttempt=db.prepare('UPDATE email_signin_limits SET failed=failed+1 WHERE owner=? RETURNING failed');
  const expireOwner=db.prepare('UPDATE email_signins SET expires=0,proof=NULL,approved=0 WHERE owner=?');
  return {
    enabled:!!send||incoming,
    outgoing:!!send,
    incoming,
    selected:owner=>directory.read(owner,db.prepare('SELECT address FROM email_signin_preferences WHERE owner=?').get(owner)?.address),
    methodEnabled(owner,method){const preference=db.prepare('SELECT otp_enabled,incoming_enabled FROM email_signin_preferences WHERE owner=?').get(owner);
      return method==='incoming'?preference?.incoming_enabled===1:preference?.otp_enabled===1;},
    canRequest(owner){const state=recent.get(owner);return !state?.locked&&(state?.day!==Math.floor(now()/86400_000)||state.requests<3);},
    configure(owner,address,method='code',enabled=!!address){
      transaction(()=>{
        const previous=db.prepare('SELECT * FROM email_signin_preferences WHERE owner=?').get(owner);
        const selected=directory.lookup(address)??previous?.address;
        const otp=method==='code'?Number(enabled):previous?.otp_enabled??0;
        const incoming=method==='incoming'?Number(enabled):previous?.incoming_enabled??0;
        if(selected&&(otp||incoming))db.prepare(`INSERT INTO email_signin_preferences(owner,address,otp_enabled,incoming_enabled) VALUES(?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET address=excluded.address,otp_enabled=excluded.otp_enabled,incoming_enabled=excluded.incoming_enabled`).run(owner,selected,otp,incoming);
        else db.prepare('DELETE FROM email_signin_preferences WHERE owner=?').run(owner);
        expireOwner.run(owner);
      });
    },
    isLocked:owner=>recent.get(owner)?.locked===1,
    // Called inside the administrator/passkey transaction. Preserve the daily issuance limit.
    resetFailures(owner){db.prepare('UPDATE email_signin_limits SET failed=0,locked=0 WHERE owner=?').run(owner);expireOwner.run(owner);},
    discard(owner){expireOwner.run(owner);},
    async start(owner,address,channel,method='code'){
      if(method==='code'&&!send||method==='incoming'&&!incoming)return failure(503,'This email sign-in method is unavailable. Use a passkey.');
      if(!['code','incoming'].includes(method))return failure(422,'Choose a sign-in method.');
      const timestamp=now(),day=Math.floor(timestamp/86400_000),ticket=nonce();
      const code=method==='code'?String(randomInt(1_000_000)).padStart(6,'0'):nonce();
      const expires=timestamp+lifetime;
      const result=transaction(()=>{
        const state=recent.get(owner);
        if(state?.locked)return failure(423,lockedMessage);
        if(!eligible(owner,address,method))return failure(403,'Email sign-in is unavailable. Use a passkey.');
        if(state?.day===day&&state.requests>=3)return failure(429,'Daily email sign-in limit reached. Use a passkey or contact support.');
        if(state&&timestamp-state.last_request<minute||total.get(timestamp-minute).count>=25)return failure(429,'Wait a minute before requesting another code.');
        requestRecord.run(owner,day,timestamp);
        save.run(owner,ticket,hash(ticket,code),channel,3,timestamp,expires,directory.lookup(address),method,method==='incoming'?proofHash(code):null);
        return {ticket};
      });
      if(result.error)return result;
      if(method==='incoming'){
        const recipient=('verify@'+mailboxHost);
        const subject='X-Center ID email sign-in '+code;
        const text='Hello X-Center ID,\n\nI am sending this message from '+address+
          ' to approve the X-Center ID sign-in I just started.\n\nVerification code: '+code+
          '\n\nSend this email from '+address+' with the subject unchanged. This request expires in 5 minutes. Only send it if you initiated this sign-in on your own device. Never forward or send a code supplied by someone else.\n';
        return {method:'incoming',ticket,expires,mailto:'mailto:'+recipient+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(text)};
      }
      try{await send({address,code});}
      catch{used.run(ticket);return failure(503,'Could not send a code. You can sign in with a passkey.');}
      return {method:'email',ticket,expires};
    },
    finish(ticket,code,channel){
      if(!validTicket(ticket)||typeof code!=='string'||!/^\d{6}$/.test(code))return unavailable();
      return transaction(()=>{
        const row=lookup.get(ticket,channel,now());
        if(!row||row.method!=='code'||!row.address||!eligible(row.owner,row.address,row.method))return unavailable();
        if(timingSafeEqual(row.digest,hash(ticket,code))){used.run(ticket);return {owner:row.owner};}
        const remaining=row.attempts-1;
        db.prepare('UPDATE email_signins SET attempts=? WHERE ticket=?').run(remaining,ticket);
        const {failed}=failAttempt.get(row.owner);
        if(failed>=5){
          db.prepare('UPDATE email_signin_limits SET locked=1 WHERE owner=?').run(row.owner);
          expireOwner.run(row.owner);onLock(row.owner);
          return failure(423,lockedMessage);
        }
        if(!remaining){used.run(ticket);return failure(401,'This code expired after three incorrect attempts. Request another code or use a passkey.');}
        return failure(401,'Incorrect code. '+remaining+' attempt'+(remaining===1?'':'s')+' remaining for this code.');
      });
    },
    finishIncoming(ticket,channel){
      if(!validTicket(ticket))return unavailable();
      const pending=lookup.get(ticket,channel,now());
      if(!pending||pending.method!=='incoming'||!eligible(pending.owner,pending.address,pending.method))return unavailable();
      if(!pending.approved)return {pending:true};
      return transaction(()=>{
        const row=lookup.get(ticket,channel,now());
        if(!row||row.method!=='incoming'||!eligible(row.owner,row.address,row.method))return unavailable();
        if(!row.approved)return {pending:true};
        used.run(ticket);
        return {owner:row.owner};
      });
    },
  };
}

// Called by the verified inbound mail path with the authenticated exact sender and subject code.
export function incomingSignInRequest(db,code,from,now=Date.now()){
  if(!validTicket(code)||!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='email_signin_preferences'").get())return null;
  return db.prepare(`SELECT s.owner,s.ticket FROM email_signins s JOIN email_signin_preferences p ON p.owner=s.owner AND p.address=s.address AND p.incoming_enabled=1
    JOIN verified_emails v ON v.owner=s.owner AND v.address=s.address
    WHERE s.proof=? AND s.address=? AND s.method='incoming' AND s.approved=0 AND s.expires>? AND s.attempts>0 AND v.verified>0
    AND NOT EXISTS (SELECT 1 FROM account_restrictions r WHERE r.owner=s.owner)`).get(proofHash(code),from,now)??null;
}

export function approveIncomingSignIn(db,code,from){
  db.exec('BEGIN IMMEDIATE');
  try{
    const row=incomingSignInRequest(db,code,from);
    const accepted=!!row&&db.prepare('UPDATE email_signins SET approved=1,proof=NULL WHERE ticket=?').run(row.ticket).changes===1;
    db.exec('COMMIT');return accepted;
  }catch(error){db.exec('ROLLBACK');throw error;}
}
