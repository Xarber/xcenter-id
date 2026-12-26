// SPDX-License-Identifier: AGPL-3.0-only
// Only fixed, internal expressions are interpolated. The source rows and the
// projection use the same SQLite transaction, including cascades and restores.
const sources={
  app_records:{records:()=>'1',bytes:row=>row+'bytes'},
  app_files:{
    files:()=>'1',bytes:row=>'max('+row+'size,1)',browseable:row=>row+'browseable',
    visibleBytes:row=>'CASE WHEN '+row+'browseable=1 THEN '+row+'size ELSE 0 END'
  }
};
function definition(source){
  const columns=sources[source],fields=Object.keys(columns);
  const target=source+'_usage';
  const actions=['insert','delete','update'];
  const names=[target,...actions.map(event=>target+'_'+event)];
  const sum='SELECT owner,client,'+fields.map(k=>'sum('+columns[k]('')+') AS '+k).join(',')+
    ' FROM '+source+' GROUP BY owner,client';
  const present="SELECT count(*) AS n FROM sqlite_schema WHERE type IN ('table','trigger') AND name IN ("+
    names.map(name=>"'"+name+"'").join(',')+')';
  const add='INSERT INTO '+target+' VALUES(new.owner,new.client,'+fields.map(k=>columns[k]('new.')).join(',')+
    ') ON CONFLICT(owner,client) DO UPDATE SET '+fields.map(k=>k+'='+k+'+excluded.'+k).join(',')+';';
  const remove='UPDATE '+target+' SET '+fields.map(k=>k+'='+k+'-('+columns[k]('old.')+')').join(',')+
    ' WHERE owner=old.owner AND client=old.client;'+
    " SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'Incomplete app usage index') END;"+
    ' DELETE FROM '+target+' WHERE owner=old.owner AND client=old.client AND '+fields[0]+'=0;';
  const build=`
    ${actions.map(event=>'DROP TRIGGER IF EXISTS '+target+'_'+event+';').join('\n')}
    DROP TABLE IF EXISTS ${target};
    CREATE TABLE ${target}(owner TEXT NOT NULL,client TEXT NOT NULL,
      ${fields.map(k=>k+' INTEGER NOT NULL CHECK('+k+'>=0)').join(',')},PRIMARY KEY(owner,client)
    ) STRICT, WITHOUT ROWID;
    INSERT INTO ${target} ${sum};
    CREATE TRIGGER ${target}_insert AFTER INSERT ON ${source} BEGIN ${add} END;
    CREATE TRIGGER ${target}_delete AFTER DELETE ON ${source} BEGIN ${remove} END;
    CREATE TRIGGER ${target}_update AFTER UPDATE ON ${source}
      WHEN new.owner<>old.owner OR new.client<>old.client OR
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
export function checkAppContainerUsage(db){
  for(const source of Object.keys(sources)){
    const {present,sum,target}=definition(source);
    if(db.prepare(present).get().n!==4||db.prepare(`WITH expected AS (${sum})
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
