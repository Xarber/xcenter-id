// SPDX-License-Identifier: AGPL-3.0-only
// Test-only subprocess. Takes neither a destination server nor a database path.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,statfsSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';
import {DatabaseSync} from '../fixtures/database.mjs';
import {accountMetadata} from '../account-metadata.mjs';
import {createAccountFiles} from '../account-files.mjs';
import {createHostedDav} from '../hosted-dav.mjs';
import {openMailCredentials} from '../mail-credentials.mjs';
import {openMailStore} from '../mail-store.mjs';
import {mailboxPage} from '../mailbox-views.mjs';
import {handleInbox} from '../mail-routes.mjs';
import {mailboxHost} from '../service-domains.mjs';

assert.ok(process.send,'Use measure-capacity.mjs');
const small=process.argv[2]==='smoke';
const sessionMode=process.argv[3]==='sessions';
const cold=process.argv[5]==='bursts';
let startEdits,finishEdits;
const origin='https://capacity.invalid';
const dimensions=small
  ?{accounts:1000,active:8,indexRows:5000,events:8,messages:12,files:5,fileBytes:2048}
  :{accounts:100000,active:32,indexRows:250000,events:80,messages:80,files:32,fileBytes:32768};
const space=statfsSync(tmpdir());
if(space.bavail*space.bsize<2.5e9)throw Error('Insufficient temporary disk space for capacity fixture.');
process.umask(0o077);
const work=mkdtempSync(join(tmpdir(),'xid-capacity-'));
process.send({work});
const database=join(work,'accounts.sqlite'),mailPath=join(work,'mail.sqlite');
const db=new DatabaseSync(database);
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
const users=Array.from({length:dimensions.active},(_,i)=>({owner:randomUUID(),username:'user'+i}));
const dashboard=sessionMode?(await import('./dashboard-capacity-fixture.mjs')).dashboardFixture({db,database,origin,work,users,dimensions}):null;
if(!dashboard)db.exec('CREATE TABLE accounts(id TEXT PRIMARY KEY);'+
  'CREATE TABLE identity_profiles(username TEXT UNIQUE NOT NULL, owner TEXT PRIMARY KEY);'+
  'CREATE TABLE account_restrictions(owner TEXT PRIMARY KEY);');
const credentials=openMailCredentials(database,accountMetadata(randomBytes(32)));
const add=!dashboard&&db.prepare('INSERT INTO accounts VALUES(?)');
const profile=!dashboard&&db.prepare('INSERT INTO identity_profiles VALUES(?,?)');
const place=db.prepare('INSERT INTO mail_credentials VALUES(?,?,?,?,?,?,NULL)');
db.exec('BEGIN');
for(let i=0;i<dimensions.accounts;i++){
  const username='user'+i,owner=users[i]?.owner??'index-'+i;
  if(!dashboard){add.run(owner);profile.run(username,owner);}
  // Inactive rows exercise the same indexes, never content, credentials or decryption.
  if(!users[i])place.run('cold-'+i,owner,'index only',randomBytes(16),randomBytes(32),i);
}
db.exec('COMMIT');
for(const u of users){
  const created=credentials.create(u.owner,'Synthetic client');
  u.basic='Basic '+Buffer.from(u.username+'@'+mailboxHost+':'+created.password).toString('base64');
}
const maildb=new DatabaseSync(mailPath);
maildb.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
const mail=openMailStore({accountsPath:database,mailPath,
  configuration:{storageKey:randomBytes(32).toString('hex'),inboundDomains:[mailboxHost]}});
const addCold=maildb.prepare('INSERT INTO inbox VALUES(?,?,?,1,zeroblob(32))');
const index=maildb.prepare('INSERT INTO mail_items(id) VALUES(?)');
maildb.exec('BEGIN');
for(let i=0;i<dimensions.indexRows;i++){
  const id='message-'+i;
  addCold.run(id,'index-'+(dimensions.active+i%(dimensions.accounts-dimensions.active)),i);
  index.run(id);
}
maildb.exec('COMMIT');
for(const u of users)for(let i=0;i<dimensions.messages;i++){
  const message='From: Sam <sample@example.invalid>\r\nTo: '+u.username+'@example.invalid\r\n'+
    'Subject: '+u.username+' update '+i+'\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+
    'Status '+i+'\r\n'+'Note '.repeat(240);
  assert.ok(mail.notice(u.owner,Buffer.from(message),{verified:true}));
}
const dav=createHostedDav({database,key:randomBytes(32)});
if(process.argv[4]==='directory'){
  const {fillDirectories}=await import('./directory-capacity.mjs');
  dimensions.directorySize=await fillDirectories(dav,users,small);
}else for(const u of users)for(let i=0;i<dimensions.events;i++){
  const body=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:'+i,'SUMMARY:'+u.username+' appointment '+i,
    'DTSTART:20270101T120000Z','DTEND:20270101T123000Z','END:VEVENT','END:VCALENDAR',''].join('\r\n');
  const response=await dav.transport({owner:u.owner,kind:'caldav'},{name:i+'.ics',method:'PUT',body,
    headers:{'content-type':'text/calendar','if-none-match':'*'},stillAllowed:()=>true,limit:64*1024});
  assert.equal(response.status,201);
}
const files=createAccountFiles({database:join(work,'user-files.sqlite'),key:randomBytes(32),origin,
  appContainers:owner=>permissions?.containers(owner)??[],
  accounts:dashboard?.accounts??{current:req=>({owner:req.sessionOwner,expires:Date.now()+3600000})}});
const permissions=process.argv[4]==='permissions'?
  (await import('./permission-capacity.mjs')).permissionFixture({work,users,dimensions,accounts:dashboard.accounts,small}):null;
const appRecords=['app-records','app-writes'].includes(process.argv[4])?
  (await import('./app-record-capacity.mjs')).appRecordFixture({work,users,dimensions,writes:process.argv[4]==='app-writes'}):null;
const runKey=randomBytes(32).toString('base64url');
const server=createServer((req,res)=>{
  async function respond(){
    const n=Number(req.headers['x-fixture-user']);
    if(req.headers['x-fixture-key']!==runKey||!Number.isInteger(n)||!users[n])return res.writeHead(403).end();
    const u=users[n];
    const url=new URL(req.url,origin);
    const send=value=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(value));
    if(appRecords&&/^\/(public|v1)\/apps\//.test(url.pathname))return appRecords.respond(req,res,url,n);
    if(url.pathname.startsWith('/dav/'))return dav.handle(req,res,url.pathname);
    if(dashboard){
      req.headers.cookie=u.cookie;
      if(permissions&&(url.pathname==='/account/app-data-permissions'||url.pathname.startsWith('/account/app-storage/')))return permissions.serve(req,res,url);
      if(!url.pathname.startsWith('/account/')&&url.pathname!=='/records'&&url.pathname!=='/edit')
        assert.equal(dashboard.accounts.current(req)?.owner,u.owner);
    }
    if(cold&&url.pathname==='/account/inbox')return handleInbox(req,res,url.pathname,dashboard.accounts,mail);
    if(url.pathname==='/inbox')return send(mail.page(u.owner));
    if(url.pathname==='/mailbox')return send(await mailboxPage(mail,u.owner,url.searchParams));
    if(url.pathname==='/calendar'||url.pathname==='/contacts'){
      const json=await dav.dashboardJson(u.owner,url.pathname.slice(1),res);
      if(dashboard)assert.equal(dashboard.accounts.current(req)?.owner,u.owner);
      return res.writeHead(200,{'Content-Type':'application/json'}).end(json);
    }
    if(url.pathname==='/account/files'||url.pathname.startsWith('/account/files/')){
      req.sessionOwner=u.owner;
      return files(req,res,url.pathname);
    }
    if(dashboard)return dashboard.serve(req,res,url,u,send);
    res.writeHead(404).end();
  }
  void respond().catch(error=>{console.error(error);if(!res.headersSent)res.writeHead(500);res.end();});
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const content=Buffer.alloc(dimensions.fileBytes,65).toString('base64');
async function upload(n,path,body){
  const response=await fetch(root+'/account/files'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{origin,'content-type':'application/json','x-authnjs-request':'account-consent','x-fixture-key':runKey,'x-fixture-user':String(n)},
    body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,201,result.error);
  assert.ok(result.id);
  return result.id;
}
const listing=process.argv[6];
const uploadStart=performance.now();
const seedFile=(n,i)=>upload(n,'',{name:users[n].username+'-file-'+i+'.txt',content});
if(listing==='parallel'){
  // Round-robin accounts so concurrent requests contend for a commit but
  // never accidentally benchmark only one session.
  let position=0;
  dimensions.uploadWorkers=Math.min(16,users.length);
  await Promise.all(Array.from({length:dimensions.uploadWorkers},async()=>{
    while(position<dimensions.files*users.length){
      const offset=position++;
      await seedFile(offset%users.length,Math.floor(offset/users.length));
    }
  }));
}else{
  for(const n of users.keys())for(let i=0;i<dimensions.files;i++)await seedFile(n,i);
}
let indexedFiles;
if(listing){
  dimensions.uploadMs=Math.round(performance.now()-uploadStart);
  dimensions.listing=listing;
  const inspection=new DatabaseSync(join(work,'user-files.sqlite'));
  const count=inspection.prepare('SELECT count(*) n FROM user_file_index');
  indexedFiles=()=>count.get().n;
  if(listing==='legacy'){
    // Only this disposable fixture. Reproduce accounts written before both indexes.
    inspection.exec('BEGIN IMMEDIATE; DELETE FROM user_file_index; DELETE FROM file_content_digests; COMMIT');
  }else if(listing==='indexed'){
    for(let n=0;n<users.length;n++){
      const response=await fetch(root+'/account/files',{headers:{'x-fixture-key':runKey,'x-fixture-user':String(n)}});
      assert.equal(response.status,200);
      assert.equal((await response.json()).files.length,dimensions.files);
    }
  }
  dimensions.initialIndexed=indexedFiles();
  if(listing==='legacy')assert.equal(dimensions.initialIndexed,0);
  if(listing==='indexed')assert.equal(dimensions.initialIndexed,dimensions.active*dimensions.files);
}
if(process.argv[4]==='large'){
  const {fillLargeAccounts,burstFixture}=await import('./large-account-capacity.mjs');
  await fillLargeAccounts({database:join(work,'user-files.sqlite'),users,mail,dimensions,small,upload,cold});
  if(cold)startEdits=burstFixture({users,mail,maildb,dimensions});
}
const latency=monitorEventLoopDelay({resolution:10});
let cpu,active;
process.on('message',request=>{
  if(request==='start'||request==='burst'){
    if(request==='burst')finishEdits=startEdits();
    latency.enable();latency.reset();
    cpu=process.cpuUsage();active=performance.eventLoopUtilization();
    process.send({ok:true});
  }else if(request==='measure'){
    const usage=process.cpuUsage(cpu);
    const elu=performance.eventLoopUtilization(active);
    latency.disable();
    const round=n=>Number(n.toFixed(2));
    const memory=process.memoryUsage();
    const concurrentWrites=finishEdits?.();
    finishEdits=null;
    process.send({indexedFiles:indexedFiles?.(),concurrentWrites,cpuMs:round((usage.user+usage.system)/1000),eventLoopBusy:round(elu.utilization),
      loopDelayP99Ms:latency.count?round(latency.percentile(99)/1e6):null,loopDelayMaxMs:latency.count?round(latency.max/1e6):null,
      heapMiB:round(memory.heapUsed/1048576),externalMiB:round(memory.external/1048576),
      rssMiB:round(memory.rss/1048576),peakMiB:round(process.resourceUsage().maxRSS/1024)});
  }else if(request==='stop'){
    server.closeAllConnections();server.close();
    permissions?.close();appRecords?.close();dashboard?.close();mail.close();dav.close();credentials.close();db.close();maildb.close();
    process.exit(0);
  }
});
process.once('disconnect',()=>process.exit(1));
process.send({root,runKey,dimensions,users:users.map(({username,basic,leaf,album})=>({username,basic,leaf,album}))});
