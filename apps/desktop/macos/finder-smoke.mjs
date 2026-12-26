// SPDX-License-Identifier: AGPL-3.0-only
// Only loopback endpoints, random mount credentials and an in-memory account.
import {createServer} from 'node:http';
import {exportLibraryArchive} from '../../../services/api/library-archive.mjs';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {readFile,writeFile,mkdir,readdir,rename,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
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
 if(!response.ok){const detail=await response.json();if(response.status!==423)console.log(method,response.status,body?.action);throw Object.assign(new Error(detail.error),{status:response.status,body:detail});}return response;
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
const password=randomBytes(32).toString('base64url'),mountPath='/XID-Fixture-'+randomBytes(8).toString('hex');
const handle=finderHandler({password,list:client.list,download:client.download,write:client.write,protectedFolders:true,mountPath});
const server=createServer((req,res)=>{void handle(req,res);}).listen(0,'127.0.0.1');
await once(server,'listening');
const rootUrl='http://127.0.0.1:'+server.address().port+mountPath+'/';
let volume;
try{
 volume=await mountFinderVolume(rootUrl,password);
 assert.equal(volume,'/Volumes'+mountPath);
 console.log('Mounted',volume);
 const entries=await readdir(volume);
 const note=Buffer.from('First page · café\n');
 const archive=exportLibraryArchive('Original name','notes',[{name:'item.txt',data:note,favorite:true}]);
 await writeFile(join(volume,'Note Librarx.library'),archive,{flag:'wx'});
 const top=await (await request('/account/files')).json();
 const library=top.folders.find(f=>f.name==='Note Librarx');
 assert.equal(library?.kind,'notes');
 assert.equal(top.files.length,0);
 const inside=async()=>(await (await request('/account/files?folder='+library.id)).json()).files;
 const imported=await inside();
 assert.equal(imported.length,1);assert.equal(imported[0].favorite,true);
 const sub=join(volume,'Note Librarx');
 assert.deepEqual(await readFile(join(sub,'item.txt')),note);
 const another=join(sub,'another.txt'),renamed=join(sub,'renamed.txt');
 await writeFile(another,'New text',{flag:'wx'});
 await rename(another,renamed);
 assert.equal(await readFile(renamed,'utf8'),'New text');
 assert.ok((await inside()).some(f=>f.name==='renamed.txt'));
 await unlink(renamed);
 await unlink(join(sub,'item.txt'));
 assert.equal((await inside()).length,0);
 await rmdir(sub);
 console.log('Verified library import by filename, favorite, exact bytes and library file operations.');
 // 128 kbps silent MPEG-1 frames, no optional ID3 metadata. Write a file
 // larger than the normal upstream batch alongside two independent writes.
 const audio=Buffer.alloc(417*5120);
 for(let offset=0;offset<audio.length;offset+=417)audio.writeUInt32BE(0xfffb90c0,offset);
 const started=performance.now();
 await mkdir(join(volume,'Music.library'));
 const music=(await (await request('/account/files')).json()).folders.find(f=>f.name==='Music');
 assert.equal(music?.kind,'library');
 const songs=['First.mp3','Second.mp3','Third.mp3'].map((name,index)=>({
   name,path:join(volume,'Music',name),bytes:audio.subarray(0,audio.length-index*417)
 }));
 await Promise.all(songs.map(song=>writeFile(song.path,song.bytes,{flag:'wx'})));
 const snapshot=async()=>(await (await request('/account/files?folder='+music.id)).json()).files;
 const files=await snapshot();
 assert.equal(files.length,songs.length);
 assert.equal((await (await request('/account/files')).json()).folders.find(f=>f.id===music.id)?.kind,'music');
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 for(const song of songs){
   const file=files.find(f=>f.name===song.name);
   assert.equal(file?.size,song.bytes.length);
   assert.equal(file.sha256,digest(song.bytes));
   assert.equal(digest(await readFile(song.path)),digest(song.bytes));
   assert.equal(digest(Buffer.from(await (await request('/account/files/'+file.id)).arrayBuffer())),digest(song.bytes));
 }
 await delay(1100);
 assert.deepEqual((await snapshot()).map(row=>row.id).sort(),files.map(row=>row.id).sort());
 console.log('Verified three parallel untagged MP3 writes and readback in',Math.round(performance.now()-started),'ms including cache wait.');
 for(const song of songs)await unlink(song.path);
 await rmdir(join(volume,'Music'));
 assert.ok(entries.includes('LockedDeletion'));assert.ok(!entries.includes('Hidden vault'));
 await rmdir(join(volume,'LockedDeletion'));assert.ok(approvals.includes('delete'));
 console.log('Verified locked directory deletion requests distinct approval.');
 const dir=join(volume,'FixtureFolder'); await mkdir(dir);
 const file=join(dir,'Sample.txt'); await writeFile(file,'hello world');
 assert.equal(await readFile(file,'utf8'),'hello world'); await writeFile(file,'replacement');
 assert.equal(await readFile(file,'utf8'),'replacement'); const moved=join(dir,'Moved.txt'); await rename(file,moved);
 assert.equal(await readFile(moved,'utf8'),'replacement'); await unlink(moved); await rmdir(dir);
 // A locked directory enumerates as empty during the separate app prompt.
 // Capture that first response and then cross the native DAV directory cache.
 const locked=await readdir(join(volume,'Protected'));
 assert.ok(!locked.includes('Private.txt'));
 let opened=false;
 const began=Date.now();
 for(let n=0;n<80&&!opened;n++){
   await delay(250);
   opened=(await readdir(join(volume,'Protected'))).includes('Private.txt');
 }
 assert.ok(approvals.includes('open'),'The mount did not request an unlock.');
 assert.ok(opened,'Listing was not refreshed after the PIN approval.');
 console.log('Secure folder visible after approval in',Date.now()-began,'ms');
 assert.equal(await readFile(join(volume,'Protected','Private.txt'),'utf8'),'private content');
 const secureMoved=join(volume,'RenamedProtected'); await rename(join(volume,'Protected'),secureMoved);
 console.log('Secure renamed',await readdir(secureMoved));
 await unlink(join(secureMoved,'Private.txt')); await rmdir(secureMoved);
 console.log('Secure folder deleted');
 const headers={Authorization:'Basic '+Buffer.from('xcenter:'+password).toString('base64')};
 const reveal=await fetch(rootUrl+'fixture%20secret%20words',{method:'MKCOL',headers});
 if(reveal.status!==201&&reveal.status!==204)throw new Error('Hidden reveal did not stop folder creation');
 const rootList=await fetch(rootUrl,{method:'PROPFIND',headers:{...headers,Depth:'1'}});
 if(!(await rootList.text()).includes('Hidden%20vault'))throw new Error('Hidden folder not visible');
 console.log('Hidden passphrase revealed existing folder in mount without creating a duplicate');

 const {folders}=await (await request('/account/files')).json();
 assert.deepEqual(folders.map(f=>f.name),['Hidden vault']);
 console.log('Verified the actual macOS mount, writes and secure folder operations.');
}finally{
 try{
   if(volume==='/Volumes'+mountPath)
     await promisify(execFile)('/usr/sbin/diskutil',['unmount',volume],{timeout:10000});
 }finally{
   await client.close(); server.closeAllConnections();server.close(); backend.closeAllConnections();backend.close();
 }
}
