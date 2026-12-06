import {createServer} from 'node:http';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {finderHandler,mountFinderVolume} from '../finder.mjs';
import {createFinderShortcuts} from '../finder-icons.mjs';
const run=promisify(execFile);
const png=await readFile(new URL('../../dashboard/public/authnjs-512.png',import.meta.url));
const shortcuts=createFinderShortcuts(async()=>new Response(png));
const app={id:'app:xid-fixture',name:'Branded Fixture',appContainer:true,icon:'/public/app-icons/fixture?v=123',size:0};
const file={id:'app:xid-fixture:11111111-1111-1111-1111-111111111111',name:'Backup.txt',size:6};
const handle=finderHandler({password:'fixture-only',list:async id=>({folders:id?[]:[app],files:id?[file]:[]}),download:async()=>new Response('sample'),mountPath:'/X-Center-ID'});
const server=createServer((req,res)=>{void handle(req,res)}).listen(0,'127.0.0.1');await once(server,'listening');
let volume;
try{
 volume=await mountFinderVolume('http://127.0.0.1:'+server.address().port+'/X-Center-ID/','fixture-only');
 assert.deepEqual(await readdir(volume),['Branded Fixture']);
 assert.equal(await readFile(volume+'/Branded Fixture/Backup.txt','utf8'),'sample');
 const folder=await shortcuts.refresh(volume,[app]);
 const alias=folder+'/Branded Fixture';
 console.log('Alias',await run('/usr/bin/file',[alias]).then(v=>v.stdout));
 console.log('Alias attributes',await run('/usr/bin/xattr',['-l',alias]).then(v=>v.stdout.slice(0,100)));
 const info=await run('/usr/bin/xattr',['-px','com.apple.FinderInfo',alias]).then(v=>v.stdout.trim().replace(/\s/g,''));
 assert.ok((parseInt(info.slice(16,20),16)&0x0400)!==0,'Custom icon flag absent');
 console.log('Verified native alias custom icon and real mounted app file');
}finally{await shortcuts.close();if(volume)await run('/usr/sbin/diskutil',['unmount','force',volume],{timeout:8000}).catch(()=>{});server.closeAllConnections();server.close();}
