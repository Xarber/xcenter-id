// SPDX-License-Identifier: AGPL-3.0-only
// In-memory fixture. No configuration, HTTP, files or user state.
import assert from 'node:assert/strict';
import {createCipheriv,hkdfSync,randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from '../fixtures/database.mjs';
import {openTracking} from '../tracked-items.mjs';

const db=new DatabaseSync(':memory:');
const owner=randomUUID(),key=randomBytes(32);
const client='@dashboard';
const secret=hkdfSync('sha256',key,'','xid.tracking.v1',32);
const items=Array.from({length:8},()=>randomUUID());
const unrelated=process.argv.includes('--shared')?100000:0;
const readings=unrelated?10:6250;
const burst=32;
const options={db,key,accounts:{current:()=>({owner}),linkGrants:()=>[],username:()=>'Sample'},
  friends:{list:()=>unrelated?[{id:'relationship',owner:'peer'}]:[]}};
try{
  db.exec('CREATE TABLE tracked_history(owner TEXT,client TEXT,item TEXT,revision INTEGER,payload BLOB,PRIMARY KEY(owner,item,revision)) STRICT; BEGIN');
  const save=db.prepare('INSERT INTO tracked_history VALUES(?,?,?,?,?)');
  let used=0;
  for(let revision=1;revision<=readings;revision++){
    for(const item of items){
      const iv=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',secret,iv);
      cipher.setAAD(Buffer.from(JSON.stringify([owner,client,item,revision])));
      const payload=Buffer.concat([cipher.update(JSON.stringify({name:'Sample',icon:'tag',battery:95,fields:[],time:revision})),cipher.final()]);
      const record=Buffer.concat([iv,cipher.getAuthTag(),payload]);
      used+=record.length;
      save.run(owner,client,item,revision,record);
    }
  }
  db.exec('COMMIT');
  const start=performance.now();
  const tracking=openTracking(options);
  const setup=performance.now()-start;
  if(unrelated){
    db.exec('BEGIN');
    const share=db.prepare('INSERT INTO tracked_shares VALUES(?,?,?,?)');
    for(let i=0;i<unrelated;i++){
      share.run('sender'+Math.floor(i/10),'item'+i,'recipient'+Math.floor(i/20),'relation'+i);
    }
    db.exec('COMMIT');
  }
  const url=new URL('https://sample.invalid/account/tracked-items');
  const results={};
  for(const name of ['quota','list','notifications']){
    const target=new URL(url);
    if(name==='notifications')target.searchParams.set('view','notifications');
    const durations=[];
    for(let i=0;i<burst;i++){
      const before=performance.now();
      if(name==='quota'){
        const rows=tracking.totals(owner);
        assert.equal(rows.length,1);
        assert.equal(rows[0].bytes,used);
      }else{
        const result=await tracking.handle({method:'GET',headers:{}},target,(code,value)=>{assert.equal(code,200);return value;});
        if(name==='list'){
          assert.equal(result.items.length,items.length);
          for(const row of result.items)assert.equal(row.revision,readings);
        }else{
          assert.deepEqual(result.preferences,{friends:false,apps:false});
          assert.equal(result.items,undefined);
        }
        if(!i)results[name+'Bytes']=Buffer.byteLength(JSON.stringify(result));
      }
      durations.push(performance.now()-before);
    }
    durations.sort((a,b)=>a-b);
    results[name]={totalMs:+durations.reduce((a,b)=>a+b).toFixed(2),p95Ms:+durations[Math.ceil(burst*.95)-1].toFixed(2)};
  }
  console.log(JSON.stringify({readings:readings*items.length,unrelated,burst,setupMs:+setup.toFixed(2),...results}));
}finally{db.close();}
