export const standardStorage=10*1024**2;
export const validStorageCapacity=bytes=>Number.isSafeInteger(bytes)&&bytes>=1024**2&&bytes<=100*1024**4;
export const validDefaultScope=value=>value==='new'||value==='inherited';

export function openStorageDefaults(db){
  db.exec('CREATE TABLE IF NOT EXISTS storage_default_history(since INTEGER PRIMARY KEY,bytes INTEGER NOT NULL) STRICT');
  const lookup=db.prepare('SELECT bytes FROM storage_default_history WHERE since<=? ORDER BY since DESC LIMIT 1');
  const put=db.prepare('INSERT OR REPLACE INTO storage_default_history VALUES(?,?)');
  return {
    current:()=>lookup.get(Number.MAX_SAFE_INTEGER)?.bytes??standardStorage,
    at:created=>lookup.get(created??0)?.bytes??standardStorage,
    set(bytes,scope,now=Date.now()){
      db.exec('BEGIN IMMEDIATE');
      try{
        if(scope==='inherited')db.exec('DELETE FROM storage_default_history');
        put.run(scope==='inherited'?0:now,bytes);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
  };
}
