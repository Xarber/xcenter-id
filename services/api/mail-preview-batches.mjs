// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {setImmediate as yieldToIO} from 'node:timers/promises';
import {sealedBatches} from './sealed-batches.mjs';
import {createRenderQueue} from './render-capacity.mjs';

export const previewBatchSize=25;
export class MailboxBusy extends Error {}

// A body gets authenticated before reuse. Only changes to the encrypted
// source should invalidate that owner's MIME batches. A global connection
// counter would discard every user's previews on every IMAP flag change.
// Existing bodies use the initial epoch until the first mutation. No scan
// or mutation is needed on a read, and old writers run the same triggers.
function contentRevision(db){
  const bump=ref=>`INSERT INTO mail_content_epoch VALUES(${ref}.owner,randomblob(16))
      ON CONFLICT(owner) DO UPDATE SET token=excluded.token;`;
  const forget=`DELETE FROM mail_content_epoch WHERE owner=OLD.owner
      AND NOT EXISTS(SELECT 1 FROM inbox WHERE owner=OLD.owner);`;
  db.exec(`CREATE TABLE IF NOT EXISTS mail_content_epoch(
      owner TEXT PRIMARY KEY,token BLOB NOT NULL CHECK(length(token)=16)
    ) STRICT, WITHOUT ROWID;
    CREATE TRIGGER IF NOT EXISTS mail_content_added AFTER INSERT ON inbox
    BEGIN ${bump('NEW')} END;
    CREATE TRIGGER IF NOT EXISTS mail_content_removed AFTER DELETE ON inbox
    BEGIN ${bump('OLD')} ${forget} END;
    CREATE TRIGGER IF NOT EXISTS mail_content_replaced AFTER UPDATE ON inbox
    BEGIN ${bump('OLD')} ${bump('NEW')} ${forget} END;`);
  const query=db.prepare('SELECT hex(token) AS token FROM mail_content_epoch WHERE owner=?');
  // Deleting an upgraded owner's last legacy message must not put that
  // mailbox back into the epoch that was in use before the first write.
  const legacy=db.prepare('SELECT 1 FROM inbox WHERE owner=? LIMIT 1');
  return owner=>query.get(owner)?.token??(legacy.get(owner)?'initial':'empty');
}

// Cache parsed MIME fields only. Membership, flags, trust, folder names,
// permissions and the query itself are never retained.
export function createPreviewBatches(db,preview,{maxEntries=512,maxBytes=8*1024*1024,now=Date.now,
  reserve=createRenderQueue({slots:4,limit:64,perOwner:12,waitMs:5000})}={}){
  const current=contentRevision(db);
  const pending=new Map();
  const batches=sealedBatches('mail-batch-v1',{maxEntries,maxBytes,now});
  async function load(owner,rows,slot,version){
    const release=await reserve({owner},{});
    if(!release)throw new MailboxBusy();
    try{
      const data=[];
      let bytes=0;
      for(const row of rows){
        if(batches.closed)throw new MailboxBusy();
        data.push(await preview(owner,row.id));
        bytes+=row.size;
        if(bytes>=1024*1024){
          await yieldToIO();
          bytes=0;
        }
      }
      if(version===current(owner)&&!db.isTransaction&&
        data.reduce((sum,item)=>sum+(item?.text?.length??0),0)<=128*1024){
        batches.save(owner,slot,data);
      }
      return data;
    }finally{release();}
  }
  async function read(owner,rows){
    if(batches.closed||db.isTransaction||!rows.length||rows.length>previewBatchSize)throw new MailboxBusy();
    const version=current(owner);
    const slot=createHash('sha256').update(JSON.stringify([owner,version,rows.map(r=>r.id)])).digest('hex');
    const cached=batches.read(owner,slot);
    if(cached)return cached;
    let work=pending.get(slot);
    if(!work){
      work={promise:load(owner,rows,slot,version),readers:0};
      pending.set(slot,work);
    }
    if(work.readers>=64)throw new MailboxBusy();
    work.readers++;
    try{
      const items=await work.promise;
      if(batches.closed)throw new MailboxBusy();
      return items.map(value=>value&&{...value});
    }finally{
      if(--work.readers===0&&pending.get(slot)===work)pending.delete(slot);
    }
  }
  return {read,current,close:batches.close};
}
