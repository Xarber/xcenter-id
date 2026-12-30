import {aliasAddress,mailRoot,mailboxHost,maskedHost,identityDomain} from './service-domains.mjs';
import {matchAdminQuery,nextSearchBatch} from './admin-search.mjs';
import {mailFolderLabels} from './mail-folder-labels.mjs';
import {createPreviewBatches} from './mail-preview-batches.mjs';
import {createMailPreviewCache} from './mail-preview-cache.mjs';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { DatabaseSync } from './secure-database.mjs';
import { simpleParser } from 'mailparser';
import { convert } from 'html-to-text';

const supportOwner='@xcenter-support';
const externalSupportOwner='@xcenter-support-email';

export function openMailStore({ accountsPath, mailPath, configuration,accountService }) {
  const key = Buffer.from(configuration.storageKey ?? '', 'hex');
  if (key.length !== 32) throw new Error('Mail storage requires a 32-byte key');
  const domains = new Set(configuration.inboundDomains ?? []);
  if (!domains.size || [...domains].some((value) => ![mailRoot,mailboxHost,maskedHost].includes(value))) {
    throw new Error('Invalid inbound mail domain');
  }
  const accounts = new DatabaseSync(accountsPath, { readOnly:true });
  const legacy=new Map(Object.entries(configuration.legacyInboundDomains??{}));
  for(const [old,target] of legacy){
    if(!/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/.test(old)||domains.has(old)||!domains.has(target))
      throw new Error('Invalid legacy mail routing');
  }
  const supportAddresses=new Set(configuration.supportAddresses??[]);
  if([...supportAddresses].some(address=>![('support@'+identityDomain),'support@'+mailRoot].includes(address)))
    throw new Error('Invalid support mail address');
  const db = new DatabaseSync(mailPath);
  const fresh=!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='mail_folders'").get();
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS mail_items(uid INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,folder TEXT NOT NULL DEFAULT 'INBOX',flags TEXT NOT NULL DEFAULT '[]') STRICT;
    CREATE TABLE IF NOT EXISTS mail_folders(owner TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(owner,name)) STRICT;
    CREATE TABLE IF NOT EXISTS mail_subscriptions(owner TEXT NOT NULL,name TEXT NOT NULL,subscribed INTEGER NOT NULL,PRIMARY KEY(owner,name)) STRICT;
    CREATE TABLE IF NOT EXISTS mail_metadata(name TEXT PRIMARY KEY,value INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS mail_draft_receipts(
      owner TEXT NOT NULL,operation TEXT NOT NULL,issued INTEGER NOT NULL,proof BLOB NOT NULL,id TEXT NOT NULL,
      PRIMARY KEY(owner,operation)
    ) STRICT, WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS draft_receipts_by_age ON mail_draft_receipts(issued);
    INSERT OR IGNORE INTO mail_metadata VALUES('uidvalidity',CAST(strftime('%s','now') AS INTEGER));
    CREATE TABLE IF NOT EXISTS inbox_trust(id TEXT PRIMARY KEY,verified INTEGER NOT NULL,admin INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS aliases (id TEXT PRIMARY KEY, owner TEXT NOT NULL, client TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, UNIQUE(owner,client)) STRICT;
    CREATE TABLE IF NOT EXISTS premium_aliases (id TEXT PRIMARY KEY, owner TEXT NOT NULL, client TEXT NOT NULL,
      UNIQUE(owner,client)) STRICT;
    CREATE TABLE IF NOT EXISTS revoked_premium_aliases (id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, owner TEXT NOT NULL, received INTEGER NOT NULL,
      size INTEGER NOT NULL, envelope BLOB NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS inbox_delivery ON inbox(owner,received DESC,id,size);
    CREATE TABLE IF NOT EXISTS support_requests(id TEXT PRIMARY KEY, owner TEXT NOT NULL,
      created INTEGER NOT NULL, replied INTEGER) STRICT;
    CREATE INDEX IF NOT EXISTS support_requests_owner ON support_requests(owner,created);
    CREATE TABLE IF NOT EXISTS support_external_deliveries(id TEXT PRIMARY KEY,status TEXT NOT NULL,updated INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS support_replies(request TEXT PRIMARY KEY, reply TEXT NOT NULL) STRICT;
  `);
  // Only legacy mailboxes predate mail_items. Re-inserting every ID on each
  // connection consumes AUTOINCREMENT values even when all inserts conflict.
  if(!db.prepare("SELECT 1 FROM mail_metadata WHERE name='itemsIndexed'").get()){
    transaction(()=>{
      if(db.prepare("INSERT OR IGNORE INTO mail_metadata VALUES('itemsIndexed',1)").run().changes){
        db.exec(`INSERT INTO mail_items(id) SELECT i.id FROM inbox i
          WHERE NOT EXISTS(SELECT 1 FROM mail_items m WHERE m.id=i.id) ORDER BY i.received,i.id`);
      }
      return true;
    });
  }
  db.exec(`CREATE TRIGGER IF NOT EXISTS mail_inbox_cleanup AFTER DELETE ON inbox BEGIN
    DELETE FROM mail_items WHERE id=OLD.id;
    DELETE FROM inbox_trust WHERE id=OLD.id;
  END;`);
  db.prepare("INSERT OR IGNORE INTO mail_metadata VALUES('sealedFolders',?)")
    .run(Number(configuration.sealFolderNames??fresh));
  if(configuration.sealFolderNames===true)db.exec("UPDATE mail_metadata SET value=1 WHERE name='sealedFolders' AND value=0");
  const labels=mailFolderLabels(db,key,db.prepare("SELECT value FROM mail_metadata WHERE name='sealedFolders'").get().value===1);
  const alias = db.prepare('SELECT id FROM aliases WHERE owner=? AND client=? AND active=1');
  const insertAlias = db.prepare('INSERT INTO aliases (id,owner,client) VALUES (?,?,?) ON CONFLICT(owner,client) DO NOTHING');
  const resolveAlias = db.prepare('SELECT owner FROM aliases WHERE id=? AND active=1');
  const premiumAlias = db.prepare('SELECT id FROM premium_aliases WHERE owner=? AND client=?');
  const standardForOwner = db.prepare('SELECT id,client,active FROM aliases WHERE owner=? ORDER BY id');
  const premiumForOwner = db.prepare(`SELECT id,client,id NOT IN (SELECT id FROM revoked_premium_aliases) AS active
    FROM premium_aliases WHERE owner=? ORDER BY id`);
  const revokeStandard = db.prepare('UPDATE aliases SET active=0 WHERE id=? AND owner=?');
  const revokePremium = db.prepare('INSERT OR IGNORE INTO revoked_premium_aliases SELECT id FROM premium_aliases WHERE id=? AND owner=?');
  const premiumRevoked = db.prepare('SELECT 1 FROM revoked_premium_aliases WHERE id=?');
  const insertPremium = db.prepare('INSERT OR IGNORE INTO premium_aliases VALUES (?,?,?)');
  const resolvePremium = db.prepare('SELECT owner FROM premium_aliases WHERE id=? AND id NOT IN (SELECT id FROM revoked_premium_aliases)');
  const given = ['mira','nova','leo','luca','thea','noa','iris','elio','aya','max'];
  const surnames = ['reed','hale','woods','mason','stone','lane','cove','park','hart','brooks'];
  const lookup = accounts.prepare('SELECT owner FROM identity_profiles WHERE username=?');
  const username = accounts.prepare('SELECT username FROM identity_profiles WHERE owner=?');
  const add = db.prepare('INSERT INTO inbox VALUES (?,?,?,?,?)');
  const count = db.prepare('SELECT total(size) AS bytes,count(*) AS messages FROM inbox WHERE owner=?');
  // Start with just one owner's covering index. A global IN (SELECT ... WHERE
  // folder='INBOX') builds a work table as large as the entire mail service.
  const inboxPage = `SELECT i.id,i.received,i.size FROM inbox i WHERE i.owner=?
    AND EXISTS(SELECT 1 FROM mail_items m WHERE m.id=i.id AND m.folder='INBOX')`;
  const orderPage = ' ORDER BY i.received DESC,i.id LIMIT 101';
  const list = db.prepare(inboxPage+orderPage);
  const older = db.prepare(inboxPage+' AND (i.received<? OR (i.received=? AND i.id>?))'+orderPage);
  const remove = db.prepare('DELETE FROM inbox WHERE owner=? AND id=?');
  const removeFromFolder=db.prepare('DELETE FROM inbox WHERE owner=? AND id=? AND EXISTS(SELECT 1 FROM mail_items m WHERE m.id=inbox.id AND m.folder=?)');
  const trust=db.prepare('SELECT t.verified,t.admin FROM inbox i JOIN inbox_trust t ON t.id=i.id WHERE i.owner=? AND i.id=?');
  const badgeRows=db.prepare(`SELECT t.id,t.verified,t.admin FROM json_each(?) j
    CROSS JOIN inbox_trust t ON t.id=j.value CROSS JOIN inbox i ON i.id=t.id AND i.owner=?`);
  const inventory=db.prepare(`SELECT m.uid,m.folder,m.flags,i.id,i.received,i.size FROM inbox i
    JOIN mail_items m ON m.id=i.id WHERE i.owner=? ORDER BY i.received DESC,i.id LIMIT 1000`);
  // The dashboard applies its own stable sort. Use the covering delivery
  // order here and leave UID ordering in folderList for IMAP clients.
  inventory.raw(true);
  // Readers arriving in one event-loop turn can share the raw SQLite
  // tuples. Never retain a decoded label, body, search or badge. Flags
  // are parsed afresh for each caller. Neither IMAP nor a second process
  // may leave stale rows in the next request, even within the same turn.
  const scanRevision=db.prepare('SELECT total_changes() AS local, data_version AS external FROM pragma_data_version');
  const scans=new Map();
  let endOfTurn;
  function discardScans(){
    if(endOfTurn)clearImmediate(endOfTurn);
    endOfTurn=null;
    scans.clear();
  }
  function scan(owner){
    if(db.isTransaction)return inventory.all(owner);
    const {local,external}=scanRevision.get();
    const entry=scans.get(owner);
    if(entry?.local===local&&entry.external===external)return entry.rows;
    const rows=inventory.all(owner);
    if(scans.size<16||entry){
      scans.set(owner,{local,external,rows});
      endOfTurn??=setImmediate(discardScans);
    }
    return rows;
  }
  const folderList=db.prepare(`SELECT m.uid,m.flags,i.id,i.received,i.size FROM inbox i
    JOIN mail_items m ON m.id=i.id WHERE i.owner=? AND m.folder=? ORDER BY m.uid LIMIT 1000`);
  const setFlags=db.prepare('UPDATE mail_items SET flags=? WHERE id=? AND EXISTS(SELECT 1 FROM inbox i WHERE i.id=mail_items.id AND i.owner=?)');
  const get = db.prepare('SELECT * FROM inbox WHERE owner=? AND id=?');
  const previews=createMailPreviewCache();

  const legacyPremiumName=db.prepare('SELECT 1 FROM premium_aliases WHERE id=? UNION SELECT 1 FROM revoked_premium_aliases WHERE id=?');
  function resolveRecipient(value) {
    if(supportAddresses.has(value.toLowerCase()))return externalSupportOwner;
    const match = /^([a-z0-9_-][a-z0-9._-]{1,62})@([a-z0-9.-]+)$/i.exec(value);
    if (!match) return null;
    const local = match[1].toLowerCase();
    const host=match[2].toLowerCase();
    const domain=legacy.get(host)??host;
    if(supportAddresses.has(local+'@'+domain))return externalSupportOwner;
    if (!domains.has(domain)) return null;
    if (domain === maskedHost) {
      const owner=(domain===maskedHost?resolveAlias:resolvePremium).get(local)?.owner;
      return owner&&username.get(owner)&&!accounts.prepare('SELECT 1 FROM account_restrictions WHERE owner=?').get(owner)?owner:null;
    }
    const owner=lookup.get(local)?.owner??(domain===mailboxHost?resolvePremium.get(local)?.owner:undefined)??accounts.prepare('SELECT owner FROM mailbox_aliases WHERE local=? AND active=1').get(local)?.owner;
    return owner&&username.get(owner)&&!accounts.prepare('SELECT 1 FROM account_restrictions WHERE owner=?').get(owner)?owner:null;
  }

  function context(id,owner) { return Buffer.from(JSON.stringify(['authnjs.mail.v1',id,owner])); }
  function deliver(owner,content,trust,received=Date.now()) {
    const used = count.get(owner);
    if (used.bytes + content.length > 64 * 1024 * 1024 || used.messages >= 1000) return null;
    const id = randomUUID();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(context(id,owner));
    const ciphertext = Buffer.concat([cipher.update(content),cipher.final()]);
    add.run(id,owner,received,content.length,Buffer.concat([nonce,cipher.getAuthTag(),ciphertext]));
    if(trust?.verified||trust?.admin)db.prepare('INSERT INTO inbox_trust VALUES(?,?,?)').run(id,Number(!!trust.verified),Number(!!trust.admin));
    db.prepare('INSERT INTO mail_items(id) VALUES(?)').run(id);
    return id;
  }
  function retrieve(owner,id) {
    const row = get.get(owner,id);
    if (!row) return null;
    const packed = Buffer.from(row.envelope.buffer,row.envelope.byteOffset,row.envelope.byteLength);
    const cipher = createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
    cipher.setAAD(context(id,owner));
    cipher.setAuthTag(packed.subarray(12,28));
    return Buffer.concat([cipher.update(packed.subarray(28)),cipher.final()]);
  }
  function preview(owner,id){
    const raw=retrieve(owner,id);
    return raw?previews.read(owner,id,raw):null;
  }
  const batches=createPreviewBatches(db,preview);
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result=work();
      db.exec(result?'COMMIT':'ROLLBACK');
      return result;
    } catch(error){db.exec('ROLLBACK');throw error;}
  }

  return {
    removeAccount(owner){
      db.exec('BEGIN IMMEDIATE');
      try{
        db.prepare('DELETE FROM mail_items WHERE id IN (SELECT id FROM inbox WHERE owner=?)').run(owner);
        db.prepare('DELETE FROM mail_folders WHERE owner=?').run(owner);
        db.prepare('DELETE FROM mail_draft_receipts WHERE owner=?').run(owner);
        db.prepare('DELETE FROM mail_folder_labels WHERE owner=?').run(owner);
        db.prepare('DELETE FROM mail_subscriptions WHERE owner=?').run(owner);
        db.prepare('DELETE FROM inbox_trust WHERE id IN (SELECT id FROM inbox WHERE owner=?)').run(owner);
        db.prepare('DELETE FROM support_replies WHERE request IN (SELECT id FROM support_requests WHERE owner=?)').run(owner);
        db.prepare('DELETE FROM support_requests WHERE owner=?').run(owner);
        db.prepare('DELETE FROM inbox WHERE owner=?').run(owner);
        db.prepare('UPDATE aliases SET active=0 WHERE owner=?').run(owner);
        db.prepare('INSERT OR IGNORE INTO revoked_premium_aliases SELECT id FROM premium_aliases WHERE owner=?').run(owner);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    resolveRecipient,
    emailKind(address){
      const [local,domain]=address.toLowerCase().split('@');
      if(domain===maskedHost)return 'masked';
      if(domain!==mailboxHost)return 'verified';
      const premium=legacyPremiumName.get(local,local)||accounts.prepare('SELECT 1 FROM mailbox_aliases WHERE local=?').get(local);
      return premium?'masked':'primary';
    },
    hasLegacyPremiumName:name=>!!legacyPremiumName.get(name,name),
    maskedAvailable: domains.has(maskedHost),
    premiumAvailable: domains.has(mailboxHost),
    createPrivateAddress(owner,name){
      if(accountService.premiumEligible(owner))return accountService.createMailboxAlias(owner,name);
      if(name||!domains.has(maskedHost))return null;
      return this.alias(owner,'dashboard:'+randomUUID());
    },
    deleteAlias(owner,address){
      const parts=aliasAddress.exec(address);
      if(!parts)return false;
      if(parts[2]===maskedHost)return db.prepare('DELETE FROM aliases WHERE owner=? AND id=?').run(owner,parts[1]).changes===1;
      if(accountService?.deleteMailboxAlias(owner,parts[1]))return true;
      return db.prepare('DELETE FROM premium_aliases WHERE owner=? AND id=?').run(owner,parts[1]).changes===1;
    },
    alias(owner,client) {
      if (!domains.has(maskedHost)) return null;
      const current=alias.get(owner,client);
      if(current)return current.id+('@'+maskedHost);
      if(db.prepare('SELECT count(*) AS n FROM aliases WHERE owner=?').get(owner).n>=30)return null;
      const id = randomUUID();
      insertAlias.run(id,owner,client);
      const found = alias.get(owner,client);
      return found ? found.id+('@'+maskedHost) : null;
    },
    premiumAlias(owner,client) {
      if (!domains.has(mailboxHost)) return null;
      const previous=premiumAlias.get(owner,client);
      if(!previous&&accountService)return accountService.createMailboxAlias(owner,null,client);
      for (let retry=0;retry<4;retry++) {
        const current=premiumAlias.get(owner,client);
        if(current) return premiumRevoked.get(current.id)?null:current.id+('@'+mailboxHost);
        const id=given[randomInt(given.length)]+'.'+surnames[randomInt(surnames.length)]+'.'+randomBytes(3).toString('hex');
        if(insertPremium.run(id,owner,client).changes===1) return id+('@'+mailboxHost);
      }
      return null;
    },
    aliases(owner) {
      const entries=(rows,domain,premium)=>rows.map(({id,client,active})=>({
        address:id+'@'+domain,client,active:!!active,premium,
      }));
      const dashboard=accounts.prepare("SELECT local AS id,coalesce(client,'dashboard') AS client,active FROM mailbox_aliases WHERE owner=? ORDER BY created DESC").all(owner);
      return [...entries(dashboard,mailboxHost,true),...entries(standardForOwner.all(owner),maskedHost,false),...entries(premiumForOwner.all(owner),mailboxHost,true)];
    },
    setAlias(owner,address,enabled){
      const parts=aliasAddress.exec(address);
      if(!parts||typeof enabled!=='boolean')return false;
      if(parts[2]===mailboxHost){
        if(enabled&&!accountService?.premiumEligible(owner))return false;
        if(accountService?.setMailboxAlias(owner,parts[1],enabled))return true;
        if(!premiumAlias.get(owner,parts[1])&&!db.prepare('SELECT 1 FROM premium_aliases WHERE owner=? AND id=?').get(owner,parts[1]))return false;
        if(enabled)db.prepare('DELETE FROM revoked_premium_aliases WHERE id=?').run(parts[1]);else revokePremium.run(parts[1],owner);
        return true;
      }
      return db.prepare('UPDATE aliases SET active=? WHERE id=? AND owner=?').run(Number(enabled),parts[1],owner).changes===1;
    },
    revokeAlias(owner,address) {
      const parts=aliasAddress.exec(address);
      if (!parts) return false;
      if(parts[2]===mailboxHost&&accountService?.setMailboxAlias(owner,parts[1],false))return true;
      const result=(parts[2]===maskedHost?revokeStandard:revokePremium).run(parts[1],owner);
      return result.changes===1;
    },
    receive(recipients, content,trust) {
      const unique = [...new Set(recipients.map(resolveRecipient))];
      if (!unique.length || unique.includes(null)) return false;
      return transaction(()=>unique.every(owner=>deliver(owner,content,trust)));
    },
    submitSupport(owner,content) {
      return transaction(()=>{
        if(!username.get(owner))return false;
        db.prepare('DELETE FROM support_requests WHERE created<? AND id NOT IN (SELECT id FROM inbox WHERE owner=?)')
          .run(Date.now()-86400_000,supportOwner);
        if(db.prepare('SELECT count(*) AS total FROM support_requests WHERE owner=? AND created>?')
          .get(owner,Date.now()-86400_000).total>=5) return false;
        const id=deliver(supportOwner,content);
        if(!id)return false;
        db.prepare('INSERT INTO support_requests VALUES (?,?,?,NULL)').run(id,owner,Date.now());
        return true;
      });
    },
    async ownSupport(owner) {
      const rows=db.prepare('SELECT id,created,replied FROM support_requests WHERE owner=? ORDER BY created DESC LIMIT 30').all(owner);
      return Promise.all(rows.map(async row=>{
        const request=retrieve(supportOwner,row.id);
        const reference=db.prepare('SELECT reply FROM support_replies WHERE request=?').get(row.id);
        const reply=reference&&retrieve(owner,reference.reply);
        const parsed=request&&await simpleParser(request,{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
        const response=reply&&await simpleParser(reply,{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
        return {id:row.id,created:row.created,replied:row.replied,subject:parsed?.subject??'Support request',
          text:parsed?.text??'',reply:response?.text??null};
      }));
    },
    notice(owner,content,trust={admin:true}) {return transaction(()=>!!deliver(owner,content,trust));},
    trust:(owner,id)=>trust.get(owner,id)??{verified:0,admin:0},
    pageTrust(owner,ids){
      if(ids.length>50)throw Error('Expected one mailbox page.');
      return new Map(ids.length?badgeRows.all(JSON.stringify(ids),owner).map(row=>[row.id,row]):[]);
    },
    listSupport() {
      const listRequests=db.prepare(`SELECT i.id,i.received,r.replied,r.owner IS NULL AS external
        FROM inbox i LEFT JOIN support_requests r ON i.id=r.id
        WHERE i.owner=? ORDER BY r.replied IS NOT NULL,i.received DESC,i.id LIMIT 100`);
      return [...listRequests.all(supportOwner),...listRequests.all(externalSupportOwner)];
    },
    async *searchSupport(query,aborted){
      const scan=db.prepare(`SELECT id,received FROM inbox WHERE owner=? AND received<=? AND (received<? OR id>?)
        UNION ALL SELECT id,received FROM inbox WHERE owner=? AND received<=? AND (received<? OR id>?)
        ORDER BY received DESC,id LIMIT 32`);
      let cursor={received:Number.MAX_SAFE_INTEGER,id:''};
      do{
        const key=[cursor.received,cursor.received,cursor.id];
        const rows=scan.all(supportOwner,...key,externalSupportOwner,...key);
        for(const row of rows){
          if(aborted())return;
          const item=await this.readSupport(row.id);
          if(item&&matchAdminQuery(query,item.subject,item.sender,item.text)){
            yield {id:row.id,title:item.subject||'(No subject)',description:item.sender};
          }
        }
        if(rows.length<32)return;
        cursor=rows.at(-1);
      }while(await nextSearchBatch(aborted));
    },
    async readSupport(id) {
      const raw=retrieve(supportOwner,id)??retrieve(externalSupportOwner,id);
      if(!raw)return null;
      const row=db.prepare('SELECT owner,replied FROM support_requests WHERE id=?').get(id);
      const value=await simpleParser(raw,{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
      const sender=row?username.get(row.owner)?.username:null;
      return {subject:(value.subject??'').slice(0,120),sender:row?(sender?'@'+sender:'Deleted account'):
        (value.from?.text??'Unverified sender').slice(0,250),
        text:(value.text??(value.html?convert(value.html,{selectors:[{selector:'img',format:'skip'},
          {selector:'a',options:{ignoreHref:true}}]}):'')).slice(0,20_000),
        canReply:row?!!sender&&!row.replied:!db.prepare('SELECT 1 FROM support_external_deliveries WHERE id=?').get(id)&&value.from?.value?.length===1,external:!row};
    },
    async claimExternalSupport(id){
      const raw=retrieve(externalSupportOwner,id);if(!raw)return null;
      const parsed=await simpleParser(raw,{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
      if(parsed.from?.value.length!==1)return null;
      const address=parsed.from.value[0].address;
      if(!address||!db.prepare("INSERT OR IGNORE INTO support_external_deliveries VALUES(?,'sending',?)").run(id,Date.now()).changes)return null;
      return {address,subject:('Re: '+(parsed.subject??'Support')).replace(/[\r\n\0]/g,' ').slice(0,120)};
    },
    externalSupportResult:(id,ok)=>db.prepare('UPDATE support_external_deliveries SET status=?,updated=? WHERE id=?').run(ok?'sent':'uncertain',Date.now(),id),
    replySupport(id,content) {
      return transaction(()=>{
        const row=db.prepare('SELECT owner,replied FROM support_requests WHERE id=?').get(id);
        if(!row||row.replied||!username.get(row.owner)||!retrieve(supportOwner,id))return false;
        const reply=deliver(row.owner,content,{admin:true});
        if(!reply)return false;
        db.prepare('INSERT INTO support_replies VALUES(?,?)').run(id,reply);
        db.prepare('UPDATE support_requests SET replied=? WHERE id=?').run(Date.now(),id);
        return true;
      });
    },
    removeSupport(id) {
      return remove.run(supportOwner,id).changes===1||remove.run(externalSupportOwner,id).changes===1;
    },
    usage: (owner) => count.get(owner).bytes,
    page(owner,cursor) {
      const rows = cursor ? older.all(owner,cursor.received,cursor.received,cursor.id) : list.all(owner);
      const messages = rows.slice(0,100);
      const last = messages.at(-1);
      return {messages,nextCursor:rows.length>100 ? last.received+':'+last.id : null};
    },
    remove: (owner,id) => remove.run(owner,id).changes === 1,
    removeMany(owner,ids,folder) {
      return transaction(()=>{
        if(folder)folder=labels.stored(owner,folder);
        const deleted=ids.reduce((total,id)=>total+Number((folder?removeFromFolder.run(owner,id,folder):remove.run(owner,id)).changes),0);
        return {deleted};
      }).deleted;
    },
    retrieve,
    preview,previewBatch:batches.read,mailboxRevision:batches.current,
    messageState(owner,id){
      const row=db.prepare('SELECT i.id,i.received,i.size,m.folder,m.flags FROM inbox i JOIN mail_items m ON m.id=i.id WHERE i.owner=? AND i.id=?').get(owner,id);
      return row?{...row,folder:labels.display(owner,row.folder),flags:JSON.parse(row.flags)}:null;
    },
    updateMessages(owner,ids,{folder,flag,enabled}){
      return transaction(()=>{
        if(folder)folder=labels.stored(owner,folder);
        if(folder&&!['INBOX','Archive','Sent','Drafts','Junk','Trash'].includes(folder)&&
          !db.prepare('SELECT 1 FROM mail_folders WHERE owner=? AND name=?').get(owner,folder))return {updated:0};
        let updated=0;
        for(const id of ids){
          const row=db.prepare('SELECT m.folder,m.flags FROM inbox i JOIN mail_items m ON m.id=i.id WHERE i.owner=? AND i.id=?').get(owner,id);
          if(!row)continue;
          let flags=JSON.parse(row.flags);
          if(flag)flags=enabled?[...new Set([...flags,flag])]:flags.filter(value=>value!==flag);
          if(folder&&folder!==row.folder){
            db.prepare('DELETE FROM mail_items WHERE id=?').run(id);
            db.prepare('INSERT INTO mail_items(id,folder,flags) VALUES(?,?,?)').run(id,folder,JSON.stringify(flags));
          }else db.prepare('UPDATE mail_items SET flags=? WHERE id=?').run(JSON.stringify(flags),id);
          updated++;
        }
        return {updated};
      }).updated;
    },
    saveDraft(owner,raw,prior,pending){
      return transaction(()=>{
        let proof;
        if(pending){
          const {issued,operation,from,to,subject,text,formatted,attachment}=pending;
          const now=Date.now(),cutoff=now-90*86400000;
          if(!Number.isSafeInteger(issued)||issued<cutoff||issued>now+86400000)return false;
          // MIME boundaries, dates and Message-ID differ on retry. Bind the
          // submitted fields, not those transport details. Never store a
          // second draft body or searchable plaintext digest.
          proof=createHmac('sha256',key).update(JSON.stringify(['mail.draft.receipt.v1',owner,operation,issued,
            prior,from,to,subject,text,formatted,attachment?.name,attachment?.content])).digest();
          const saved=db.prepare('SELECT proof,id FROM mail_draft_receipts WHERE owner=? AND operation=?').get(owner,operation);
          if(saved)return proof.equals(saved.proof)?saved.id:false;
          db.prepare('DELETE FROM mail_draft_receipts WHERE issued<?').run(cutoff);
          if(db.prepare('SELECT count(*) n FROM mail_draft_receipts WHERE owner=?').get(owner).n>=10000)return false;
        }
        if(prior){
          if(!db.prepare("SELECT 1 FROM inbox i JOIN mail_items m ON m.id=i.id WHERE i.owner=? AND i.id=? AND m.folder='Drafts'").get(owner,prior))return false;
          remove.run(owner,prior);
        }
        const id=deliver(owner,raw);
        if(!id)return false;
        db.prepare("UPDATE mail_items SET folder='Drafts',flags=? WHERE id=?").run(JSON.stringify(['\\Draft','\\Seen']),id);
        if(pending)db.prepare('INSERT INTO mail_draft_receipts VALUES(?,?,?,?,?)')
          .run(owner,pending.operation,pending.issued,proof,id);
        return id;
      });
    },
    saveSent(owner,raw,draftId){
      return transaction(()=>{
        if(draftId)removeFromFolder.run(owner,draftId,'Drafts');
        const id=deliver(owner,raw);
        if(!id)return false;
        db.prepare("UPDATE mail_items SET folder='Sent',flags=? WHERE id=?").run(JSON.stringify(['\\Seen']),id);
        return true;
      });
    },
    imapValidity:()=>db.prepare("SELECT value FROM mail_metadata WHERE name='uidvalidity'").get().value,
    imapNext:()=>Number(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='mail_items'").get()?.seq??0)+1,
    mailboxIndex(owner,standard){
      const named=labels.entries(owner).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
      const groups=new Map(standard.map(name=>[name,{name,rows:[]}]));
      for(const {name,value} of named)groups.set(value,{name,rows:[]});
      for(const [uid,folder,flags,id,received,size] of scan(owner)){
        groups.get(folder)?.rows.push({uid,id,received,size,flags:flags==='[]'?[]:JSON.parse(flags)});
      }
      return [...groups.values()];
    },
    imapList:(owner,folder)=>folderList.all(owner,labels.stored(owner,folder)).map(row=>({...row,flags:JSON.parse(row.flags)})),
    imapFlags:(owner,id,flags)=>setFlags.run(JSON.stringify(flags),id,owner).changes===1,
    imapFolders:owner=>labels.entries(owner).map(row=>row.name).sort(),
    imapCreate(owner,name){
      return transaction(()=>!labels.exists(owner,name)&&
        db.prepare('INSERT OR IGNORE INTO mail_folders SELECT ?,? WHERE (SELECT count(*) FROM mail_folders WHERE owner=?)<100')
          .run(owner,labels.create(owner,name),owner).changes===1);
    },
    imapFolderChange(owner,name,next){
      return transaction(()=>{
        const entries=labels.entries(owner);
        const match=entries.find(row=>row.name===name);
        if(!match||entries.some(row=>row.name.startsWith(name+'/')||row.name===next))return false;
        name=match.value;
        if(!next&&db.prepare('SELECT 1 FROM mail_items m JOIN inbox i ON i.id=m.id WHERE i.owner=? AND m.folder=?').get(owner,name))return false;
        if(next){
          next=labels.create(owner,next,name);
          if(!db.prepare('UPDATE OR IGNORE mail_folders SET name=? WHERE owner=? AND name=?').run(next,owner,name).changes)return false;
          db.prepare('UPDATE mail_items SET folder=? WHERE folder=? AND id IN(SELECT id FROM inbox WHERE owner=?)').run(next,name,owner);
          db.prepare('UPDATE OR REPLACE mail_subscriptions SET name=? WHERE owner=? AND name=?').run(next,owner,name);
        }else{
          db.prepare('DELETE FROM mail_folders WHERE owner=? AND name=?').run(owner,name);
          db.prepare('DELETE FROM mail_subscriptions WHERE owner=? AND name=?').run(owner,name);
        }
        labels.drop(owner,name);
        return true;
      });
    },
    imapSubscription(owner,name,enabled){
      db.prepare('INSERT OR REPLACE INTO mail_subscriptions VALUES(?,?,?)').run(owner,labels.stored(owner,name),Number(enabled));
    },
    imapSubscriptions:owner=>Object.fromEntries(db.prepare('SELECT name,subscribed FROM mail_subscriptions WHERE owner=?').all(owner).map(row=>[labels.display(owner,row.name),!!row.subscribed])),
    imapMove(owner,id,folder){return transaction(()=>{
      const row=db.prepare('SELECT m.flags FROM mail_items m JOIN inbox i ON i.id=m.id WHERE i.owner=? AND i.id=?').get(owner,id);
      if(!row)return false;
      db.prepare('DELETE FROM mail_items WHERE id=?').run(id);
      return Number(db.prepare('INSERT INTO mail_items(id,folder,flags) VALUES(?,?,?)').run(id,labels.stored(owner,folder),row.flags).lastInsertRowid);
    });},
    imapAppend(owner,folder,raw,flags=[],received,source){return transaction(()=>{
      const trust=source?db.prepare('SELECT verified,admin FROM inbox_trust WHERE id=? AND id IN(SELECT id FROM inbox WHERE owner=?)').get(source,owner):null;
      const id=deliver(owner,raw,trust,received);if(!id)return false;
      return db.prepare('UPDATE mail_items SET folder=?,flags=? WHERE id=? RETURNING uid').get(labels.stored(owner,folder),JSON.stringify(flags),id).uid;
    });},
    close() { discardScans(); batches.close(); previews.close(); accounts.close(); db.close(); },
  };
}
