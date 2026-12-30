// SPDX-License-Identifier: AGPL-3.0-only
// Synthetic accounts only. No configuration or production paths are read.
import {createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from '../fixtures/database.mjs';
import {createAccounts} from '../accounts.mjs';
import {profileEnvelope} from '../account-metadata.mjs';
import {createFriendRoutes,openFriends} from '../account-friends.mjs';

export function friendDirectoryFixture(size=100){
  const root=mkdtempSync(join(tmpdir(),'xid-directory-'));
  const database=join(root,'accounts.sqlite');
  const key=randomBytes(32);
  const accounts=createAccounts({database,origin:'https://example.test',profileKey:key});
  const friends=openFriends(database,accounts.available);
  const db=new DatabaseSync(database);
  const add=db.prepare('INSERT INTO accounts VALUES(?,?,0)');
  const save=db.prepare("INSERT OR REPLACE INTO identity_profiles VALUES(?,?,?,'','')");
  const flags=db.prepare('INSERT INTO account_flags(owner) VALUES(?)');
  const connect=db.prepare('INSERT INTO friendships VALUES(?,?,?,?)');
  const now=Date.now();
  function setProfile(owner,username,picture){
    save.run(owner,username,profileEnvelope(key,owner,username,{
      givenName:'Demo',surname:'Fixture',ageRange:'adult',picture,
    }));
  }
  db.exec('BEGIN');
  for(let i=0;i<=size;i++){
    const owner=i?'friend'+i:'demo';
    add.run(owner,owner);
    setProfile(owner,owner,randomBytes(20480).toString('base64'));
    flags.run(owner);
    if(i)connect.run('link'+i,'demo',owner,now-i);
  }
  const token=randomBytes(24).toString('base64url');
  db.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)')
    .run(createHash('sha256').update(token).digest('hex'),'demo',now,now+600000);
  db.exec('COMMIT');
  const route=createFriendRoutes({accounts,friends,contactReference:(_,__,id)=>'ref-'+id});
  async function get(headers={}){
    let status,body;
    await route({method:'GET',headers:{cookie:'__Host-authnjs='+token,...headers}},{
      writeHead(code){status=code;return this;},
      end(value){body=value;},
    },'/account/friends');
    return {status,body};
  }
  return {accounts,db,friends,get,setProfile,close(){
    friends.close();
    db.close();
    rmSync(root,{recursive:true,force:true});
  }};
}
