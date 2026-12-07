import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {readFile,writeFile,mkdir,readdir,rename,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createFinderIconMetadata} from '../finder-icons.mjs';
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
await request('/account/files/secure/unlock',{method:'POST',body:{folder:empty.id,pin:'123456'}});
const privateFile=await (await request('/account/files',{method:'POST',body:{folder:empty.id,name:'Preserve-until-approved.txt',content:Buffer.from('synthetic private file').toString('base64')}})).json();
const client=await openFinderClient(request,{showApproval:async ({ticket,operation})=>{approvals.push(operation);if(operation==='delete')assert.equal(await (await request('/account/files/'+privateFile.id)).text(),'synthetic private file');await request('/account/files/finder',{method:'POST',body:{action:'confirm',ticket,pin:'123456'}});}});
const handle=finderHandler({password:'fixture-only',list:client.list,download:client.download,write:client.write,protectedFolders:true,mountPath:'/X-Center-ID',iconMetadata:createFinderIconMetadata(request)});
const server=createServer((req,res)=>{res.once('finish',()=>console.log(req.method,req.url,res.statusCode,req.headers.destination??'',req.headers.depth??''));void handle(req,res);}).listen(0,'127.0.0.1');
await once(server,'listening');
let volume;
try{
 volume=await mountFinderVolume('http://127.0.0.1:'+server.address().port+'/X-Center-ID/','fixture-only');
 console.log('Mounted',volume);
 const entries=await readdir(volume);
 assert.ok(entries.includes('LockedDeletion'));assert.ok(!entries.includes('Hidden vault'));
 const path=join(volume,'LockedDeletion');
 await promisify(execFile)('/usr/bin/osascript',['-e','tell application "Finder" to delete (POSIX file "'+path+'" as alias)'],{timeout:30000});
 assert.deepEqual(approvals,['delete']);assert.ok(!(await readdir(volume)).includes('LockedDeletion'));console.log('Finder GUI deletion and folder-specific approval passed.'); 
}finally{
 if(volume)try{await promisify(execFile)('/usr/sbin/diskutil',['unmount','force',volume],{timeout:8000});}catch{}
 await client.close(); server.closeAllConnections();server.close(); backend.closeAllConnections();backend.close();
}
