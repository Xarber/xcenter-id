// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';
import {sealedBatches} from './sealed-batches.mjs';

export const fileRevision=(row,folder)=>createHash('sha256').update(row.envelope).update(JSON.stringify(folder)).digest('hex');

// A rebuildable server-side projection. No access decisions or favorite flags
// live here. Moving or replacing a file invalidates its entry in the same SQL
// transaction, including writes by another process or the prior application.
export function openUserFileIndex(db,key,mayPersist,indexed=false){
  const metadata=accountMetadata(key);
  const scope='user-file-index-v1';
  const pages=sealedBatches('file-index-page-v1',{maxBytes:4*1024*1024});
  const pageSize=32;
  const binding=(row,folder)=>JSON.stringify([row.id,row.size,row.created,folder??null]);
  db.exec(`
    CREATE INDEX IF NOT EXISTS user_files_inventory ON user_files(owner,created DESC,id,size);
    CREATE INDEX IF NOT EXISTS user_file_shares_owner ON user_file_shares(owner);
    CREATE INDEX IF NOT EXISTS secure_folders_by_owner ON secure_folders(owner,folder) WHERE hidden_key IS NOT NULL;
    CREATE TABLE IF NOT EXISTS user_file_index(
      file TEXT PRIMARY KEY REFERENCES user_files(id) ON DELETE CASCADE,
      summary TEXT NOT NULL
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS user_file_changed AFTER UPDATE ON user_files
    BEGIN DELETE FROM user_file_index WHERE file=OLD.id; END;
    CREATE TRIGGER IF NOT EXISTS user_file_attached AFTER INSERT ON user_file_folders
    BEGIN DELETE FROM user_file_index WHERE file=NEW.file; END;
    CREATE TRIGGER IF NOT EXISTS user_file_detached AFTER DELETE ON user_file_folders
    BEGIN DELETE FROM user_file_index WHERE file=OLD.file; END;
    CREATE TRIGGER IF NOT EXISTS user_file_moved AFTER UPDATE ON user_file_folders
    BEGIN DELETE FROM user_file_index WHERE file=OLD.file OR file=NEW.file; END;
    CREATE TRIGGER IF NOT EXISTS user_file_digest_removed AFTER DELETE ON file_content_digests
    BEGIN DELETE FROM user_file_index WHERE file=OLD.id; END;
    CREATE TRIGGER IF NOT EXISTS user_file_digest_updated AFTER UPDATE ON file_content_digests
    BEGIN DELETE FROM user_file_index WHERE file=OLD.id; END;
  `);
  const root=' FROM user_files f LEFT JOIN user_file_folders l ON l.file=f.id';
  // Drive child reads from the folder index. Otherwise SQLite prefers the
  // account's date index for ORDER BY even for a nearly empty child. Never
  // trust a root candidate without rechecking the file owner and membership.
  const child=' FROM user_file_folders l CROSS JOIN user_files f ON l.file=f.id';
  const loose=indexed?' FROM user_root_files r CROSS JOIN user_files f ON f.id=r.file AND f.owner=r.owner'+
    ' LEFT JOIN user_file_folders l ON l.file=f.id':root;
  const inventory=[loose,child].map((source,i)=>{
    const from=source+' LEFT JOIN user_file_index x ON x.file=f.id WHERE f.owner=? AND l.folder '+(i?'=':'IS')+' ?';
    return {
      names:db.prepare('SELECT f.id,f.created,f.size,x.summary'+from+' ORDER BY f.created DESC,f.id'),
      missing:db.prepare('SELECT f.id,f.size'+from+' AND x.file IS NULL'),
      needsWork:db.prepare('SELECT 1'+from+' AND x.file IS NULL LIMIT 1'),
      members:db.prepare(`SELECT f.id,f.created,f.size,x.summary,
        EXISTS(SELECT 1 FROM user_library_favorites v
          WHERE v.owner=f.owner AND v.library=l.folder AND v.file=f.id AND v.kind=?) AS favorite`+
        from+' ORDER BY f.created DESC,f.id')
    };
  });
  for(const entry of inventory)entry.members.setReturnArrays(true);
  const created=db.prepare('INSERT INTO user_file_index(file,summary) VALUES (?,?)');
  const put=db.prepare(`INSERT OR IGNORE INTO user_file_index(file,summary)
    SELECT f.id,? FROM user_files f LEFT JOIN user_file_folders l ON l.file=f.id
    WHERE f.owner=? AND f.id=? AND f.size=? AND f.created=? AND f.envelope=? AND l.folder IS ?`);
  const expire=db.prepare('DELETE FROM user_file_index WHERE file=? AND summary=?');
  const single=db.prepare('SELECT f.id,f.created,f.size,x.summary,l.folder'+root+
    ' LEFT JOIN user_file_index x ON x.file=f.id WHERE f.owner=? AND f.id=?');
  // When disk headroom is low do not grow the database just to serve a
  // listing. Recheck the encrypted source and folder against the request-local
  // descriptor after the last await. Never retain whole files in the fallback.
  const source=db.prepare('SELECT f.envelope'+root+
    ' WHERE f.owner=? AND f.id=? AND f.created=? AND f.size=? AND l.folder IS ?');
  function fallback(owner,folder,row,transient){
    const value=transient?.get(row.id);
    if(!value)return null;
    const current=source.get(owner,row.id,row.created,row.size,folder);
    return current&&fileRevision(current,folder)===value.revision?value:null;
  }
  function open(owner,folder,row){
    const value=metadata.readLabel(scope,owner,binding(row,folder),row.summary);
    if(!value||typeof value.name!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||!/^[a-f0-9]{64}$/.test(value.revision)){
      throw Error('Invalid Files projection.');
    }
    return value;
  }
  return {
    copy:(owner,id)=>single.get(owner,id),
    digest(owner,row){
      // Renewal is read-only and never rebuilds projections on a miss.
      try{return row.summary?open(owner,row.folder,row).sha256:null;}
      catch{return null;}
    },
    item(owner,id,transient){
      const row=single.get(owner,id);
      if(!row)return null;
      try{
        const fields=row.summary?open(owner,row.folder,row):fallback(owner,row.folder,row,transient);
        if(!fields)return null;
        const {name,sha256}=fields;
        return {id,name,sha256,created:row.created,size:row.size};
      }catch{
        expire.run(row.id,row.summary);
        return null;
      }
    },
    findName(owner,folder,except,matches,readName){
      // These callers use an immediate transaction. Keep at most one source
      // payload at a time for cold or damaged entries, never a sibling array.
      for(const row of inventory[Number(folder!=null)].names.iterate(owner,folder)){
        if(row.id===except)continue;
        let name;
        if(row.summary){
          try{name=open(owner,folder,row).name;}
          catch{/* Use the authoritative envelope for this comparison. */}
        }
        if(matches(name??readName(row.id)))return {id:row.id};
      }
    },
    missing:(owner,folder)=>inventory[Number(folder!=null)].missing.all(owner,folder),
    needsWork:(owner,folder)=>!!inventory[Number(folder!=null)].needsWork.get(owner,folder),
    save(row,folder,fields,transient,{reserved=false,insert=false}={}){
      // A reservation covers just one bounded synchronous transaction.
      if(!(reserved&&db.isTransaction)&&!mayPersist()){
        transient?.set(row.id,fields);
        return false;
      }
      const summary=metadata.label(scope,row.owner,binding(row,folder),fields);
      // The INSERT path belongs only to a newly generated ID with final
      // membership. Delayed repairs must compare the original source again.
      if(insert&&db.isTransaction)return created.run(row.id,summary).changes===1;
      return put.run(summary,row.owner,row.id,row.size,row.created,row.envelope,folder).changes===1;
    },
    list(owner,folder,kind,{mount,finderView,delegated,transient,ordinary}){
      const result=[];
      let incomplete=false;
      const rows=inventory[Number(folder!=null)].members.all(kind,owner,folder);
      for(let start=0;start<rows.length;start+=pageSize){
        const end=Math.min(start+pageSize,rows.length);
        // Bind the projection to the exact ordered input, including the
        // ciphertext. An external writer, even an old process, cannot leave
        // stale names, replacement digests or membership in a warm result.
        let slot;
        if(ordinary&&end-start>=16){
          const digest=createHash('sha256').update(JSON.stringify([owner,folder]));
          for(let i=start;i<end;i++){
            const [id,created,size,summary]=rows[i];
            if(!summary)break;
            digest.update(JSON.stringify([id,created,size,summary.length])).update(summary);
            if(i+1===end)slot=digest.digest('hex');
          }
        }
        const cached=slot&&pages.read(owner,slot);
        const fresh=slot&&!cached?[]:null;
        for(let i=start;i<end;i++){
          const [id,created,size,summary,favorite]=rows[i];
          let fields=cached?.[i-start];
          if(!fields){
            const row={id,created,size,summary};
            try{
              fields=summary?open(owner,folder,row):fallback(owner,folder,row,transient);
              if(!fields){incomplete=true;continue;}
              fresh?.push(fields);
            }catch{
              // Never publish partial data. Repair only the damaged summary.
              expire.run(id,summary);
              incomplete=true;
              continue;
            }
          }
          const {name,sha256,revision,libraryKind}=fields;
          result.push({id,created,size,name,sha256,
            ...(mount?{revision}:finderView?{}:{favorite:!!favorite}),
            ...(!mount&&!finderView&&!delegated?{libraryKind}:{})});
        }
        if(fresh&&!incomplete)pages.save(owner,slot,fresh);
      }
      return incomplete?null:result;
    }
  };
}
