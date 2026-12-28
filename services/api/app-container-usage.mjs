// SPDX-License-Identifier: AGPL-3.0-only
// Only fixed, internal expressions are interpolated. The source rows and the
// projection use the same SQLite transaction, including cascades and restores.
const sources={
  tracked_history:{readings:()=>'1',bytes:row=>'length('+row+'payload)'},
  app_records:{records:()=>'1',bytes:row=>row+'bytes'},
  app_files:{
    files:()=>'1',bytes:row=>'max('+row+'size,1)',browseable:row=>row+'browseable',
    visibleBytes:row=>'CASE WHEN '+row+'browseable=1 THEN '+row+'size ELSE 0 END'
  }
};
function definition(source){
  const columns=sources[source],fields=Object.keys(columns);
  const keys=source==='tracked_history'?['owner','item','client']:['owner','client'];
  const primary=keys.join(',');
  const changed=keys.map(k=>'new.'+k+'<>old.'+k).join(' OR ');
  const match=keys.map(k=>k+'=old.'+k).join(' AND ');
  const target=source+'_usage';
  const actions=['insert','delete','update'];
  const names=[target,...actions.map(event=>target+'_'+event)];
  const sum='SELECT '+primary+','+fields.map(k=>'sum('+columns[k]('')+') AS '+k).join(',')+
    ' FROM '+source+' GROUP BY '+primary;
  const present="SELECT count(*) AS n FROM sqlite_schema WHERE type IN ('table','trigger') AND name IN ("+
    names.map(name=>"'"+name+"'").join(',')+')';
  const add='INSERT INTO '+target+' VALUES('+keys.map(k=>'new.'+k).join(',')+','+fields.map(k=>columns[k]('new.')).join(',')+
    ') ON CONFLICT('+primary+') DO UPDATE SET '+fields.map(k=>k+'='+k+'+excluded.'+k).join(',')+';';
  const remove='UPDATE '+target+' SET '+fields.map(k=>k+'='+k+'-('+columns[k]('old.')+')').join(',')+
    ' WHERE '+match+';'+
    " SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'Incomplete app usage index') END;"+
    ' DELETE FROM '+target+' WHERE '+match+' AND '+fields[0]+'=0;';
  const build=`
    ${actions.map(event=>'DROP TRIGGER IF EXISTS '+target+'_'+event+';').join('\n')}
    DROP TABLE IF EXISTS ${target};
    CREATE TABLE ${target}(${keys.map(k=>k+' TEXT NOT NULL').join(',')},
      ${fields.map(k=>k+' INTEGER NOT NULL CHECK('+k+'>=0)').join(',')},PRIMARY KEY(${primary})
    ) STRICT, WITHOUT ROWID;
    INSERT INTO ${target} ${sum};
    CREATE TRIGGER ${target}_insert AFTER INSERT ON ${source} BEGIN ${add} END;
    CREATE TRIGGER ${target}_delete AFTER DELETE ON ${source} BEGIN ${remove} END;
    CREATE TRIGGER ${target}_update AFTER UPDATE ON ${source}
      WHEN ${changed} OR
        ${fields.slice(1).map(k=>'('+columns[k]('new.')+')<>('+columns[k]('old.')+')').join(' OR ')}
      BEGIN ${remove} ${add} END;`;
  return {present,build,sum,target};
}

function ensure(db,source){
  const {present,build}=definition(source);
  const installed=db.prepare(present);
  if(installed.get().n===4)return;
  db.exec('BEGIN IMMEDIATE');
  try{
    if(installed.get().n!==4)db.exec(build);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}

// Intended for an offline integrity check, never the request path. Check both
// directions so unexpected rows cannot silently consume a customer's quota.
export function checkAppContainerUsage(db,{legacy=false}={}){
  for(const source of Object.keys(sources)){
    const {present,sum,target}=definition(source);
    const installed=db.prepare(present).get().n;
    // Older, read-only snapshots can predate the optional derived index.
    // Once any part exists, require and check the whole projection.
    if(source==='tracked_history'&&!installed&&
       (legacy||!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='tracked_history'").get()))continue;
    if(installed!==4||db.prepare(`WITH expected AS (${sum})
      SELECT EXISTS(SELECT * FROM expected EXCEPT SELECT * FROM ${target}) OR
        EXISTS(SELECT * FROM ${target} EXCEPT SELECT * FROM expected) AS mismatch`).get().mismatch)
      throw Error('App usage mismatch for '+source);
  }
}

export function recordUsage(db){
  ensure(db,'app_records');
  return {
    serviceUsage:db.prepare("SELECT coalesce(sum(bytes),0) AS used,coalesce(sum(records),0) AS records FROM app_records_usage WHERE client=? AND owner='~app'"),
    accountUsage:db.prepare('SELECT coalesce(sum(bytes),0) AS used FROM app_records_usage WHERE owner=?'),
    containers:db.prepare('SELECT client,bytes,records FROM app_records_usage WHERE owner=? ORDER BY bytes DESC,client')
  };
}

export function fileUsage(db){
  ensure(db,'app_files');
  const account=db.prepare('SELECT coalesce(sum(bytes),0) AS bytes FROM app_files_usage WHERE owner=?');
  const service=db.prepare('SELECT bytes FROM app_files_usage WHERE owner=? AND client=?');
  return {
    aggregate:db.prepare('SELECT client,files,bytes,browseable,visibleBytes FROM app_files_usage WHERE owner=? ORDER BY client'),
    used:(owner,client)=>client===null?account.get(owner).bytes:service.get(owner,client)?.bytes??0
  };
}

export function trackingUsage(db){
  ensure(db,'tracked_history');
  // Photos use INSERT OR REPLACE in older apps. Count their current bytes
  // directly, once per item, independent of the number of readings.
  const aggregate=db.prepare(`SELECT client,sum(size) AS bytes FROM (
    SELECT client,bytes AS size FROM tracked_history_usage WHERE owner=?
    UNION ALL SELECT client,length(payload) AS size FROM tracked_photos WHERE owner=?
  ) GROUP BY client`);
  const items=db.prepare('SELECT DISTINCT item FROM tracked_history_usage WHERE owner=? ORDER BY item');
  return {totals:owner=>aggregate.all(owner,owner),items:owner=>items.all(owner)};
}
