// SPDX-License-Identifier: AGPL-3.0-only
// Web, IMAP and inbound SMTP all have the private mail configuration.
// Use distinct, domain-separated keys for routing and authenticated display.
import {createHmac,hkdfSync} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

const tables=['verified_emails','email_verifications','account_email_addresses','inbound_verifications',
  'inbound_verification_results','email_signin_preferences','email_signins'];
const has=(db,table)=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table);
const kind='email-address-v1';
const invalid=()=>new Error('Account email directory unavailable. Check storage format and mail configuration.');
const legacy=Object.freeze({
  sealed:false,
  lookup:value=>value,
  read:(_owner,value)=>value,
  write:(owner,value,save)=>save(value),
  reveal:(_owner,row)=>row,
});

export function emailDirectoryKey(config){
  // An outgoing-only relay may have no local mailbox or shared storage key.
  if(!config||(config.storageKey===undefined&&!config.inboundDomains?.length&&!config.inboundVerification))return;
  if(typeof config.storageKey!=='string'||!/^[a-fA-F0-9]{64}$/.test(config.storageKey))throw invalid();
  return Buffer.from(hkdfSync('sha256',Buffer.from(config.storageKey,'hex'),'','xcenter.account.emails.v1',32));
}

// Initialize only before first use of a fresh store, or in a transaction on
// the offline staging copy. An existing service never changes format on open.
export function emailDirectory(db,key,{initialize=false}={}){
  const exists=has(db,'account_email_directory');
  if(!exists&&!initialize)return legacy;
  if(!(key instanceof Uint8Array)||key.length!==32)throw invalid();
  const indexKey=hkdfSync('sha256',key,'','xcenter.account.emails.index.v1',32);
  const seal=accountMetadata(key);
  const mac=value=>createHmac('sha256',indexKey).update(value).digest('base64url');
  const lookup=value=>value?'!'+mac('address:'+value):value;
  const proof=mac('email directory v1');
  if(!exists){
    db.exec(`CREATE TABLE account_email_directory(
      owner TEXT NOT NULL, token TEXT NOT NULL, sealed TEXT NOT NULL, bytes INTEGER NOT NULL,
      PRIMARY KEY(owner,token)) STRICT;`);
    db.prepare("INSERT INTO account_email_directory VALUES('','',?,0)").run(proof);
  }
  const get=db.prepare('SELECT sealed,bytes FROM account_email_directory WHERE owner=? AND token=?');
  if(get.get('','')?.sealed!==proof)throw invalid();
  function read(owner,token){
    if(token===undefined||token===null||token==='')return token;
    const saved=get.get(owner,token);
    if(!owner||!saved||!seal.sealedLabel(saved.sealed))throw invalid();
    const address=seal.readLabel(kind,owner,token,saved.sealed);
    if(typeof address!=='string'||lookup(address)!==token||Buffer.byteLength(address)!==saved.bytes)throw invalid();
    return address;
  }
  function remember(owner,address){
    if(!owner||typeof address!=='string'||!address.includes('@')||address.length>254||address!==address.toLowerCase())throw invalid();
    const token=lookup(address);
    if(!get.get(owner,token)){
      const sealed=seal.label(kind,owner,token,address);
      db.prepare('INSERT INTO account_email_directory VALUES(?,?,?,?)').run(owner,token,sealed,Buffer.byteLength(address));
    }
    if(read(owner,token)!==address)throw invalid();
    return token;
  }
  function write(owner,address,save){
    // Writers are synchronous. Nothing can commit an orphaned display value.
    db.exec('SAVEPOINT email_directory_write');
    try{
      const result=save(remember(owner,address));
      if(typeof result?.then==='function')throw invalid();
      db.exec('RELEASE email_directory_write');
      return result;
    }catch(error){
      db.exec('ROLLBACK TO email_directory_write; RELEASE email_directory_write');
      throw error;
    }
  }
  function reveal(owner,row){
    return row?{...row,address:read(owner,row.address)}:row;
  }
  return {sealed:true,lookup,read,write,reveal};
}

export function initializeEmailDirectory(db,key){
  if(!key||has(db,'verified_emails')||has(db,'account_email_directory'))return;
  db.exec('BEGIN IMMEDIATE');
  try{
    if(!has(db,'verified_emails')&&!has(db,'account_email_directory')){
      for(const name of tables)if(has(db,name)&&db.prepare('SELECT 1 FROM '+name+' LIMIT 1').get())throw invalid();
      emailDirectory(db,key,{initialize:true});
    }
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}

// Never accept a raw address from an outdated writer. Remove its sealed label
// only after this owner's final reference is gone, including account removal.
export function installEmailGuards(db){
  const unused=tables.map(name=>'NOT EXISTS(SELECT 1 FROM '+name+' WHERE owner=OLD.owner AND address=OLD.address)').join(' AND ');
  for(const name of tables){
    if(!has(db,name))throw invalid();
    for(const action of ['INSERT','UPDATE OF address,owner']){
      const id=name+'_protect_'+action.split(' ')[0];
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${id} BEFORE ${action} ON ${name}
        WHEN NOT EXISTS (SELECT 1 FROM account_email_directory WHERE owner=NEW.owner AND token=NEW.address AND owner<>'')
        BEGIN SELECT RAISE(ABORT,'Account address binding required'); END;`);
    }
    for(const action of ['DELETE','UPDATE OF address,owner']){
      const id=name+'_forget_'+action.split(' ')[0];
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${id} AFTER ${action} ON ${name} WHEN OLD.address<>''
        BEGIN DELETE FROM account_email_directory WHERE owner=OLD.owner AND token=OLD.address AND ${unused}; END;`);
    }
  }
}

export function stageEmailDirectory(db,key){
  if(!db.isTransaction||!key)throw invalid();
  const sealed=has(db,'account_email_directory');
  const directory=emailDirectory(db,key,{initialize:true});
  let changed=0;
  for(const name of tables){
    if(!has(db,name))throw invalid();
    const page=db.prepare('SELECT rowid,owner,address FROM '+name+' WHERE rowid>=? ORDER BY rowid LIMIT 128');
    const save=db.prepare('UPDATE '+name+' SET address=? WHERE rowid=?');
    const read=db.prepare('SELECT address FROM '+name+' WHERE rowid=?');
    let after=Number.MIN_SAFE_INTEGER;
    for(;;){
      const rows=page.all(after);
      if(!rows.length)break;
      for(const row of rows){
        const {owner,address,rowid}=row;
        if(!Number.isSafeInteger(rowid+1))throw invalid();
        after=rowid+1;
        if(name==='email_signins'&&!address)continue; // expired pre-selection challenges
        if(sealed){directory.read(owner,address);continue;}
        directory.write(owner,address,token=>{
          if(save.run(token,rowid).changes!==1||directory.read(owner,read.get(rowid).address)!==address)throw invalid();
        });
        changed++;
      }
    }
  }
  installEmailGuards(db);
  return changed;
}
