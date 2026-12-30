import {Decrypter} from 'age-encryption';
import {exportIdentity} from './sealed-stream.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {openRegistry} from './registry.mjs';
import {openApplicationData} from './application-data.mjs';

test('verified app databases isolate users and services, encrypt records and gate public and delegated reads',async()=>{
 const registry=openRegistry(':memory:');
 const registrations=['a','b'].map(client=>{const r=registry.submit('developer',client,'https://'+client+'.example.test/callback');registry.approve(r.id,client);registry.verifyApp(r.id,true);return r;});
 const principal=token=>({['a'.repeat(25)]:{owner:'user1',client:'a'},['b'.repeat(25)]:{owner:'user1',client:'b'},['c'.repeat(25)]:{owner:'user2',client:'a'}}[token]);
 let extraBytes=0;
 let sourceLinked=true;
 const accounts={storageCapacity:()=>4096,ownerForUsername:username=>username==='bob'?'user2':username==='alice'?'user1':null,linkedGrant:(_owner,client)=>sourceLinked||client!=='a'?'fixture-grant':null,available:()=>true,isDisconnected:()=>false,current:req=>req.headers.cookie==='session'?{owner:'developer'}:req.headers.cookie==='user'?{owner:'user1'}:req.headers.cookie==='admin'?{owner:'admin'}:null,
  allowsMutation:req=>req.headers.origin==='https://id.example.test',recentlyConfirmed:()=>true,adminStatus:req=>req.headers.cookie==='admin'?200:403,auditAdmin:()=>{}};
 const data=openApplicationData({path:':memory:',key:Buffer.alloc(32,7),registry,accounts,authenticate:principal,otherUsage:()=>extraBytes});
 const server=createServer((req,res)=>void data.handle(req,res,new URL(req.url,'http://localhost'))).listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const request=(path,{token,body,method='GET',revision,...extra}={})=>fetch(base+path,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{}),...(revision?{'if-match':revision}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})});
 try{
  assert.equal((await request('/v1/apps/a/data/posts/one',{method:'PUT',body:{data:'secret',public:false},revision:'"0"'})).status,401);
  const write=await request('/v1/apps/a/data/posts/one',{token:'a'.repeat(25),method:'PUT',body:{data:{text:'private'},public:false},revision:'"0"'});assert.equal(write.status,200);
  assert.equal(data.containers('user1')[0].client,'a');
  assert.ok(data.accountUsage('user1')>1024);
  assert.equal(data.accountUsage('user2'),0);
  extraBytes=3500;
  assert.equal((await request('/v1/apps/b/data/posts/two',{token:'b'.repeat(25),method:'PUT',body:{data:'backup',public:false},revision:'"0"'})).status,409);
  extraBytes=0;
  assert.equal(registry.verifyApp(registrations[1].id,false),true);
  const privateBackup='/v1/apps/b/data/backups/profile';
  const userB='b'.repeat(25);
  assert.equal((await request(privateBackup,{token:userB,method:'PUT',revision:'"0"',body:{data:{label:'private backup'},public:false}})).status,200);
  assert.equal((await (await request(privateBackup,{token:userB})).json()).data.label,'private backup');
  assert.equal((await request(privateBackup,{token:userB,method:'PUT',revision:'"1"',body:{data:'publish',public:true}})).status,403);
  assert.equal((await request('/public/apps/b/data/backups')).status,404);
  assert.equal((await request(privateBackup,{token:userB,method:'DELETE',revision:'"1"'})).status,200);
  assert.equal((await request('/account/app-storage/'+registrations[1].id,{method:'POST',body:{action:'rotate-key'},cookie:'session',origin:'https://id.example.test'})).status,403);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'b'.repeat(25)})).status,403);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'c'.repeat(25)})).status,404);
  assert.deepEqual((await (await request('/public/apps/a/data/posts')).json()).records,[]);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'a'.repeat(25),method:'PUT',body:{data:{text:'changed'},public:true},revision:'"0"'})).status,409);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'a'.repeat(25),method:'PUT',body:{data:{text:'published'},public:true},revision:'"1"'})).status,200);
  const pub=await (await request('/public/apps/a/data/posts')).json();assert.equal(pub.records[0].sha256,createHash('sha256').update('{"text":"published"}').digest('hex'));assert.equal(pub.records[0].data.text,'published');assert.equal(pub.records[0].id.includes('user1'),false);
  assert.equal((await request('/public/apps/a/data/posts/'+pub.records[0].id)).status,200);
  const chat=await request('/v1/apps/a/data/messages/private_1',{token:'a'.repeat(25),method:'PUT',revision:'"0"',body:{data:{text:'Only Bob can read this'},public:false,readers:['bob']}});assert.equal(chat.status,200);
  const shared=await (await request('/v1/apps/a/data/messages',{token:'c'.repeat(25)})).json();assert.equal(shared.records[0].shared,true);assert.equal(shared.records[0].data.text,'Only Bob can read this');
  assert.equal((await request('/v1/apps/a/data/messages/'+shared.records[0].id,{token:'c'.repeat(25)})).status,200);
  assert.equal((await request('/v1/apps/a/data/messages/private_1',{token:'c'.repeat(25),method:'DELETE',revision:'"1"'})).status,409);
  assert.equal((await (await request('/public/apps/a/data/messages')).json()).records.length,0);
  await request('/v1/apps/a/data/messages/private_1',{token:'a'.repeat(25),method:'PUT',revision:'"1"',body:{data:{text:'Withdrawn'},public:false,readers:[]}});
  assert.equal((await request('/v1/apps/a/data/messages/'+shared.records[0].id,{token:'c'.repeat(25)})).status,404);
  const manage=(i,body)=>request('/account/app-storage/'+registrations[i].id,{method:'POST',body,cookie:'session',origin:'https://id.example.test'});
  assert.equal((await manage(0,{action:'sharing',shared:['posts']})).status,200);
  assert.equal((await manage(1,{action:'sharing',shared:[],requests:[{source:'a',collection:'posts',label:'Read your posts in A'}]})).status,200);
  sourceLinked=false;
  assert.equal(data.requestsForOwner('user1','b')[0].linked,false);
  assert.equal(data.authorize('user1','b',['a/posts']),false);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'b'.repeat(25)})).status,403);
  sourceLinked=true;
  data.authorize('user1','b',['a/posts']);assert.equal((await request('/v1/apps/a/data/posts/one',{token:'b'.repeat(25)})).status,200);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'b'.repeat(25),method:'DELETE',revision:'"2"'})).status,403);
  sourceLinked=false;
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'b'.repeat(25)})).status,403);
  sourceLinked=true;
  data.authorize('user1','b',[]);assert.equal((await request('/v1/apps/a/data/posts/one',{token:'b'.repeat(25)})).status,403);
  const key=await (await manage(0,{action:'rotate-key'})).json();assert.ok(key.secret.startsWith('xid-db-'));
  assert.equal((await request('/v1/apps/b/data/posts/one',{token:key.secret})).status,401);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:key.secret})).status,404);
  assert.equal((await request('/v1/apps/a/data/posts/service',{token:key.secret,method:'PUT',revision:'"0"',body:{data:'backend only',public:false}})).status,200);
  const contenders=await Promise.all(Array.from({length:12},(_,i)=>request('/v1/apps/a/data/posts/only_one',{
    token:key.secret,method:'PUT',revision:'"0"',body:{data:{i},public:false},
  })));
  assert.equal(contenders.filter(response=>response.status===200).length,1);
  assert.equal(contenders.filter(response=>response.status===409).length,11);
  const winner=await (await request('/v1/apps/a/data/posts/only_one',{token:key.secret})).json();
  assert.equal(winner.data.i,contenders.findIndex(response=>response.status===200));
  assert.equal((await request('/v1/apps/a/data/posts/only_one',{token:key.secret,method:'DELETE',revision:'"1"'})).status,200);
  const database=await (await request('/account/app-storage/'+registrations[0].id,{cookie:'session'})).json();
  assert.equal(database.records,1);
  assert.ok(database.used<data.accountUsage('user1'));
  assert.equal((await manage(0,{action:'capacity',capacity:1024**3})).status,403);
  const defaults='/account/admin/service-storage-defaults',app='/account/app-storage/'+registrations[0].id;
  const admin={cookie:'admin',origin:'https://id.example.test'};
  const mb=1024**2;
  for(const action of ['rotate-key','revoke-key'])
    assert.equal((await request(app,{...admin,method:'POST',body:{action}})).status,403);
  const capacity=async path=>(await (await request(path,admin)).json()).capacity;
  assert.equal((await request(app,{...admin,method:'POST',body:{action:'capacity',capacity:10*mb}})).status,200);
  assert.equal((await request(defaults,{...admin,method:'POST',body:{capacity:20*mb,scope:'new'}})).status,200);
  assert.equal(await capacity('/account/app-storage/'+registrations[1].id),10*mb);
  const added=registry.submit('developer','Later','https://later.example.test/callback');registry.approve(added.id,'later');
  assert.equal(await capacity('/account/app-storage/'+added.id),20*mb);
  assert.equal((await request(defaults,{...admin,method:'POST',body:{capacity:30*mb,scope:'inherited'}})).status,200);
  assert.equal(await capacity('/account/app-storage/'+added.id),30*mb);
  assert.equal(await capacity(app),10*mb);
  assert.equal((await request(app,{...admin,method:'POST',body:{action:'reset-capacity'}})).status,200);
  assert.equal(await capacity(app),30*mb);

  assert.equal((await request('/account/file-containers/a',{cookie:'user'})).status,404);
  assert.equal((await request('/account/file-container-preferences',{cookie:'session',origin:'https://id.example.test','x-authnjs-request':'account-consent',method:'POST',body:{developerRecords:true}})).status,200);
  assert.equal(data.containers('user1').find(item=>item.client==='a').showInFiles,true);
  assert.equal(data.containers('user1').find(item=>item.client==='a').canManage,false);
  const container=(path='',extra={})=>request('/account/file-containers/a'+path,{cookie:'session',...extra});
  assert.equal((await container('',{cookie:'user'})).status,404);
  assert.equal((await container('/posts',{cookie:'user'})).status,404);
  assert.equal((await container('/posts/one',{cookie:'user'})).status,404);
  assert.equal((await container('/posts/one?edit=1',{cookie:'user'})).status,404);
  assert.equal((await container('/posts/one?edit=1',{cookie:'admin'})).status,404);
  assert.equal((await container('/posts/one',{cookie:'user',method:'PUT',body:{data:42,revision:0}})).status,404);
  assert.deepEqual((await (await container()).json()).collections,[]);
  const details={method:'PUT',body:{data:{private:true},revision:0},origin:'https://id.example.test','x-authnjs-request':'account-consent'};
  assert.equal((await container('/posts/one',{...details,'x-authnjs-request':'other'})).status,403);
  assert.equal((await container('/posts/one',details)).status,200);
  assert.equal((await container('/posts/one',details)).status,409);
  assert.equal((await container('/posts/service')).status,404);
  assert.equal(data.containers('developer').find(item=>item.client==='a').canManage,true);
  assert.deepEqual((await (await container()).json()).collections,[{collection:'posts',records:1,bytes:1024+Buffer.byteLength(JSON.stringify({private:true}))}]);
  const personalListing=await container('/posts');
  assert.equal(personalListing.status,200);
  assert.deepEqual(await personalListing.json(),{
    records:[{id:'one',bytes:1024+Buffer.byteLength('{"private":true}'),sha256:createHash('sha256').update('{"private":true}').digest('hex')}],
    nextCursor:null,
  });
  const finderListing=await (await container('/posts?finder=1')).json();
  const finderBytes=Buffer.from(await (await container('/posts/one?finder=1')).arrayBuffer());
  assert.equal(finderListing.records[0].revision,1);
  assert.equal(finderListing.records[0].contentBytes,finderBytes.length);
  assert.deepEqual(JSON.parse(finderBytes.toString()),{private:true});
  assert.equal((await container('/posts?finder=1',{cookie:'user'})).status,404);
  const servicePath='/account/app-storage/'+registrations[0].id+'/browse/posts';
  const serviceListing=await request(servicePath,{cookie:'session'});
  const decrypt=new Decrypter(),foreign=new Decrypter();
  decrypt.addIdentity(await exportIdentity(Buffer.alloc(32,7),'service','a'));
  foreign.addIdentity(await exportIdentity(Buffer.alloc(32,7),'service','b'));
  let previous=null;
  for(const flag of ['','?edit=1','?finder=1']){
    const download=await request(servicePath+'/service'+flag,{cookie:'session'});
    assert.equal(download.status,200);
    assert.match(download.headers.get('content-disposition'),/service[.]json[.]age$/);
    assert.equal(download.headers.get('cache-control'),'no-store');
    const ciphertext=Buffer.from(await download.arrayBuffer());
    assert.equal(ciphertext.length,Number(download.headers.get('content-length')));
    assert.equal(ciphertext.includes('backend only'),false);
    assert.notDeepEqual(ciphertext,previous);previous=ciphertext;
    assert.equal(JSON.parse(await decrypt.decrypt(ciphertext,'text')),'backend only');
    await assert.rejects(foreign.decrypt(ciphertext));
    await assert.rejects(decrypt.decrypt(ciphertext.subarray(0,-1)));
  }
  assert.equal((await request(servicePath+'/service',{cookie:'user'})).status,404);
  assert.equal((await request(servicePath+'/service',{cookie:'admin'})).status,404);
  const meta=await (await request(servicePath+'/service?metadata=1&edit=1',{cookie:'session'})).json();
  assert.equal(meta.id,'service');assert.equal(meta.data,undefined);
  assert.equal(serviceListing.status,200);
  assert.deepEqual((await serviceListing.json()).records.map(({id,sha256})=>({id,sha256})),[
    {id:'service',sha256:createHash('sha256').update(JSON.stringify('backend only')).digest('hex')},
  ]);
  assert.equal((await request(servicePath,{cookie:'user'})).status,404);
  assert.deepEqual(await (await container('/posts/one?edit=1')).json(),{revision:1,data:{private:true},sha256:createHash('sha256').update('{"private":true}').digest('hex')});
  assert.deepEqual(await (await container('/posts/one')).json(),{private:true});
  assert.equal((await container('/posts/one',{...details,method:'DELETE',body:{revision:1}})).status,200);
  assert.equal((await container('/posts/one')).status,404);
  assert.equal((await request('/account/file-container-preferences',{cookie:'session',origin:'https://id.example.test','x-authnjs-request':'account-consent',method:'POST',body:{developerRecords:false}})).status,200);
  assert.equal((await container('/posts/one')).status,404);
  data.revokeApp('user1','a');
  assert.equal(data.accountUsage('user1'),0);
  assert.equal((await request('/v1/apps/a/data/posts/service',{token:key.secret})).status,200);
  assert.equal((await request('/v1/apps/a/data/posts/one',{token:'a'.repeat(25)})).status,404);
  assert.equal(registry.verifyApp(registrations[0].id,false),true);
  assert.equal((await request('/v1/apps/a/data/posts/service',{token:key.secret})).status,401);
  assert.equal(registry.verifyApp(registrations[0].id,true),true);
  await manage(0,{action:'revoke-key'});assert.equal((await request('/v1/apps/a/data/posts/service',{token:key.secret})).status,401);
  registry.moderate('developer',registrations[0].id,'restrict');assert.equal((await request('/public/apps/a/data/posts')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));data.close();registry.close();}
});

test('hosted payload ciphertext authenticates publication and recipient flags at rest',async()=>{
 const {mkdtempSync,readFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {DatabaseSync}=await import('./fixtures/database.mjs');
 const dir=mkdtempSync(join(tmpdir(),'xcenter-db-')),path=join(dir,'data.sqlite');
 const registry=openRegistry(':memory:');const app=registry.submit('developer','A','https://a.example.test/callback');registry.approve(app.id,'a');registry.verifyApp(app.id,true);
 const service=openApplicationData({path,key:Buffer.alloc(32,19),registry,accounts:{available:()=>true,isDisconnected:()=>false,linkedGrant:()=> 'fixture',current:()=>({owner:'user'})},authenticate:()=>({client:'a',owner:'user'})});
 const server=createServer((req,res)=>void service.handle(req,res,new URL(req.url,'http://localhost'))).listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 try{
  const secret='Sensitive private record '+Date.now();
  assert.equal((await fetch(base+'/v1/apps/a/data/posts/one',{method:'PUT',headers:{authorization:'Bearer '+ 'x'.repeat(25),'content-type':'application/json','if-match':'"0"'},body:JSON.stringify({data:{secret},public:false})})).status,200);
  assert.equal(readFileSync(path).includes(Buffer.from(secret)),false);
  const db=new DatabaseSync(path);db.prepare('UPDATE app_records SET public=1').run();db.close();
  const response=await fetch(base+'/public/apps/a/data/posts');assert.equal(response.status,500);assert.equal((await response.text()).includes(secret),false);
  const upload=base+'/v1/apps/a/files/uploads';
  const headers={authorization:'Bearer '+'x'.repeat(25),'content-type':'application/json'};
  const initiate=await fetch(upload,{method:'POST',headers,body:JSON.stringify({name:'private-backup.zip',size:0})});
  assert.equal(initiate.status,201);
  const {id}=await initiate.json();
  assert.equal((await fetch(upload+'/'+id,{method:'POST',headers,body:'{}'})).status,201);
  assert.equal(readFileSync(path).includes(Buffer.from('private-backup.zip')),false);
  const changed=new DatabaseSync(path);
  changed.prepare('UPDATE app_files SET browseable=1 WHERE id=?').run(id);
  changed.close();
  const binary=await fetch(base+'/account/app-files/a/'+id);
  assert.equal(binary.status,500);
  assert.doesNotMatch(await binary.text(),/private-backup/);
 }finally{await new Promise(resolve=>server.close(resolve));service.close();registry.close();rmSync(dir,{recursive:true,force:true});}
});

test('container files are quota-bound, app-scoped, and browsed only with the permitted visibility',async t=>{
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {DatabaseSync}=await import('./fixtures/database.mjs');
  const dir=mkdtempSync(join(tmpdir(),'xcenter-snapshot-'));
  const path=join(dir,'app-data.sqlite');
  const registry=openRegistry(':memory:');
  const primary=registry.submit('developer','Backup','https://backup.example.test/return');
  const other=registry.submit('developer','Other','https://other.example.test/return');
  registry.approve(primary.id,'backup');registry.approve(other.id,'other');
  const user='u'.repeat(30), developer='d'.repeat(30), stranger='s'.repeat(30), wrongApp='w'.repeat(30);
  const principals=new Map([
    [user,{owner:'player',client:'backup'}],[developer,{owner:'developer',client:'backup'}],
    [stranger,{owner:'stranger',client:'backup'}],[wrongApp,{owner:'player',client:'other'}],
  ]);
  const data=openApplicationData({
    path,key:Buffer.alloc(32,9),registry,authenticate:token=>principals.get(token),
    accounts:{storageCapacity:()=>700000,available:()=>true,linkedGrant:()=> 'linked',
      current:req=>req.headers.cookie?{owner:req.headers.cookie}:null,adminStatus:()=>403,
      allowsMutation:()=>true,recentlyConfirmed:()=>true},
  });
  const server=createServer((req,res)=>void data.handle(req,res,new URL(req.url,'http://localhost'))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));data.close();registry.close();rmSync(dir,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port;
  const call=(path,{token,cookie,method='GET',payload,revision}={})=>fetch(base+path,{method,
    headers:{...(token?{authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{}),
      ...(payload?{'content-type':'application/json'}:{}),'X-AuthNJS-Request':'account-consent',...(revision?{'if-match':revision}:{})},
    ...(payload?{body:JSON.stringify(payload)}:{})});
  const files='/v1/apps/backup/files',uploads=files+'/uploads',browser='/account/app-files/backup';
  const portal='/account/app-storage/'+primary.id;
  const backups='/account/app-backups/backup', appBackups='/v1/apps/backup/backups';
  const backup=(path='',options={})=>call(backups+path,{cookie:'player',...options});

  const start=(token,payload)=>call(uploads,{token,payload,method:'POST'});
  const status=(token,id)=>call(uploads+'/'+id,{token});
  const write=(token,id,position,bytes)=>call(uploads+'/'+id,{token,method:'PUT',payload:{position,content:bytes.toString('base64')}});
  const complete=(token,id)=>call(uploads+'/'+id,{token,method:'POST',payload:{}});
  const manage=payload=>call(portal,{cookie:'developer',method:'POST',payload});
  const list=async (path,options)=>(await (await call(path,options)).json()).files;

  assert.equal((await start(wrongApp,{name:'backup.zip',size:1})).status,403);
  assert.equal((await start(user,{name:'../backup.zip',size:1})).status,422);
  let {id,chunkSize}=await (await start(user,{name:'Beat Saber.zip',size:600000,browseable:true})).json();
  assert.equal(data.accountUsage('player'),600000);
  assert.equal((await start(user,{name:'other.zip',size:100001})).status,409);
  assert.equal((await status(stranger,id)).status,404);
  assert.equal((await complete(user,id)).status,409);
  assert.equal(data.containers('player').length,0);
  const content=Buffer.alloc(600000,42);
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal((await write(user,id,0,content.subarray(0,chunkSize))).status,200);
  assert.equal((await write(user,id,0,content.subarray(0,chunkSize))).status,200);
  assert.equal((await write(user,id,chunkSize,content.subarray(chunkSize))).status,200);
  assert.equal((await complete(user,id)).status,201);
  assert.equal((await complete(user,id)).status,200);
  const [original]=await list(browser,{cookie:'player'});
  assert.equal(original.name,'Beat Saber.zip');
  assert.equal(original.sha256,digest(content));
  assert.deepEqual(await (await call(files+'/'+id+'?metadata=1',{token:user})).json(),original);
  assert.equal((await call(files+'/'+id+'?metadata=1',{token:stranger})).status,404);
  assert.equal(data.containers('player')[0].showInFiles,true);
  assert.equal(data.containers('player')[0].canManage,false);
  assert.equal(data.containers('player')[0].visibleBytes,600000);

  assert.equal(data.canProtectAppData('player','backup'),false);
  assert.equal((await call(portal,{cookie:'player',method:'POST',payload:{action:'protected-storage-support',enabled:true}})).status,403);
  assert.equal((await manage({action:'protected-storage-support',enabled:true})).status,200);
  assert.equal(data.canProtectAppData('player','backup'),true);
  assert.equal((await manage({action:'protected-storage-support',enabled:false})).status,200);
  assert.equal(data.canProtectAppData('player','backup'),false);
  assert.equal((await manage({action:'backup-policy',enabled:true,restore:false,version:1})).status,200);
  const beforeSnapshots=data.accountUsage('player');
  const largeSnapshots=[];
  for(let index=0;index<3;index++){
    const copy=await backup('',{method:'POST'});
    assert.equal(copy.status,201);
    largeSnapshots.push(await copy.json());
  }
  assert.equal(data.accountUsage('player')-beforeSnapshots,3*1024);
  for(const copy of largeSnapshots)assert.equal((await backup('/'+copy.id,{method:'DELETE'})).status,200);
  assert.equal((await manage({action:'backup-policy',enabled:false})).status,200);
  const result=await call(browser+'/'+id,{cookie:'player'});
  assert.equal(result.headers.get('content-type'),'application/octet-stream');
  assert.match(result.headers.get('content-disposition'),/attachment/);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),content);
  assert.equal((await call('/account/files/'+id,{cookie:'player'})).status,404);
  assert.equal((await call(browser+'/'+id,{cookie:'stranger'})).status,404);
  assert.equal((await call(browser+'/'+id,{cookie:'player',method:'DELETE'})).status,405);
  assert.equal((await call('/public/apps/backup/files/'+id)).status,404);
  assert.equal((await call(files+'/'+id,{token:user,method:'PUT',payload:{browseable:false}})).status,200);
  assert.equal((await call(browser+'/'+id,{cookie:'player'})).status,404);
  assert.deepEqual(await list(browser,{cookie:'player'}),[]);
  assert.equal(data.containers('player')[0].showInFiles,true);
  assert.equal(data.containers('player')[0].canBrowse,false);
  assert.equal((await call('/account/file-container-preferences',{cookie:'player',method:'POST',payload:{showAll:false}})).status,200);
  assert.equal(data.containers('player')[0].showInFiles,false);
  assert.equal((await start(user,{name:'invalid.zip',size:1,editable:true})).status,422);
  assert.equal((await call(files+'/'+id,{token:user,method:'PUT',payload:{browseable:true,editable:true}})).status,200);
  assert.equal((await list(browser,{cookie:'player'}))[0].editable,true);
  assert.equal(data.containers('player')[0].showInFiles,true);
  assert.equal(data.containers('player')[0].canBrowse,true);
  assert.equal((await call('/account/file-container-preferences',{cookie:'player',method:'POST',payload:{developerRecords:true}})).status,200);
  assert.equal(data.containers('player')[0].canManage,false);
  const edit=(path,method,payload)=>call(browser+path,{cookie:'player',method,payload});
  assert.equal((await call(browser+'/'+id,{cookie:'stranger',method:'PUT',payload:{name:'foreign.zip'}})).status,404);
  assert.equal((await fetch(base+browser+'/'+id,{method:'DELETE',headers:{cookie:'player'}})).status,403);
  assert.equal((await edit('/'+id,'PUT',{name:'renamed.zip'})).status,200);
  const [renamed]=await list(browser,{cookie:'player'});
  assert.equal(renamed.name,'renamed.zip');
  assert.equal(renamed.sha256,original.sha256);
  // Account holders may rename and delete eligible
  // files, but may not upload or replace contents.
  assert.equal((await edit('/uploads','POST',{replace:id,size:700001})).status,403);
  assert.equal((await edit('/uploads','POST',{replace:id,size:3})).status,403);
  assert.equal((await edit('/uploads','POST',{name:'forbidden.zip',size:3})).status,403);
  assert.equal(data.accountUsage('player'),600000);

  const unchanged=await call(browser+'/'+id,{cookie:'player'});
  assert.equal(unchanged.status,200);
  assert.deepEqual(Buffer.from(await unchanged.arrayBuffer()),content);

  // The editable flag still controls rename/delete.
  assert.equal((await call(files+'/'+id,{token:user,method:'PUT',payload:{browseable:true,editable:false}})).status,200);
  assert.equal((await edit('/'+id,'DELETE')).status,405);
  assert.equal((await call(files+'/'+id,{token:user,method:'PUT',payload:{browseable:true,editable:true}})).status,200);

  const originalId=id;

  assert.equal((await edit('/'+originalId,'DELETE')).status,200);
  assert.equal((await call(files+'/'+originalId,{token:user})).status,404);
  assert.equal(data.accountUsage('player'),0);

  // Continue the snapshot fixture with a new file
  // uploaded by the authorized owning application.
  const applicationUpload=await start(user,{
    name:'renamed.zip',
    size:3,
    browseable:true,
    editable:true
  });

  assert.equal(applicationUpload.status,201);

  id=(await applicationUpload.json()).id;

  assert.notEqual(id,originalId);

  // Knowing an application's pending upload ID
  // does not authorize dashboard upload mutations.
  assert.equal((await edit('/uploads/'+id,'PUT',{
    position:0,
    content:'YWJj'
  })).status,403);

  assert.equal((await edit('/uploads/'+id,'POST',{})).status,403);

  assert.equal((await write(user,id,0,Buffer.from('xyz'))).status,200);
  assert.equal((await complete(user,id)).status,201);
  assert.equal((await complete(user,id)).status,200);

  assert.equal(await (await call(files+'/'+id,{token:user})).text(),'xyz');

  const replaced=await (await call(browser+'/'+id+'?metadata=1',{cookie:'player'})).json();

  assert.equal(replaced.id,id);
  assert.equal(replaced.sha256,digest('xyz'));
  assert.notEqual(replaced.sha256,original.sha256);
  assert.equal(data.accountUsage('player'),3);

  // The app can opt this file into content replacement without widening any other file.
  const setVisibility=payload=>call(files+'/'+id,{token:user,method:'PUT',payload});
  assert.equal((await setVisibility({browseable:true,editable:false,writable:true})).status,422);
  assert.equal((await setVisibility({browseable:true,editable:true,writable:true})).status,200);
  const reservation=await edit('/uploads','POST',{replace:id,size:3});
  assert.equal(reservation.status,201);
  const uploadPath='/uploads/'+(await reservation.json()).id;
  assert.equal((await edit(uploadPath,'PUT',{position:0,content:'YWJj'})).status,200);
  assert.equal((await setVisibility({browseable:true,editable:true,writable:false})).status,200);
  assert.equal((await edit(uploadPath,'POST',{})).status,403);
  assert.equal(await (await call(files+'/'+id,{token:user})).text(),'xyz');
  assert.equal((await edit(uploadPath,'DELETE')).status,200);

  assert.equal((await setVisibility({browseable:true,editable:true,writable:true})).status,200);
  assert.equal((await edit('/uploads','POST',{replace:id,size:3,revision:digest('stale')})).status,409);
  const second=await edit('/uploads','POST',{replace:id,size:3,revision:digest('xyz')});
  assert.equal(second.status,201);
  const secondPath='/uploads/'+(await second.json()).id;
  assert.equal((await edit(secondPath,'PUT',{position:0,content:'eHl6'})).status,200);
  const committedReplacement=await edit(secondPath,'POST',{});
  assert.equal(committedReplacement.status,201);
  assert.equal((await committedReplacement.json()).id,id);
  assert.equal(await (await call(files+'/'+id,{token:user})).text(),'xyz');

  assert.equal((await backup('',{method:'POST'})).status,403);
  assert.equal((await manage({action:'backup-policy',enabled:true,restore:true,version:1})).status,200);
  assert.equal((await call(appBackups,{token:user,method:'POST'})).status,403);
  assert.equal((await backup('/permission',{method:'PUT',payload:{enabled:true}})).status,200);
  assert.equal((await call(appBackups,{token:wrongApp,method:'POST'})).status,403);
  const notes='/v1/apps/backup/data/notes/first';
  assert.equal((await call(notes,{token:user,method:'PUT',revision:'"0"',payload:{data:{name:'first'},public:false}})).status,200);
  const createBackup=await call(appBackups,{token:user,method:'POST'});
  assert.equal(createBackup.status,201,await createBackup.clone().text());
  const saved=await createBackup.json();
  assert.match(saved.id,/^[0-9a-f-]{36}$/);
  assert.match(saved.sha256,/^[0-9a-f]{64}$/);
  assert.equal(saved.records,1);
  assert.equal(saved.files,1);
  const charged=data.accountUsage('player');
  const manual=await backup('',{method:'POST'});
  assert.equal(manual.status,201);
  const secondSnapshot=await manual.json();
  assert.notEqual(secondSnapshot.id,saved.id);
  assert.equal(secondSnapshot.sha256,saved.sha256);
  assert.equal(data.accountUsage('player')-charged,1024);
  assert.equal((await call(appBackups+'/'+secondSnapshot.id,{token:user,method:'DELETE'})).status,404);
  assert.equal((await call(appBackups+'/'+saved.id,{token:user,method:'DELETE'})).status,200);
  assert.equal(data.accountUsage('player'),charged);
  const restoreRequest=await call(appBackups+'/'+secondSnapshot.id+'/restore',{token:user,method:'POST'});
  assert.equal(restoreRequest.status,202);
  const db=new DatabaseSync(path);
  db.prepare('DELETE FROM app_snapshot_hashes WHERE snapshot=?').run(secondSnapshot.id);
  db.close();
  const requested=(await (await backup()).json()).snapshots[0];
  assert.ok(requested.requested);
  assert.equal(requested.sha256,secondSnapshot.sha256);

  const proof=await backup('',{cookie:'stranger'});
  assert.deepEqual((await proof.json()).snapshots,[]);
  assert.equal((await edit('/'+id,'DELETE')).status,200);
  assert.equal((await call(files+'/'+id,{token:user})).status,404);
  const previous=await (await call(notes,{token:user})).json();
  assert.equal((await call(notes,{token:user,method:'PUT',revision:JSON.stringify(String(previous.revision)),payload:{data:{name:'changed'},public:false}})).status,200);
  assert.equal((await manage({action:'backup-policy',enabled:true,restore:true,version:2})).status,200);
  assert.equal((await backup('/'+secondSnapshot.id+'/restore',{method:'POST'})).status,409);
  assert.equal((await manage({action:'backup-policy',enabled:true,restore:true,version:1})).status,200);
  const restored=await backup('/'+secondSnapshot.id+'/restore',{method:'POST'});
  assert.equal(restored.status,200,await restored.clone().text());
  assert.equal(await (await call(files+'/'+id,{token:user})).text(),'xyz');
  assert.equal((await (await call(files+'/'+id+'?metadata=1',{token:user})).json()).writable,false);
  const restoredNote=await (await call(notes,{token:user})).json();
  assert.deepEqual(restoredNote.data,{name:'first'});
  assert.ok(restoredNote.revision>previous.revision+1);
  const {snapshots}=await (await backup()).json();
  assert.equal(snapshots.length,2);
  assert.equal(snapshots.find(item=>item.id===secondSnapshot.id).sha256,secondSnapshot.sha256);
  assert.notEqual(snapshots.find(item=>item.id!==secondSnapshot.id).sha256,secondSnapshot.sha256);
  for(const entry of snapshots)assert.equal((await backup('/'+entry.id,{method:'DELETE'})).status,200);
  assert.equal((await call(notes,{token:user,method:'DELETE',revision:JSON.stringify(String(restoredNote.revision))})).status,200);


  const makeExtra=async (name,browseable)=>{
    const extra=(await (await start(user,{name,browseable,size:1})).json()).id;
    assert.equal((await write(user,extra,0,Buffer.from('p'))).status,200);
    assert.equal((await complete(user,extra)).status,201);
    return extra;
  };
  const readOnly=await makeExtra('Read-only file',true);
  const privateFile=await makeExtra('Private file',false);
  const included='/v1/apps/backup/data/notes/included';
  const ignored='/v1/apps/backup/data/notes/ignored';
  const otherCollection='/v1/apps/backup/data/settings/display';
  const putRecord=async(path,name,revision='0')=>call(path,{token:user,method:'PUT',revision:JSON.stringify(revision),payload:{data:{name},public:false}});
  for(const path of [included,ignored,otherCollection])assert.equal((await putRecord(path,'before')).status,200);
  const policy={action:'backup-policy',enabled:true,restore:true,version:3};
  const selectedRecords=['notes/included','settings'];
  for(const [files,expected] of [['none',0],['editable',1],['browseable',2],['all',3]]){
    assert.equal((await manage({...policy,selection:{records:selectedRecords,files}})).status,200);
    const snapshot=await (await backup('',{method:'POST'})).json();
    assert.equal(snapshot.files,expected);
    assert.equal(snapshot.records,2);
    assert.equal((await backup('/'+snapshot.id,{method:'DELETE'})).status,200);
  }
  const partialPolicy={...policy,selection:{records:selectedRecords,files:'editable'}};
  assert.equal((await manage(partialPolicy)).status,200);
  const partial=await (await backup('',{method:'POST'})).json();
  assert.equal(partial.files,1);
  assert.equal((await putRecord(included,'changed','1')).status,200);
  assert.equal((await putRecord(ignored,'keep changed','1')).status,200);
  assert.equal((await edit('/'+id,'PUT',{name:'Different.zip'})).status,200);
  assert.equal((await call(files+'/'+id,{token:user,method:'PUT',payload:{browseable:true,editable:false}})).status,200);
  assert.equal((await backup('/'+partial.id+'/restore',{method:'POST'})).status,409);
  assert.equal((await call(files+'/'+id,{token:user,method:'PUT',payload:{browseable:true,editable:true}})).status,200);

  assert.equal((await backup('/'+partial.id+'/restore',{method:'POST'})).status,200);
  assert.equal((await (await call(included,{token:user})).json()).data.name,'before');
  assert.equal((await (await call(ignored,{token:user})).json()).data.name,'keep changed');
  assert.equal((await (await call(files+'/'+id+'?metadata=1',{token:user})).json()).name,'renamed.zip');
  assert.equal((await call(files+'/'+readOnly,{token:user})).status,200);
  assert.equal((await call(files+'/'+privateFile,{token:user})).status,200);
  for(const entry of (await (await backup()).json()).snapshots)assert.equal((await backup('/'+entry.id,{method:'DELETE'})).status,200);
  for(const path of [included,ignored,otherCollection]){
    const {revision}=await (await call(path,{token:user})).json();
    assert.equal((await call(path,{token:user,method:'DELETE',revision:JSON.stringify(String(revision))})).status,200);
  }
  for(const item of [readOnly,privateFile])assert.equal((await call(files+'/'+item,{token:user,method:'DELETE'})).status,200);
  assert.equal((await edit('/'+id,'DELETE')).status,200);
  assert.equal(data.accountUsage('player'),0);
  assert.equal((await manage({action:'rotate-key'})).status,403);

  registry.verifyApp(primary.id,true);
  const key=(await (await manage({action:'rotate-key'})).json()).secret;
  assert.equal((await start(key,{name:'server.zip',size:1,browseable:true})).status,422);
  const service=(await (await start(key,{name:'service.zip',size:1})).json()).id;
  assert.equal((await write(key,service,0,Buffer.from('s'))).status,200);
  assert.equal((await complete(key,service)).status,201);
  assert.equal((await call(files+'/'+service,{token:user})).status,404);
  assert.equal((await call(files+'/'+id,{token:key})).status,404);
  assert.equal((await call(portal+'/files/'+service,{cookie:'player'})).status,404);
  const openExport=new Decrypter();
  openExport.addIdentity(await exportIdentity(Buffer.alloc(32,9),'service','backup'));
  for(const query of ['','?media=1','?preview=full','?document=1']){
    const download=await call(portal+'/files/'+service+query,{cookie:'developer'});
    assert.match(download.headers.get('content-disposition'),/service[.]zip[.]age$/);
    assert.equal(await openExport.decrypt(new Uint8Array(await download.arrayBuffer()),'text'),'s');
  }
  assert.equal(await (await call(files+'/'+service,{token:key})).text(),'s');
  assert.equal((await (await call(files+'/'+service+'?metadata=1',{token:key})).json()).sha256,digest('s'));
  assert.equal((await list(portal+'/files',{cookie:'developer'}))[0].sha256,digest('s'));
  assert.equal((await (await call(portal,{cookie:'developer'})).json()).used,1);

  const devFile=(await (await start(developer,{name:'dev.bin',size:0})).json()).id;
  assert.equal((await complete(developer,devFile)).status,201);
  assert.deepEqual(await list(browser,{cookie:'developer'}),[]);
  assert.equal((await call('/account/file-container-preferences',{cookie:'developer',method:'POST',payload:{developerRecords:true}})).status,200);
  const [empty]=await list(browser,{cookie:'developer'});
  assert.equal(empty.id,devFile);
  assert.equal(empty.sha256,digest(''));
  assert.equal((await call('/account/file-containers/backup',{cookie:'developer'})).status,200);
  assert.equal((await call('/account/file-container-preferences',{cookie:'developer',method:'POST',payload:{developerRecords:false}})).status,200);
  assert.equal((await call('/account/file-containers/backup',{cookie:'developer'})).status,404);
  assert.equal((await call(browser+'/'+devFile,{cookie:'developer'})).status,404);

  const pending=(await (await start(user,{name:'pending',size:100000})).json()).id;
  data.revokeApp('player','backup');
  assert.equal((await status(user,pending)).status,404);
  assert.equal((await call(files+'/'+id,{token:user})).status,404);
  assert.equal(data.accountUsage('player'),0);
  assert.equal((await call(files+'/'+service,{token:key})).status,200);
  await manage({action:'revoke-key'});
  assert.equal((await call(files+'/'+service,{token:key})).status,403);
});

test('app data containers support folders, auto-detected libraries, conversion, and Manage photo libraries scope',async()=>{
  const sharp=(await import('sharp')).default;
  const jpg=await sharp({create:{width:10,height:10,channels:3,background:{r:20,g:140,b:90}}}).jpeg().toBuffer();
  const pdf=Buffer.from('%PDF-1.4\n%%EOF\n');
  const dir=mkdtempSync(join(tmpdir(),'xcenter-container-libs-'));
  try{
    const registry=openRegistry(join(dir,'apps.sqlite'));
    const submitted=registry.submit('developer','Gallery App','https://gallery.example.test/cb');
    registry.approve(submitted.id,'gallery-app');
    const basicToken='b'.repeat(24),photoToken='p'.repeat(24),pdfToken='q'.repeat(24),notesToken='n'.repeat(24),musicToken='m'.repeat(24);
    const tokens={
      [basicToken]:{owner:'user',client:'gallery-app',scopes:['openid','app_data']},
      [photoToken]:{owner:'user',client:'gallery-app',scopes:['openid','app_data','manage_photo_libraries']},
      [pdfToken]:{owner:'user',client:'gallery-app',scopes:['openid','app_data','manage_pdf_libraries']},
      [notesToken]:{owner:'user',client:'gallery-app',scopes:['openid','app_data','manage_note_libraries']},
      [musicToken]:{owner:'user',client:'gallery-app',scopes:['openid','app_data','manage_music_libraries']},
    };
    let waiting=Promise.withResolvers(),permit=Promise.withResolvers();
    const sheetToken='s'.repeat(24);
    tokens[sheetToken]={owner:'user',client:'gallery-app',scopes:['openid','app_data','manage_spreadsheet_libraries']};
    let released=0;
    const data=openApplicationData({
      path:join(dir,'data.sqlite'),key:randomBytes(32),registry,
      reserveRender:()=>{waiting.resolve();return permit.promise;},
      accounts:{current:req=>req.headers.cookie?{owner:req.headers.cookie}:null,available:()=>true,allowsMutation:()=>true,
        linkedGrant:(o,c)=>o==='user'&&c==='gallery-app'?'grant':null,storageCapacity:()=>20*1024*1024},
      authenticate:t=>tokens[t]??null,
    });
    const server=createServer((req,res)=>void data.handle(req,res,new URL(req.url,'https://id.example.test'))).listen(0,'127.0.0.1');
    await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    const send=async(url,method='GET',headers={},payload)=>{
      const response=await fetch(base+url,{method,headers:{'content-type':'application/json',...headers},body:payload!==undefined?JSON.stringify(payload):undefined});
      const text=await response.text();
      return {status:response.status,json:()=>text?JSON.parse(text):null};
    };
    try{
    const app=(path,method='GET',token=basicToken,payload)=>send('/v1/apps/gallery-app/files'+path,method,{authorization:'Bearer '+token},payload);
    const portal=(path,method='GET',payload)=>send('/account/app-files/gallery-app'+path,method,{cookie:'user',origin:'https://id.example.test','x-authnjs-request':'account-consent'},payload);

    // Linked app requires manage_photo_libraries to create/edit/convert/delete photo libraries inside container.
    assert.equal((await app('/folders','POST',basicToken,{name:'Album',kind:'photos'})).status,403);
    const created=await app('/folders','POST',photoToken,{name:'Album',kind:'photos'});
    assert.equal(created.status,201);
    const folderId=created.json().id;
    const u=await app('/uploads','POST',photoToken,{name:'shot.jpg',size:jpg.length,folder:folderId,browseable:true,editable:true});
    assert.equal(u.status,201);
    const fid=u.json().id;
    assert.equal((await app('/uploads/'+fid,'PUT',photoToken,{position:0,content:jpg.toString('base64')})).status,200);
    assert.equal((await app('/uploads/'+fid,'POST',photoToken,{})).status,201);
    assert.equal((await app('/folders/'+folderId,'PATCH',basicToken,{kind:'regular'})).status,403);
    const pendingPreview=portal('/'+fid+'?preview=1');
    assert.equal(await Promise.race([waiting.promise,pendingPreview.then(r=>r.status)]),undefined);
    try{
      assert.equal((await app('/folders/'+folderId,'PATCH',photoToken,{kind:'regular'})).status,200);
    }finally{permit.resolve(()=>{released++;});}
    assert.equal((await pendingPreview).status,404);
    assert.equal(released,1);
    assert.equal((await app('/folders/'+folderId,'PATCH',photoToken,{kind:'library'})).status,200);
    assert.equal((await portal('/'+fid+'?preview=1')).status,200);
    assert.equal(released,2);
    const browse=await portal('?folder='+folderId);
    assert.equal(browse.status,200);
    assert.equal(browse.json().breadcrumbs.at(-1).kind,'photos');
    const failed=await app('/folders/'+folderId,'PATCH',photoToken,{
      browseable:false,kind:'pdfs'
    });
    assert.equal(failed.status,422);
    const unchanged=await portal('?folder='+folderId);
    assert.equal(unchanged.status,200);
    assert.equal(unchanged.json().breadcrumbs.at(-1).kind,'photos');


    // Account holders cannot create app-container
    // folders, libraries or upload new contents.
    assert.equal((await portal('/folders','POST',{
      name:'Forbidden regular folder',
      kind:'regular'
    })).status,403);

    assert.equal((await portal('/folders','POST',{
      name:'Forbidden library',
      kind:'library'
    })).status,403);

    assert.equal((await portal('/uploads','POST',{
      name:'forbidden.pdf',
      size:pdf.length
    })).status,403);

    // The owning application may create and populate
    // a library with its corresponding permission.
    const appLib=await app('/folders','POST',pdfToken,{
      name:'Docs',
      kind:'library',
      browseable:true
    });

    assert.equal(appLib.status,201);

    const docFolder=appLib.json().id;

    assert.equal((await portal('/uploads','POST',{
      name:'manual.pdf',
      size:pdf.length,
      folder:docFolder
    })).status,403);

    const upPdf=await app('/uploads','POST',pdfToken,{
      name:'manual.pdf',
      size:pdf.length,
      folder:docFolder,
      browseable:true,
      editable:true
    });

    assert.equal(upPdf.status,201);

    const docId=upPdf.json().id;

    assert.equal((await app('/uploads/'+docId,'PUT',pdfToken,{
      position:0,
      content:pdf.toString('base64')
    })).status,200);

    const fin=await app('/uploads/'+docId,'POST',pdfToken,{});

    assert.equal(fin.status,201);
    assert.equal(fin.json().folderKind,'pdfs');
    assert.equal(fin.json().libraryAdoption,undefined,'Mount receipts are private to the dashboard.');

    const populated=await portal('?folder='+docFolder);

    assert.equal(populated.status,200);
    assert.equal(populated.json().breadcrumbs.at(-1).kind,'pdfs');
    const media=base+'/account/app-files/gallery-app/'+docId+'?media=1';
    const tail=await fetch(media,{headers:{cookie:'user',range:'bytes=-5'}});
    assert.equal(tail.status,206);
    assert.equal(tail.headers.get('content-range'),'bytes '+(pdf.length-5)+'-'+(pdf.length-1)+'/'+pdf.length);
    assert.deepEqual(Buffer.from(await tail.arrayBuffer()),pdf.subarray(-5));
    const invalid=await fetch(media,{headers:{cookie:'user',range:'bytes=9-2'}});
    assert.equal(invalid.status,416);
    assert.equal(invalid.headers.get('content-range'),'bytes */'+pdf.length);
    assert.equal((await fetch(media,{headers:{cookie:'stranger',range:'bytes=-5'}})).status,404);

    // Eligible existing files may still be deleted.
    assert.equal((await portal('/'+docId,'DELETE',{})).status,200);

    assert.equal((await portal('?folder='+docFolder)).json().breadcrumbs.at(-1).kind,'library');

    // The app controls root access and folder grants. Legacy folders have no write grant.
    assert.equal((await portal('/access')).json().rootWritable,false);
    assert.equal((await portal('/access','PUT',{rootWritable:true})).status,405);
    assert.equal((await app('/access','PUT',basicToken,{rootWritable:true})).status,200);
    assert.equal((await portal('')).json().canCreate,true);
    assert.equal((await portal('?folder='+docFolder)).json().canUpload,false);
    assert.equal((await app('/folders/'+docFolder,'PATCH',pdfToken,{writable:true})).status,422);
    const granted={browseable:true,editable:true,writable:true};
    assert.equal((await app('/folders/'+docFolder,'PATCH',pdfToken,granted)).status,200);
    assert.equal((await portal('/folders/'+docFolder,'PATCH',{writable:false})).status,403);
    const reserve=(name,folder)=>portal('/uploads','POST',{name,size:pdf.length,folder});
    const writePdf=path=>portal(path,'PUT',{position:0,content:pdf.toString('base64')});
    const pending=await reserve('revoked.pdf',docFolder);
    assert.equal(pending.status,201);
    const pendingPath='/uploads/'+pending.json().id;
    assert.equal((await app(pendingPath,'PUT',pdfToken,{position:0,content:pdf.toString('base64')})).status,404);
    assert.equal((await writePdf(pendingPath)).status,200);
    assert.equal((await app('/folders/'+docFolder,'PATCH',pdfToken,{writable:false})).status,200);
    assert.equal((await writePdf(pendingPath)).status,403);
    assert.equal((await portal(pendingPath,'POST',{})).status,403);
    assert.equal((await portal(pendingPath,'DELETE')).status,200);
    assert.equal((await app('/folders/'+docFolder,'PATCH',pdfToken,{writable:true})).status,200);
    const upload=await reserve('granted.pdf',docFolder);
    assert.equal(upload.status,201);
    const uploadPath='/uploads/'+upload.json().id;
    assert.equal((await writePdf(uploadPath)).status,200);
    const readRevision=async()=>(await portal('')).json().folders.find(item=>item.id===docFolder).revision;
    const before=await readRevision();
    const firstCommit=(await portal(uploadPath,'POST',{})).json();
    assert.equal(firstCommit.folderKind,'pdfs');
    const after=await readRevision();
    assert.match(before,/^[a-f0-9]{64}$/);
    assert.notEqual(before,after);
    assert.deepEqual(firstCommit.libraryAdoption,{before,after});
    assert.equal((await portal(uploadPath,'POST',{})).status,200);
    assert.equal((await portal('?folder='+docFolder)).json().files[0].writable,true);
    assert.equal((await reserve('GRANTED.pdf',docFolder)).status,409);

    const root=await portal('/folders','POST',{name:'User folder'});
    assert.equal(root.status,201);
    const rootId=root.json().id;
    const restricted=await app('/folders','POST',basicToken,{name:'Restricted',folder:rootId});
    assert.equal(restricted.status,201);
    const restrictedId=restricted.json().id;
    assert.equal((await reserve('blocked.pdf',restrictedId)).status,403);
    const itemPath='/'+upload.json().id;
    assert.equal((await portal(itemPath,'PATCH',{folder:restrictedId})).status,403);
    assert.equal((await portal(itemPath,'PATCH',{folder:rootId,writable:true})).status,403);
    assert.equal((await portal(itemPath,'PATCH',{folder:rootId})).status,200);
    assert.equal((await portal('/folders/'+rootId+'?recursive=1','DELETE')).status,403);
    const other=await portal('/folders','POST',{name:'Destination'});
    assert.equal(other.status,201);
    assert.equal((await portal('/folders/'+rootId,'PATCH',{folder:other.json().id})).status,403);
    assert.equal((await app('/access','PUT',basicToken,{rootWritable:false})).status,200);
    assert.equal((await portal(itemPath,'PATCH',{folder:null})).status,403);
    assert.equal((await portal('/folders','POST',{name:'Root revoked'})).status,403);
    assert.equal((await app('/folders','POST',basicToken,{name:'App still owns root'})).status,201);
    const music=await app('/folders','POST',musicToken,{name:'Music',kind:'music',...granted});
    assert.equal(music.status,201);
    const musicId=music.json().id;
    const uploadToMusic=async(name,bytes)=>{
      const draft=await portal('/uploads','POST',{name,size:bytes.length,folder:musicId});
      assert.equal(draft.status,201);
      const path='/uploads/'+draft.json().id;
      assert.equal((await portal(path,'PUT',{position:0,content:bytes.toString('base64')})).status,200);
      return {id:draft.json().id,path,commit:await portal(path,'POST',{})};
    };
    const incompatible=await uploadToMusic('bad.mp3',pdf);
    assert.equal(incompatible.commit.status,422);
    assert.equal((await portal(incompatible.path,'DELETE')).status,200);
    const audio=await uploadToMusic('good.mp3',Buffer.from('ID3 synthetic header'));
    assert.equal(audio.commit.status,201);
    assert.equal((await portal('?folder='+musicId)).json().files[0].id,audio.id);
    assert.equal((await app('/folders/'+musicId,'PATCH',musicToken,{editable:false})).status,200);
    assert.equal((await portal('?folder='+musicId)).json().canUpload,false);


    const notes=await app('/folders','POST',notesToken,{name:'Notes',kind:'notes'});
    assert.equal(notes.status,201);
    const note=await app('/uploads','POST',notesToken,{
      name:'note.txt',size:3,folder:notes.json().id,browseable:true,editable:true,writable:true
    });
    assert.equal(note.status,201);
    const noteId=note.json().id;
    assert.equal((await app('/uploads/'+noteId,'PUT',notesToken,{position:0,content:'YWJj'})).status,200);
    assert.equal((await app('/uploads/'+noteId,'POST',notesToken,{})).status,201);
    const preview=await portal('/'+noteId+'?thumbnail=1');
    assert.equal(preview.status,200);
    assert.ok(preview.json().preview.startsWith('/9j/'));
    assert.equal((await app('/'+noteId+'?thumbnail=1','GET',notesToken)).status,404);
    assert.equal((await portal('/'+noteId,'PATCH',{text:'Edited by the account holder'})).status,200);
    assert.equal((await app('/'+noteId,'PUT',notesToken,{browseable:true,editable:true,writable:false})).status,200);
    assert.equal((await portal('/'+noteId,'PATCH',{text:'Denied edit'})).status,403);

    // A portal request cannot deliver a document under stale visibility or
    // metadata even if its transfer id survives the change.
    const sheets=await app('/folders','POST',sheetToken,{name:'Sheets',kind:'spreadsheets'});
    assert.equal(sheets.status,201);
    const table=Buffer.from('name,number\nvalue,3');
    const sheet=await app('/uploads','POST',sheetToken,{
      name:'private.csv',size:table.length,folder:sheets.json().id,browseable:true,editable:true
    });
    assert.equal(sheet.status,201);
    const sheetId=sheet.json().id,path='/uploads/'+sheetId;
    assert.equal((await app(path,'PUT',sheetToken,{position:0,content:table.toString('base64')})).status,200);
    assert.equal((await app(path,'POST',sheetToken,{})).status,201);
    const documentUrl='/'+sheetId+'?document=1';
    for(const visibility of [{browseable:true,editable:false},{browseable:false}]){
      waiting=Promise.withResolvers();
      permit=Promise.withResolvers();
      const pending=portal(documentUrl);
      const before=released;
      try{
        assert.equal(await Promise.race([waiting.promise,pending.then(r=>r.status)]),undefined);
        assert.equal((await app('/'+sheetId,'PUT',sheetToken,visibility)).status,200);
      }finally{permit.resolve(()=>{released++;});}
      assert.equal((await pending).status,404);
      assert.equal(released,before+1);
    }
    assert.equal((await app('/'+sheetId,'PUT',sheetToken,{browseable:true})).status,200);
    const page=await portal(documentUrl);
    assert.equal(page.status,200);
    assert.deepEqual(page.json().rows,[['name','number'],['value','3']]);
    assert.equal((await portal(documentUrl+'&page=8')).status,422);
    assert.ok((await portal('/'+sheetId+'?thumbnail=1')).json().preview.startsWith('/9j/'));
    // A linked app still receives the original authorized file, never the portal viewer.
    const raw=await fetch(base+'/v1/apps/gallery-app/files'+documentUrl,{headers:{authorization:'Bearer '+sheetToken}});
    assert.equal(raw.status,200);
    assert.deepEqual(Buffer.from(await raw.arrayBuffer()),table);

    // Library folders honour Browseable for account holders: hidden folders and
    // their files stay unreachable until the app or dashboard exposes them.
    const hidden=await app('/folders','POST',photoToken,{name:'Hidden library',kind:'library',browseable:false});
    assert.equal(hidden.status,201);
    const hiddenId=hidden.json().id;
    const hiddenFile=await app('/uploads','POST',photoToken,{name:'secret.jpg',size:jpg.length,folder:hiddenId,browseable:true});
    assert.equal(hiddenFile.status,201);
    const hiddenFileId=hiddenFile.json().id;
    assert.equal((await app('/uploads/'+hiddenFileId,'PUT',photoToken,{position:0,content:jpg.toString('base64')})).status,200);
    assert.equal((await app('/uploads/'+hiddenFileId,'POST',photoToken,{})).status,201);
    assert.equal((await portal('?folder='+hiddenId)).status,404);
    assert.equal((await portal('/'+hiddenFileId)).status,404);
    assert.ok(!(await portal('')).json().folders.some(folder=>folder.id===hiddenId));
    assert.equal((await app('/folders/'+hiddenId,'PATCH',basicToken,{browseable:true})).status,403);
    assert.equal((await app('/folders/'+hiddenId,'PATCH',photoToken,{browseable:'yes'})).status,422);
    assert.equal((await app('/folders/'+hiddenId,'PATCH',photoToken,{browseable:true})).status,200);
    const shown=await portal('?folder='+hiddenId);
    assert.equal(shown.status,200);
    assert.equal(shown.json().breadcrumbs.at(-1).browseable,true);
    assert.ok(shown.json().files.some(file=>file.id===hiddenFileId));
    assert.equal((await app('/folders/'+hiddenId,'PATCH',photoToken,{browseable:false})).status,200);
    assert.equal((await portal('?folder='+hiddenId)).status,404);
    assert.equal((await app('/folders/'+folderId+'?recursive=1','DELETE',photoToken)).status,200);
    }finally{await new Promise(resolve=>server.close(resolve));data.close();registry.close();}
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('linked permissions and eligible exporters survive an unrelated full public directory',async t=>{
  const registry=openRegistry(':memory:');
  const app=(name,client,owner='developer')=>{
    const row=registry.submit(owner,name,'https://app.example.test/callback');
    assert.ok(registry.approve(row.id,client));
    registry.verifyApp(row.id,true);
    return row.id;
  };
  for(let n=0;n<205;n++)app('A '+n,'cold-'+n,'other-'+n);
  const a=app('Z source','a'),b=app('Z reader','b');
  assert.equal(registry.published().length,200);
  assert.ok(!registry.published().some(r=>r.client==='a'||r.client==='b'));
  let linked=true,developerAvailable=true;
  const accounts={current:()=>({owner:'developer'}),adminStatus:()=>403,allowsMutation:()=>true,recentlyConfirmed:()=>true,
    linkedGrant:(owner,id)=>id==='a'&&!linked?null:id+'-1',
    linkGrants:()=>[{client:'b'},{client:'a'},{client:'b'},{client:'unregistered'}],
    available:owner=>owner!=='developer'||developerAvailable};
  const api=openApplicationData({path:':memory:',key:Buffer.alloc(32,9),registry,accounts});
  const server=createServer((req,res)=>void api.handle(req,res,new URL(req.url,'http://localhost'))).listen(0,'127.0.0.1');
  t.after(()=>{server.close();api.close();registry.close();});
  await once(server,'listening');
  const request=async (id,input)=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/account/app-storage/'+id,{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({action:'sharing',...input})});
    assert.equal(response.status,200);
  };
  await request(a,{shared:['posts']});
  await request(b,{shared:[],requests:[{source:'a',collection:'posts',label:'Read posts'}]});
  const sources=()=>api.sharingSources('b','user').map(r=>r.client);
  const grants=()=>api.permissions('user').map(p=>[p.source,p.destination,p.collection,p.enabled]);
  assert.deepEqual(sources(),['a']);
  assert.deepEqual(grants(),[['a','b','posts',false]]);
  assert.ok(api.authorize('user','b',['a/posts']));
  assert.deepEqual(grants(),[['a','b','posts',true]]);
  assert.equal(api.requestsForOwner('user','b')[0].enabled,true);
  assert.equal(api.permissions('user','a').length,1);
  assert.equal(api.permissions('user','b').length,1);
  assert.equal(api.permissions('user','cold-19').length,0);
  assert.equal(registry.crossReadAllowed('missing','b'),false);
  assert.equal(registry.crossReadAllowed('a','missing'),false);
  assert.equal(api.permissions('user')[0].destinationIcon,null);
  registry.setReaderTrust('developer',a,'verified');
  registry.updateBrand('developer',b,{developerName:'Dev',icon:'data:image/png;base64,AA=='});
  // A brand update removes the verified status of the reader immediately.
  assert.deepEqual(grants(),[]);
  registry.verifyApp(b,true);
  assert.equal(api.permissions('user')[0].destinationIcon,registry.brand('b').iconUrl);
  const old=registry.brand('b').iconUrl;
  registry.setReaderTrust('developer',a,'secure');
  registry.updateBrand('developer',b,{developerName:'Dev',icon:'data:image/png;base64,AQ=='});
  const icon=api.permissions('user')[0].destinationIcon;
  assert.notEqual(icon,old);
  assert.equal(icon,registry.brand('b').iconUrl);
  assert.deepEqual(Object.keys(registry.permissionBadge('b')).sort(),['iconUrl','local','name']);
  registry.verifyApp(b,true);
  linked=false;
  assert.equal(api.requestsForOwner('user','b')[0].enabled,false);
  assert.deepEqual(grants(),[]);
  linked=true;
  developerAvailable=false;
  assert.deepEqual(sources(),[]);assert.deepEqual(grants(),[]);
  developerAvailable=true;
  registry.saveAccess('developer',a,{action:'settings',private:true,requests:false});
  assert.deepEqual(sources(),[]);assert.deepEqual(grants(),[]);
  registry.saveAccess('developer',a,{action:'approve',account:'user'});
  assert.deepEqual(sources(),['a']);
  assert.equal(grants().length,1);
  registry.moderate('developer',b,'restrict');
  assert.deepEqual(sources(),[]);assert.deepEqual(grants(),[]);
  registry.moderate('developer',b,'restore');
  assert.equal(grants().length,1);
  registry.verifyApp(a,false);
  assert.deepEqual(sources(),[]);assert.deepEqual(grants(),[]);
  registry.verifyApp(a,true);
  registry.revoke(a);
  assert.deepEqual(sources(),[]);assert.deepEqual(grants(),[]);
});

test('permission icons follow committed registry updates from another connection without retaining access',async t=>{
  const {DatabaseSync}=await import('./fixtures/database.mjs');
  const dir=mkdtempSync(join(tmpdir(),'permission-icons-'));
  const path=join(dir,'registry.sqlite');
  const registry=openRegistry(path);
  const external=new DatabaseSync(path);
  t.after(()=>{external.close();registry.close();rmSync(dir,{recursive:true,force:true});});
  const app=registry.submit('developer','Example','https://fixture.example.test/callback',
    {developerName:'Developer',icon:'data:image/png;base64,AA=='});
  registry.approve(app.id,'example');
  const badge=()=>registry.permissionBadge('example');
  const initial=badge().iconUrl;
  assert.ok(initial);assert.equal(initial,badge().iconUrl);
  const setIcon=external.prepare('UPDATE client_brand SET icon=? WHERE id=?');
  external.exec('BEGIN');
  setIcon.run('data:image/png;base64,AQ==',app.id);
  assert.equal(badge().iconUrl,initial);
  external.exec('ROLLBACK');
  assert.equal(badge().iconUrl,initial);
  setIcon.run('data:image/png;base64,Ag==',app.id);
  assert.notEqual(badge().iconUrl,initial);
  assert.equal(badge().iconUrl,registry.brand('example').iconUrl);
  setIcon.run(null,app.id);
  assert.equal(badge().iconUrl,null);
  registry.moderate('developer',app.id,'restrict');
  assert.equal(badge(),undefined);
});

test('Files resolves legacy container preferences once per owner, without widening developer access',async t=>{
  const {DatabaseSync}=await import('./fixtures/database.mjs');
  const {fixtureWriter}=await import('./scripts/app-record-capacity.mjs');
  const dir=mkdtempSync(join(tmpdir(),'container-preferences-'));
  const key=randomBytes(32),path=join(dir,'apps.sqlite'),registry=openRegistry(':memory:');
  let scans=0;
  const clients=['music','photos','elsewhere'];
  const accounts={available:()=>true,linkedGrant:()=>true,linkGrants:()=>{
    scans++;
    return clients.map(client=>({client}));
  }};
  const data=openApplicationData({path,key,registry,accounts});
  const external=new DatabaseSync(path);
  t.after(()=>{external.close();data.close();registry.close();rmSync(dir,{recursive:true,force:true});});
  for(const client of clients){
    const row=registry.submit(client==='elsewhere'?'other':'dev',client,'https://fixture.example.test/callback');
    registry.approve(row.id,client);
    const add=fixtureWriter(external,key,client);
    for(const owner of ['dev','reader'])add(owner,'example','note',0,null,owner);
  }
  external.exec("INSERT INTO app_file_visibility VALUES('photos')");
  const own=data.containers('dev');
  assert.equal(scans,1);
  assert.deepEqual(own.filter(row=>row.canManage).map(row=>row.client).sort(),['music','photos']);
  assert.ok(own.every(row=>row.showInFiles&&row.canManage===row.canBrowse));
  assert.ok(data.containers('reader').every(row=>row.showInFiles&&!row.canManage&&!row.canBrowse));
  assert.equal(scans,2);
  external.exec("INSERT INTO account_container_preferences VALUES('dev',0,0)");
  assert.ok(data.containers('dev').every(row=>!row.showInFiles&&!row.canBrowse&&!row.canManage));
  assert.equal(scans,2);
});
