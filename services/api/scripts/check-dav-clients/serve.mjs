// SPDX-License-Identifier: AGPL-3.0-only
// Starts hosted DAV on loopback with a throwaway database and one synthetic
// account, for check.py. Writes {url,user,password} to the file named by argv[3].
// /__dashboard and /__save expose dashboard() and saveDashboard() for that account.
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from '../../fixtures/database.mjs';
const api=process.argv[2], out=process.argv[3];
const {openMailCredentials}=await import(join(api,'mail-credentials.mjs'));
const {createHostedDav}=await import(join(api,'hosted-dav.mjs'));
const dir=mkdtempSync(join(tmpdir(),'xid-davc-'));
const database=join(dir,'accounts.sqlite');
const db=new DatabaseSync(database);
db.exec(`CREATE TABLE accounts(id); CREATE TABLE identity_profiles(username,owner); CREATE TABLE account_restrictions(owner);
  INSERT INTO accounts VALUES ('a'); INSERT INTO identity_profiles VALUES ('alice','a');`);
const {accountMetadata}=await import(join(api,'account-metadata.mjs'));
const credentials=openMailCredentials(database,accountMetadata(randomBytes(32)));
const cred=credentials.create('a','DAV client test');
const dav=createHostedDav({database,key:randomBytes(32)});
const server=createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/__dashboard'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(dav.dashboard('a',u.searchParams.get('kind'))));}
  if(u.pathname==='/__save'&&req.method==='POST'){let b='';req.on('data',c=>b+=c);req.on('end',async()=>{const status=await dav.saveDashboard('a',u.searchParams.get('kind'),JSON.parse(b),async()=>true);res.writeHead(200).end(String(status));});return;}
  dav.handle(req,res,u.pathname).catch(e=>{console.error(e);res.writeHead(500).end();});
});
server.listen(0,'127.0.0.1',()=>writeFileSync(out,JSON.stringify({url:'http://127.0.0.1:'+server.address().port,user:'alice@mail.xcenter.it',password:cred.password}),{mode:0o600,flag:'wx'}));
