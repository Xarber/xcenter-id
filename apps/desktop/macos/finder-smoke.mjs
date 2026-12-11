import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {readFile,writeFile,mkdir,readdir,rename,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {createAccountFiles} from '../../../services/api/account-files.mjs';
import {finderHandler,mountFinderVolume} from '../finder.mjs';
import {openFinderClient} from '../finder-client.mjs';
const origin='https://fixture.example.test';
const accounts={current:req=>req.headers.cookie==='fixture=account'?{owner:'owner',hash:'session-hash'}:null,allowsMutation:req=>req.headers.origin===origin,username:()=> 'fixture'};
const route=createAccountFiles({database:':memory:',key:randomBytes(32),accounts,origin});
const backend=createServer((req,res)=>void route(req,res,new URL(req.url,origin).pathname).catch(error=>{console.error(error);res.writeHead(500).end();})).listen(0,'127.0.0.1');
await once(backend,'listening');
const backendUrl='http://127.0.0.1:'+backend.address().port;
async function request(path,{signal,method='GET',body,mount,revision,confirmation}={}){
 const response=await fetch(backendUrl+path,{signal,method,headers:{Cookie:'fixture=account',Origin:origin,'X-AuthNJS-Request':'account-consent','Content-Type':'application/json',...(mount?{'x-xid-finder-mount':mount}:{}),...(revision?{'if-match':revision}:{}),...(confirmation?{'x-xid-finder-confirmation':confirmation}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 if(!response.ok){const detail=await response.json();console.log(method,path,body?.action,detail);throw Object.assign(new Error(detail.error),{status:response.status,body:detail});}return response;
}
const folder=await (await request('/account/files/folders',{method:'POST',body:{name:'Protected',secure:{method:'pin',pin:'123456'}}})).json();
await request('/account/files/secure/unlock',{method:'POST',body:{folder:folder.id,pin:'123456'}});
await request('/account/files',{method:'POST',body:{folder:folder.id,name:'Private.txt',content:Buffer.from('private content').toString('base64')}});
const hidden=await (await request('/account/files/folders',{method:'POST',body:{name:'Hidden vault',secure:{method:'pin',pin:'123456'}}})).json();
await request('/account/files/secure/unlock',{method:'POST',body:{folder:hidden.id,pin:'123456'}});
await request('/account/files/secure/hide',{method:'POST',body:{folder:hidden.id,phrase:'fixture secret words'}});
const approvals=[];
const empty=await (await request('/account/files/folders',{method:'POST',body:{name:'LockedDeletion',secure:{method:'pin',pin:'123456'}}})).json();
const client=await openFinderClient(request,{showApproval:async ({ticket,operation})=>{approvals.push(operation);await request('/account/files/finder',{method:'POST',body:{action:'confirm',ticket,pin:'123456'}});}});
const handle=finderHandler({password:'fixture-only',list:client.list,download:client.download,write:client.write,protectedFolders:true,mountPath:'/X-Center-ID'});
const server=createServer((req,res)=>{void handle(req,res);}).listen(0,'127.0.0.1');
await once(server,'listening');
let volume;
try{
 volume=await mountFinderVolume('http://127.0.0.1:'+server.address().port+'/X-Center-ID/','fixture-only');
 console.log('Mounted',volume);
 const entries=await readdir(volume);
 assert.ok(entries.includes('LockedDeletion'));assert.ok(!entries.includes('Hidden vault'));
 await rmdir(join(volume,'LockedDeletion'));assert.ok(approvals.includes('delete'));
 console.log('Verified locked directory deletion requests distinct approval.');
 const dir=join(volume,'FixtureFolder'); await mkdir(dir);
 const file=join(dir,'Sample.txt'); await writeFile(file,'hello world');
 assert.equal(await readFile(file,'utf8'),'hello world'); await writeFile(file,'replacement');
 assert.equal(await readFile(file,'utf8'),'replacement'); const moved=join(dir,'Moved.txt'); await rename(file,moved);
 assert.equal(await readFile(moved,'utf8'),'replacement'); await unlink(moved); await rmdir(dir);
 console.log('Secure dir',await readdir(join(volume,'Protected')));
 assert.equal(await readFile(join(volume,'Protected','Private.txt'),'utf8'),'private content');
 const secureMoved=join(volume,'RenamedProtected'); await rename(join(volume,'Protected'),secureMoved);
 console.log('Secure renamed',await readdir(secureMoved));
 await unlink(join(secureMoved,'Private.txt')); await rmdir(secureMoved);
 console.log('Secure folder deleted');
 const headers={Authorization:'Basic '+Buffer.from('xcenter:fixture-only').toString('base64')};
 const reveal=await fetch('http://127.0.0.1:'+server.address().port+'/X-Center-ID/fixture%20secret%20words',{method:'MKCOL',headers});
 if(reveal.status!==201&&reveal.status!==204)throw new Error('Hidden reveal did not stop folder creation');
 const rootList=await fetch('http://127.0.0.1:'+server.address().port+'/X-Center-ID/',{method:'PROPFIND',headers:{...headers,Depth:'1'}});
 if(!(await rootList.text()).includes('Hidden%20vault'))throw new Error('Hidden folder not visible');
 console.log('Hidden passphrase revealed existing folder in mount without creating a duplicate');

 const {folders}=await (await request('/account/files')).json();
 assert.deepEqual(folders.map(f=>f.name),['Hidden vault']);
 console.log('Verified the actual macOS mount, writes and secure folder operations.');
}finally{
 if(volume)try{await promisify(execFile)('/usr/sbin/diskutil',['unmount','force',volume],{timeout:8000});}catch{}
 await client.close(); server.closeAllConnections();server.close(); backend.closeAllConnections();backend.close();
}
