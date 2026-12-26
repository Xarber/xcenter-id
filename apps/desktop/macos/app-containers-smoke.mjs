// SPDX-License-Identifier: AGPL-3.0-only
// Use a disposable loopback mount. Do not touch Finder favourites or real accounts.
import {createServer} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {finderHandler,mountFinderVolume} from '../finder.mjs';
import {createFinderIconMetadata} from '../finder-icons.mjs';
import {libraryKinds} from '../../../services/api/libraries.mjs';

const run=promisify(execFile);
const png=await readFile(new URL('../../dashboard/public/authnjs-512.png',import.meta.url));
const app={id:'app:xid-fixture',name:'Branded Fixture',appContainer:true,icon:'/public/app-icons/fixture?v=123',size:6};
const file={id:app.id+':'+randomUUID(),name:'Backup.txt',size:6};
const libraries=['library',...libraryKinds].map(kind=>({id:randomUUID(),name:kind,kind,size:0}));
const password=randomBytes(32).toString('base64url'),mountPath='/XID-Fixture-'+randomBytes(8).toString('hex');
const iconMetadata=createFinderIconMetadata(async url=>{
  assert.equal(url,app.icon);
  return new Response(png);
});
const handle=finderHandler({
  password,mountPath,iconMetadata,
  list:async id=>({folders:id?[]:[app,...libraries],files:id===app.id?[file]:[]}),
  download:async()=>new Response('sample')
});
const server=createServer((req,res)=>{void handle(req,res);}).listen(0,'127.0.0.1');
await once(server,'listening');
let volume;
try{
  volume=await mountFinderVolume('http://127.0.0.1:'+server.address().port+mountPath+'/',password);
  assert.equal(volume,'/Volumes'+mountPath);
  const folders=[app,...libraries].map(f=>f.name);
  assert.deepEqual((await readdir(volume)).filter(n=>!n.startsWith('.')&&n!=='Icon\r').sort(),[...folders].sort());
  assert.equal(await readFile(join(volume,app.name,file.name),'utf8'),'sample');
  // Ask the OS to resolve the folder itself, including its resource fork.
  const paths=folders.map(name=>join(volume,name));
  for(const path of paths)assert.ok((await stat(path)).isDirectory());
  const source=`import AppKit
    import CryptoKit
    for path in CommandLine.arguments.dropFirst() {
      var rect=NSRect(x:0,y:0,width:128,height:128)
      guard let cg=NSWorkspace.shared.icon(forFile:path).cgImage(forProposedRect:&rect,context:nil,hints:nil),
            let pixels=NSBitmapImageRep(cgImage:cg).representation(using:.png,properties:[:]) else { exit(1) }
      print(SHA256.hash(data:pixels))
    }`;
  const {stdout}=await run('/usr/bin/swift',['-e',source,...paths],{timeout:60000});
  const hashes=stdout.trim().split('\n');
  assert.equal(hashes.length,paths.length);
  assert.equal(new Set(hashes).size,paths.length,'Expected distinct mounted icons for every library, the app and the generic library');
  console.log('Verified mounted app file, branded folder and '+libraries.length+' distinct library icons in AppKit.');
}finally{
  try{
    if(volume==='/Volumes'+mountPath)await run('/usr/sbin/diskutil',['unmount',volume],{timeout:10000});
  }finally{server.closeAllConnections();server.close();}
}
