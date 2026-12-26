// SPDX-License-Identifier: AGPL-3.0-only
import {accountMetadata} from './account-metadata.mjs';

// A rebuildable server-side projection. No access decisions or favorite flags
// live here. Moving or replacing a file invalidates its entry in the same SQL
// transaction, including writes by another process or the prior application.
export function openUserFileIndex(db,key){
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
  const child=' FROM user_file_folders l JOIN user_files f ON l.file=f.id';
  const inventory=[root,child].map((source,i)=>{
    const from=source+' LEFT JOIN user_file_index x ON x.file=f.id WHERE f.owner=? AND l.folder '+(i?'=':'IS')+' ?';
    return {
      missing:db.prepare('SELECT f.id'+from+' AND x.file IS NULL'),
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
    ' JOIN user_file_index x ON x.file=f.id WHERE f.owner=? AND f.id=?');
  function open(owner,folder,row){
    const value=metadata.readLabel(scope,owner,binding(row,folder),row.summary);
    if(!value||typeof value.name!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||!/^[a-f0-9]{64}$/.test(value.revision)){
      throw Error('Invalid Files projection.');
    }
    return value;
  }
  return {
    item(owner,id){
      const row=single.get(owner,id);
      if(!row)return null;
      try{
        const {name,sha256}=open(owner,row.folder,row);
        return {id,name,sha256,created:row.created,size:row.size};
      }catch{
        expire.run(row.id,row.summary);
        return null;
      }
    },
    missing:(owner,folder)=>inventory[Number(folder!=null)].missing.all(owner,folder),
    save(row,folder,fields){
      const summary=metadata.label(scope,row.owner,binding(row,folder),fields);
      return put.run(summary,row.owner,row.id,row.size,row.created,row.envelope,folder).changes===1;
    },
    list(owner,folder,kind,{mount,finderView,delegated}){
      const result=[];
      let incomplete=false;
      for(const row of inventory[Number(folder!=null)].members.all(kind,owner,folder)){
        // A newly arrived or changed file needs another pass. Never return
        // an incomplete list or reuse an earlier membership across an await.
        if(!row.summary){incomplete=true;continue;}
        let fields;
        try{fields=open(owner,folder,row);}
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
