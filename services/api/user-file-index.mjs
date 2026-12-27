// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

export const fileRevision=(row,folder)=>createHash('sha256').update(row.envelope).update(JSON.stringify(folder)).digest('hex');

// A rebuildable server-side projection. No access decisions or favorite flags
// live here. Moving or replacing a file invalidates its entry in the same SQL
// transaction, including writes by another process or the prior application.
export function openUserFileIndex(db,key,mayPersist,indexed=false){
  const metadata=accountMetadata(key);
  const scope='user-file-index-v1';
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
    save(row,folder,fields,transient){
      if(!mayPersist()){
        transient.set(row.id,fields);
        return false;
      }
      const summary=metadata.label(scope,row.owner,binding(row,folder),fields);
      return put.run(summary,row.owner,row.id,row.size,row.created,row.envelope,folder).changes===1;
    },
    list(owner,folder,kind,{mount,finderView,delegated,transient}){
      const result=[];
      let incomplete=false;
      for(const row of inventory[Number(folder!=null)].members.all(kind,owner,folder)){
        // A newly arrived or changed file needs another pass. Never return
        // an incomplete list or reuse an earlier membership across an await.
        let fields;
        try{
          fields=row.summary?open(owner,folder,row):fallback(owner,folder,row,transient);
          if(!fields){incomplete=true;continue;}
        }
        catch{
          // Remove only the broken projection. The authoritative encrypted
          // file remains untouched and is authenticated again on retry.
          expire.run(row.id,row.summary);
          incomplete=true;
          continue;
        }
        const {id,created,size}=row;
        const {name,sha256,revision,libraryKind}=fields;
        result.push({id,created,size,name,sha256,
          ...(mount?{revision}:finderView?{}:{favorite:!!row.favorite}),
          ...(!mount&&!finderView&&!delegated?{libraryKind}:{})});
      }
      return incomplete?null:result;
    }
  };
}
