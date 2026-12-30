// SPDX-License-Identifier: AGPL-3.0-only
import {mutationPages} from './mutation-pages.mjs';
// Only the approved public handle belongs in the directory. Requests have no
// lookup by name. Keep the two proposed values in a single authenticated row.
import {matchAdminQuery,nextSearchBatch} from './admin-search.mjs';
import {isUsername} from './identity-profile.mjs';

const schema=`CREATE TABLE IF NOT EXISTS username_change_requests(
  owner TEXT PRIMARY KEY REFERENCES accounts(id), id TEXT UNIQUE NOT NULL,
  sealed_names TEXT NOT NULL, expires INTEGER NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1))) STRICT`;
const invalid=()=>Error('Invalid username request data.');
function format(db){
  const fields=db.prepare('PRAGMA table_info(username_change_requests)').all().map(row=>row.name).join(',');
  if(fields==='owner,id,sealed_names,expires,confirmed')return 'sealed';
  if(fields==='owner,id,previous,proposed,expires,confirmed')return 'legacy';
  if(fields==='')return 'absent';
  throw invalid();
}
const purpose='username-change';
const binding=({owner,id,expires,confirmed})=>[purpose,owner,[id,expires,confirmed]];
function validate(row){
  if(!row.owner||!row.id||!Number.isSafeInteger(row.expires)||![0,1].includes(row.confirmed)||
     !isUsername(row.previous)||!isUsername(row.proposed)||row.previous===row.proposed)throw invalid();
  return row;
}
function encode(metadata,row){
  const {previous,proposed}=validate(row);
  return metadata.label(...binding(row),{previous,proposed});
}
function decode(metadata,row){
  if(!metadata.sealedLabel(row.sealed_names))throw invalid();
  const {previous,proposed}=metadata.readLabel(...binding(row),row.sealed_names);
  return validate({owner:row.owner,id:row.id,expires:row.expires,confirmed:row.confirmed,previous,proposed});
}

export function usernameRequests(db,metadata){
  const q=sql=>db.prepare(sql);
  db.exec(schema);
  const sealed=format(db)==='sealed';
  db.exec(`CREATE INDEX IF NOT EXISTS username_requests_review ON username_change_requests(expires,id)
    WHERE confirmed=1;
    CREATE INDEX IF NOT EXISTS username_requests_expiry ON username_change_requests(expires)`);
  const read=row=>row&&(sealed?decode(metadata,row):validate(row));
  const pending=q('SELECT * FROM username_change_requests WHERE owner=? AND expires>?');
  const byId=q('SELECT * FROM username_change_requests WHERE id=? AND expires>?');
  const update=q(`INSERT INTO username_change_requests VALUES(${sealed?'?,?,?,?,?':'?,?,?,?,?,?'})
    ON CONFLICT(owner) DO UPDATE SET id=excluded.id,expires=excluded.expires,confirmed=excluded.confirmed,
    ${sealed?'sealed_names=excluded.sealed_names':'previous=excluded.previous,proposed=excluded.proposed'}`);
  const prune=q(`DELETE FROM username_change_requests WHERE rowid IN
    (SELECT rowid FROM username_change_requests WHERE expires<=? ORDER BY expires LIMIT 64)`);
  const reviewed=`SELECT r.* FROM username_change_requests r WHERE confirmed=1
    AND NOT EXISTS(SELECT 1 FROM account_restrictions a WHERE a.owner=r.owner)`;
  const list=q(reviewed+' AND expires>? ORDER BY expires,id LIMIT 100');
  const scan=q(reviewed+' AND (expires,id)>(?,?) ORDER BY expires,id LIMIT 128');
  return {
    pending(owner,now){
      const row=read(pending.get(owner,now));
      if(!row)return null;
      const {id,proposed,expires,confirmed}=row;
      return {id,proposed,expires,confirmed};
    },
    reviews(now){
      return list.all(now).map(item=>{
        const {id,previous,proposed,expires}=read(item);
        return {id,previous,proposed,expires};
      });
    },
    find(id,now){return read(byId.get(id,now));},
    save(row,now){
      const {owner,id,previous,proposed,expires,confirmed}=validate(row);
      prune.run(now);
      if(sealed)update.run(owner,id,encode(metadata,row),expires,confirmed);
      else update.run(owner,id,previous,proposed,expires,confirmed);
    },
    async *search(query,aborted,now){
      // Millisecond deadlines are integral. Exclude anything expiring at now
      // while preserving stable ordering for many requests in one millisecond.
      let expires=now+1,id='';
      for(;;){
        const rows=scan.all(expires,id);
        for(const row of rows){
          const item=read(row);
          if(matchAdminQuery(query,item.previous,item.proposed))
            yield {id:item.id,title:'@'+item.previous+' → @'+item.proposed,username:item.previous};
        }
        if(rows.length<128||!await nextSearchBatch(aborted))return;
        ({expires,id}=rows.at(-1));
      }
    },
  };
}

// The staging caller holds an exclusive write transaction on an offline copy.
// Reject unknown schemas and require an authenticated readback before publishing.
export function stageUsernameRequests(db,metadata){
  if(!db.isTransaction)throw Error('Stage only on a transaction-protected copy.');
  const current=format(db);
  if(current==='absent')return 0;
  let changed=0;
  if(current==='legacy'){
    db.exec('ALTER TABLE username_change_requests RENAME TO previous_username_requests');
    db.exec(schema);
    const insert=db.prepare('INSERT INTO username_change_requests VALUES(?,?,?,?,?)');
    for(const row of mutationPages(db,'* FROM previous_username_requests','previous_username_requests')){
      insert.run(row.owner,row.id,encode(metadata,row),row.expires,row.confirmed);
      changed++;
    }
  }
  let seen=0;
  for(const row of db.prepare('SELECT * FROM username_change_requests').iterate()){
    decode(metadata,row);
    seen++;
  }
  if(current==='legacy'){
    if(changed!==seen)throw invalid();
    db.exec('DROP TABLE previous_username_requests');
  }
  return changed;
}
