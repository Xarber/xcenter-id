// SPDX-License-Identifier: AGPL-3.0-only
// Derived identifiers and counts only. There is one entry per loose file and
// one subtotal per nonempty folder ('' is the root). No ancestor paths,
// names, visibility, unlocks or grants are materialized.
const roots=`SELECT f.owner,f.id FROM user_files f
  WHERE NOT EXISTS(SELECT 1 FROM user_file_folders l WHERE l.file=f.id)`;
const totals=`SELECT f.owner,coalesce(l.folder,''),count(*),sum(f.size),sum(max(1,f.size))
  FROM user_files f LEFT JOIN user_file_folders l ON l.file=f.id
  GROUP BY f.owner,coalesce(l.folder,'')`;

const folderOf=file=>`coalesce((SELECT folder FROM user_file_folders WHERE file=${file}),'')`;
const fromFile=ref=>({id:ref+'.id',owner:ref+'.owner',size:ref+'.size',folder:folderOf(ref+'.id')});
const fromLink=(ref,root=false)=>({id:ref+'.file',owner:`(SELECT owner FROM user_files WHERE id=${ref}.file)`,
  size:`(SELECT size FROM user_files WHERE id=${ref}.file)`,folder:root?"''":ref+'.folder'});

// All identifiers above are fixed schema names. Only one direct subtotal
// changes per side of a move, regardless of folder depth or child count.
function increment({id,owner,size,folder}){
  return `
    INSERT INTO user_root_files SELECT ${owner},${id} WHERE ${folder}='';
    INSERT INTO user_folder_totals VALUES(${owner},${folder},1,${size},max(1,${size}))
      ON CONFLICT(owner,folder) DO UPDATE SET
        files=files+1,bytes=bytes+excluded.bytes,charged=charged+excluded.charged;`;
}

function decrement({id,owner,size,folder}){
  return `
    DELETE FROM user_root_files WHERE owner=${owner} AND file=${id} AND ${folder}='';
    UPDATE user_folder_totals SET files=files-1,bytes=bytes-${size},charged=charged-max(1,${size})
      WHERE owner=${owner} AND folder=${folder};
    SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'Incomplete folder subtotal') END;
    DELETE FROM user_folder_totals WHERE owner=${owner} AND folder=${folder} AND files=0;`;
}

// Capture the original folder before ON DELETE CASCADE removes its link.
// A cascaded unlink no longer has a source file and must not credit the root.
const triggers={
  file_insert:['AFTER INSERT ON user_files',increment(fromFile('NEW'))],
  file_delete:['BEFORE DELETE ON user_files',decrement(fromFile('OLD'))],
  file_update:[`AFTER UPDATE ON user_files WHEN OLD.id<>NEW.id OR OLD.size<>NEW.size OR OLD.owner<>NEW.owner`,
    decrement(fromFile('OLD'))+increment(fromFile('NEW'))],
  attach:['AFTER INSERT ON user_file_folders',decrement(fromLink('NEW',true))+increment(fromLink('NEW'))],
  detach:['AFTER DELETE ON user_file_folders WHEN EXISTS(SELECT 1 FROM user_files WHERE id=OLD.file)',
    decrement(fromLink('OLD'))+increment(fromLink('OLD',true))],
  move:['AFTER UPDATE ON user_file_folders',
    decrement(fromLink('OLD'))+increment(fromLink('OLD',true))+
    decrement(fromLink('NEW',true))+increment(fromLink('NEW'))]
};
const name=event=>'file_inventory_v1_'+event;
const objects=['user_root_files','user_folder_totals',...Object.keys(triggers).map(name)];

export function ensureFileInventory(db,mayPersist){
  const exists=db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name IN ("+
    objects.map(item=>"'"+item+"'").join(',')+") AND type IN ('trigger','table')");
  if(exists.get().n===objects.length)return true;
  // Reserve room for both the projection and SQLite journal. Low-space
  // upgrades keep the direct read path and can backfill at the next start.
  const entries=db.prepare('SELECT count(*) AS n FROM user_files').get().n;
  if(!mayPersist(1024**2+entries*512))return false;
  db.exec('BEGIN IMMEDIATE');
  try{
    if(exists.get().n!==objects.length){
      for(const event of Object.keys(triggers))db.exec('DROP TRIGGER IF EXISTS '+name(event));
      db.exec(`DROP TABLE IF EXISTS user_root_files;
        DROP TABLE IF EXISTS user_folder_totals;
        CREATE TABLE user_root_files(owner TEXT NOT NULL,file TEXT NOT NULL,PRIMARY KEY(owner,file))
          STRICT, WITHOUT ROWID;
        CREATE TABLE user_folder_totals(owner TEXT NOT NULL,folder TEXT NOT NULL,
          files INTEGER NOT NULL CHECK(files>=0),bytes INTEGER NOT NULL CHECK(bytes>=0),
          charged INTEGER NOT NULL CHECK(charged>=bytes),PRIMARY KEY(owner,folder)) STRICT, WITHOUT ROWID;
        INSERT INTO user_root_files ${roots};
        INSERT INTO user_folder_totals ${totals};`);
      for(const [event,[when,body]] of Object.entries(triggers)){
        db.exec(`CREATE TRIGGER ${name(event)} ${when} BEGIN ${body} END`);
      }
    }
    db.exec('COMMIT');
    return true;
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }
}

// Used on isolated restore copies to check both missing and extra rows.
export function checkFileInventory(db){
  for(const event of Object.keys(triggers)){
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name=?").get(name(event)))
      throw Error('Missing file inventory trigger '+name(event));
  }
  for(const [table,query] of [['user_root_files',roots],['user_folder_totals',totals]]){
    const row=db.prepare(`WITH expected AS (${query})
      SELECT EXISTS(SELECT * FROM expected EXCEPT SELECT * FROM ${table})
        OR EXISTS(SELECT * FROM ${table} EXCEPT SELECT * FROM expected) AS mismatch`).get();
    if(row.mismatch)throw Error('File inventory mismatch in '+table);
  }
}
