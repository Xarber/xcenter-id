// SPDX-License-Identifier: AGPL-3.0-only
// Only used by the private loopback fixture with freshly generated identities.
import {randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from '../fixtures/database.mjs';
import {join} from 'node:path';
import {fixtureWriter} from './app-record-capacity.mjs';
import {openRegistry} from '../registry.mjs';
import {openApplicationData} from '../application-data.mjs';

export function permissionFixture({work,accounts,users,dimensions,small}){
  const registration=join(work,'registry.sqlite'),path=join(work,'containers.sqlite');
  const registry=openRegistry(registration);
  const key=randomBytes(32);
  const api=openApplicationData({path,key,accounts,registry});
  const catalog=new DatabaseSync(registration),db=new DatabaseSync(path);
  const add=catalog.prepare("INSERT INTO clients(id,developer,name,callback,client,status) VALUES(?,?,?,?,?,'active')");
  const profile=catalog.prepare("INSERT INTO app_profiles VALUES(?, 'A test app', '', '[]', 1)");
  const brand=catalog.prepare("INSERT INTO client_brand VALUES(?, 'Test', ?)");
  const storage=db.prepare('INSERT INTO app_storage(client,shared,requests) VALUES(?,?,?)');
  const grant=db.prepare('INSERT INTO app_data_grants VALUES(?,?,?,?)');
  const icon='data:image/png;base64,'+Buffer.alloc(16384,3).toString('base64');
  dimensions.registrations=small?300:10000;
  dimensions.linked=20;
  const exports=['collections','letters','notes','scores'];
  catalog.exec('BEGIN');db.exec('BEGIN');
  for(let i=0;i<dimensions.registrations;i++){
    const id=randomUUID(),client='app-'+i,linked=i<dimensions.linked;
    const owner=linked?users[0].owner:'index-'+i;
    add.run(id,owner,(linked?'A':'B')+String(i).padStart(6,'0'),'https://app.example.invalid/cb',client);
    profile.run(id);
    if(linked)brand.run(id,icon);
    if(i===19)dimensions.registration=id;
    const requests=i<16?[]:linked?exports.map((collection,j)=>({collection,source:'app-'+j,label:'Read '+collection})):[];
    storage.run(client,JSON.stringify(i<4?exports:[]),JSON.stringify(requests));
    if(!linked)continue;
    const write=fixtureWriter(db,key,client);
    for(const [n,user] of users.entries()){
      write(user.owner,'fixtures','personal',0,null,user.username);
      accounts.rememberApp(user.owner,client,user.username+' app '+i,randomUUID());
      if(n%2===0)for(const r of requests)grant.run(user.owner,r.source,client,r.collection);
    }
  }
  catalog.exec('COMMIT');db.exec('COMMIT');
  db.close();catalog.close();
  return {serve:(...args)=>api.handle(...args),containers:api.containers,close(){api.close();registry.close();}};
}
