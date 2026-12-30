// SPDX-License-Identifier: AGPL-3.0-only
// For trusted application schemas only. The caller owns a consistent source
// read transaction and an empty keyed destination. Never serialize SQL dumps.
import {isDeepStrictEqual} from 'node:util';

const quote=name=>'"'+name.replaceAll('"','""')+'"';
const check=ok=>{if(!ok)throw Error('Snapshot failed schema or row verification.');};
const schema=db=>db.prepare(`SELECT type,name,tbl_name,sql FROM sqlite_schema
  WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' ORDER BY rowid`).all();
const pragma=(db,field)=>db.prepare('PRAGMA main.'+field).get()[field];
const internal=name=>name.startsWith('sqlite_');

function layout(db,{name,wr}){
  const fields=db.prepare('SELECT name,pk,hidden FROM pragma_table_xinfo(?) ORDER BY cid').all(name);
  const columns=fields.filter(c=>!c.hidden).map(c=>quote(c.name));
  const order=fields.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>quote(c.name));
  if(!wr){
    const alias=['rowid','_rowid_','oid'].find(key=>!fields.some(c=>c.name.toLowerCase()===key));
    check(alias);
    columns.unshift(alias);
    order.splice(0,order.length,alias);
  }
  check(columns.length&&order.length);
  const table=quote(name);
  return {
    select:'SELECT '+columns.join(',')+' FROM '+table+' ORDER BY '+order.join(','),
    insert:'INSERT INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')',
  };
}

function rows(db,sql){
  // Never round a 64-bit identifier, sequence or timestamp through Number.
  return db.prepare(sql).safeIntegers(true).raw().iterate();
}

export function copySnapshot(source,target){
  const definitions=schema(source);
  const list=source.prepare('PRAGMA main.table_list').all();
  check(list.every(t=>t.type==='table'||t.type==='view'));
  check(list.every(t=>!internal(t.name)||/^(sqlite_schema|sqlite_sequence|sqlite_stat[14])$/.test(t.name)));
  const tables=list.filter(t=>t.type==='table'&&!internal(t.name)).map(t=>layout(source,t));
  const hasSequence=list.some(t=>t.name==='sqlite_sequence');
  if(hasSequence)tables.push(layout(source,{name:'sqlite_sequence',wr:0}));
  check(!schema(target).length);
  target.exec('PRAGMA foreign_keys=OFF; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE');
  try{
    for(const entry of definitions.filter(d=>d.type==='table'))target.prepare(entry.sql).run();
    for(const [i,table] of tables.entries()){
      if(hasSequence&&i===tables.length-1)target.exec('DELETE FROM sqlite_sequence');
      const write=target.prepare(table.insert);
      for(const row of rows(source,table.select))write.run(row);
    }
    for(const entry of definitions.filter(d=>d.type!=='table'))target.prepare(entry.sql).run();
    for(const tag of ['user_version','application_id']){
      const value=pragma(source,tag);
      check(Number.isSafeInteger(value));
      target.exec('PRAGMA '+tag+'='+value);
      check(pragma(target,tag)===value);
    }
    if(list.some(t=>t.name==='sqlite_stat1'))target.exec('ANALYZE');
    check(isDeepStrictEqual(schema(target).sort(byName),definitions.sort(byName)));
    check(!target.prepare('PRAGMA foreign_key_check').get());
    target.exec('COMMIT');
  }finally{
    if(target.isTransaction??target.inTransaction)target.exec('ROLLBACK');
    target.exec('PRAGMA foreign_keys=ON');
  }
  for(const table of tables){
    const other=rows(target,table.select);
    try{
      for(const row of rows(source,table.select))check(isDeepStrictEqual(row,other.next().value));
      check(other.next().done);
    }finally{other.return();}
  }
}
function byName(a,b){return a.name<b.name?-1:a.name>b.name?1:0;}
