// SPDX-License-Identifier: AGPL-3.0-only
// Only used by the local fixture. No configuration is loaded from production.
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {accountMetadata,profileEnvelope} from '../account-metadata.mjs';
import {createAccounts} from '../accounts.mjs';
import {createAdminSearch} from '../admin-search.mjs';
import {openStore} from '../store.mjs';

export function dashboardFixture({db,database,origin,work,users,dimensions}){
  const profileKey=randomBytes(32);
  const metadata=accountMetadata(profileKey);
  const accounts=createAccounts({database,profileKey,origin,sendVerification:()=>{throw Error('No external deliveries in the fixture.');}});
  const records=openStore(join(work,'records.sqlite'),randomBytes(32));
  const search=process.argv[4]==='admin'?createAdminSearch({accounts}):null;
  const q=sql=>db.prepare(sql);
  const account=q('INSERT INTO accounts VALUES(?,?,?)');
  const profile=q('INSERT INTO identity_profiles VALUES(?,?,?,?,?)');
  const session=q('INSERT INTO account_sessions VALUES(?,?,?,?)');
  const key=q("INSERT INTO passkeys VALUES(?,?,?,zeroblob(70),0,'[]',?)");
  const email=q('INSERT INTO verified_emails VALUES(?,?,?)');
  const choice=q('INSERT INTO email_signin_preferences(owner,address) VALUES(?,?)');
  const restrict=q('INSERT INTO account_restrictions VALUES(?,?)');
  const activity=q('INSERT INTO account_activity(owner,kind,subject,detail,created) VALUES(?,?,?,?,?)');
  const app=q('INSERT INTO connected_apps VALUES(?,?,?,?)');
  const now=Date.now();
  const active=dimensions.active;
  const picture=Buffer.alloc(16384,1).toString('base64');
  Object.assign(dimensions,{sessions:dimensions.accounts*2,records:80,avatarBytes:16384});
  db.exec('BEGIN');
  for(let i=0;i<dimensions.accounts;i++){
    const hot=i<active,owner=hot?users[i].owner:'index-'+i,username='user'+i;
    const label=(kind,id,text)=>hot?metadata.label(kind,owner,id,text):text;
    account.run(owner,username,now);
    profile.run(owner,username,hot||search?profileEnvelope(profileKey,owner,username,
      {givenName:username,surname:'Person',ageRange:'adult',picture:hot||i%100===1?picture:undefined}):'Inactive','','');
    const address=username+'@example.invalid';
    email.run(owner,address,now);
    if(hot)choice.run(owner,address);
    else if(i%20===0)restrict.run(owner,i%40===0?'deleted':'locked');
    for(let n=0;n<2;n++){
      const token=randomBytes(32).toString('base64url');
      session.run(createHash('sha256').update(token).digest('hex'),owner,now-n,now+3600000);
      if(hot&&!n)users[i].cookie='__Host-authnjs='+token;
    }
    const id='key-'+i;
    key.run(id,owner,label('passkey',id,username+' key'),now);
    if(hot){
      for(let j=0;j<20;j++){
        const created=now-j;
        activity.run(owner,'connected',...metadata.activity(owner,'connected',created,username,{index:j}),created);
        const client='app-'+j;
        app.run(owner,client,label('connected-app',client,username+' app '+j),created);
      }
    }
  }
  if(search){
    q('INSERT INTO account_flags(owner,admin) VALUES(?,1)').run(users[0].owner);
    dimensions.searchable=dimensions.accounts-q("SELECT COUNT(*) AS n FROM account_restrictions WHERE status='deleted'").get().n;
  }
  db.exec('COMMIT');
  const source='app-0',dataset='sample';
  for(const u of users){
    for(let n=0;n<dimensions.records;n++){
      const record=records.create(u.owner,source,dataset,{user:u.username,n,text:'Test data '.repeat(24)});
      assert.ok(record);
      if(!n)u.record=record;
    }
  }
  return {
    accounts,
    async serve(req,res,url,u,send){
      if(search&&url.pathname==='/account/admin/search')return search(req,res,url);
      if(url.pathname==='/records'||url.pathname==='/edit'){
        const current=accounts.current(req);
        assert.equal(current?.owner,u.owner);
        if(url.pathname==='/records')return send(records.read(current.owner,source,source,dataset));
        assert.equal(req.method,'POST');
        u.record=records.update(current.owner,source,dataset,u.record.id,u.record.revision,
          {user:u.username,n:0,text:'Test data '.repeat(24)});
        assert.ok(u.record);
        return send({revision:u.record.revision});
      }
      return accounts.handle(req,res,url.pathname);
    },
    close(){records.close();}
  };
}
