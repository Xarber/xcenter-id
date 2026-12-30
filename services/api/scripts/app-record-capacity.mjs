// SPDX-License-Identifier: AGPL-3.0-only
// A private fixture for measure-capacity. No external credentials, accounts or databases.
import {createCipheriv,createHash,randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {DatabaseSync} from '../fixtures/database.mjs';
import {openApplicationData} from '../application-data.mjs';
import {openRecordNames,publicRecordAddress} from '../app-record-names.mjs';
import {openRegistry} from '../registry.mjs';

export function appRecordFixture({work,users,dimensions,writes}){
  const registry=openRegistry(':memory:');
  const client='capacity';
  const registration=registry.submit('developer',client,'https://capacity.invalid/callback');
  registry.approve(registration.id,client);
  registry.verifyApp(registration.id,true);
  const credentials=new Map(users.map(({owner})=>[randomBytes(32).toString('base64url'),{client,owner}]));
  const tokens=[...credentials.keys()];
  const path=join(work,'app.sqlite'),key=randomBytes(32);
  const service='xid-db-'+randomBytes(32).toString('base64url');
  const data=openApplicationData({path,key,registry,accounts:{available:()=>true,storageCapacity:()=>1024**3},authenticate:(t,{privateWrite=false}={})=>{
    const identity=credentials.get(t);
    return identity&&privateWrite?{...identity,currentForCommit:()=>credentials.get(t)===identity}:identity;
  }});
  const db=new DatabaseSync(path);
  const add=fixtureWriter(db,key,client);
  const names=openRecordNames(db,key);
  const expected={appPublic:[],appShared:[]};
  dimensions.inboxShares=dimensions.accounts/5;
  db.exec('BEGIN IMMEDIATE');
  if(writes){
    db.prepare('INSERT INTO app_storage(client,capacity,capacity_override,secret) VALUES(?,?,1,?)').run(
      client,1024**3,createHash('sha256').update(service).digest('hex'));
    for(let i=0;i<dimensions.accounts;i++){
      add('~app','feed','entry-'+i,0,null,'service');
      if(i<dimensions.accounts/5)add(users[0].owner,'personal','story-'+i,0,null,'user0');
    }
    delete dimensions.inboxShares;
  }else for(let i=0;i<dimensions.accounts;i++){
    const owner='author-'+i;
    const address=add(owner,'posts','post',Number(i%10===0),null,'external');
    if(i===0)dimensions.publicSample=address;
    if(i%10===0)expected.appPublic.push([names.address(client,'posts',address),address]);
    if(i<dimensions.inboxShares){
      const letter=add(owner,'letters','post',0,users[0].owner,'external');
      expected.appShared.push([names.address(client,'letters',letter),letter]);
    }
  }
  if(!writes)for(const [index,u] of users.entries()){
    const recipient=users[(index+1)%users.length];
    for(let i=0;i<40;i++)add(u.owner,'posts','post-'+i,0,i<10?recipient.owner:null,u.username);
  }
  db.exec('COMMIT');
  if(!writes){
    // Establish the exact expected first page independently of the SQL
    // queries, including its order. Never return the lookup tokens.
    dimensions.firstPage={};
    for(const [name,rows] of Object.entries(expected)){
      rows.sort(([a],[b])=>a<b?-1:a>b?1:0);
      dimensions.firstPage[name]=rows.slice(0,100).map(row=>row[1]);
      rows.length=0;
    }
  }
  db.close();
  return {
    respond(req,res,url,index){
      req.headers.authorization='Bearer '+(writes&&url.pathname.startsWith('/v1/apps/capacity/data/feed/')?service:tokens[index]);
      return data.handle(req,res,url);
    },
    close(){data.close();registry.close();},
  };
}

export function fixtureWriter(db,key,client){
  const names=openRecordNames(db,key);
  const put=db.prepare(`INSERT INTO app_records VALUES(?,?,?,?,?,?,?,?,?,?${names.extraPlaceholder})`);
  const share=db.prepare('INSERT INTO app_readers VALUES(?,?,?,?,?)');
  function add(owner,collection,id,visible,recipient,writer){
    const address=publicRecordAddress(key,client,owner,id);
    const stored=names.pack({client,owner,collection,id});
    const readers=JSON.stringify(recipient?[recipient]:[]),nonce=randomBytes(12);
    const plain=Buffer.from(JSON.stringify({writer,id,note:'capacity '.repeat(20)}));
    const cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(Buffer.from(JSON.stringify(['xcenter.appdata.v1',client,owner,collection,id,1,visible,readers])));
    const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
    put.run(client,owner,stored.collection,stored.id,stored.public_key,readers,visible,1,plain.length+1024+(recipient?256:0),
      Buffer.concat([nonce,cipher.getAuthTag(),encrypted]),...names.labelValues(stored));
    if(recipient)share.run(client,owner,stored.collection,stored.id,recipient);
    return address;
  }
  return add;
}
