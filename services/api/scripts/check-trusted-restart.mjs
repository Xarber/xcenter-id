// SPDX-License-Identifier: AGPL-3.0-only
// Disposable browser profile, synthetic sessions, in-memory database. No
// credentials or recovery secret are persisted in the fixture page.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openProtectedVault} from '../protected-vault.mjs';
import {protectedVaultRoute} from '../protected-vault-route.mjs';

async function exercise(){
  const {protectedTransport}=await import('/transport.mjs');
  const {deviceStore}=await import('/device-store.mjs');
  const {beginEnrollment,openManager,requestBrowserRead}=await import('/manager.mjs');
  const issuer='https://identity.example.test';
  const client=session=>protectedTransport(issuer,(target,options)=>{
    if(new URL(target).origin!==issuer)throw Error('issuer mismatch');
    return fetch(new URL(target).pathname,{...options,headers:{...options.headers,'X-Synthetic-Session':session}});
  }).bind();
  const api=await client('installed');
  const keys=await deviceStore();
  if(location.pathname==='/setup'){
    const setup=await beginEnrollment(api,keys,code=>code);
    const manager=await setup.finish();
    await manager.collection('private').write('fixture',1,new Uint8Array([19,73]));
    await manager.collection('private').write('fixture',2,new Uint8Array([19,73]));
    manager.close();
  }else{
    const manager=await openManager(api,keys);
    const {protectedCollection}=await import('/client.mjs');
    const local=await keys.load(issuer,api.account,manager.id);
    const collection=await protectedCollection(local,'private');
    const replay=async(record,why)=>{
      const other=await openManager({...api,collection:()=>({get:async()=>record})},keys);
      try{
        await other.collection('private').read('fixture');
        throw Error(why);
      }catch(error){
        if(!/revision conflicted/.test(error.message))throw error;
      }finally{other.close();}
    };
    await replay(null,'missing accepted after restart');
    await replay(await collection.write('fixture',1,new Uint8Array([19,73])),'revision lost at restart');
    await replay(await collection.write('fixture',2,new Uint8Array([20,74])),'different envelope accepted');
    const scope=[issuer,api.account,manager.id,'private','fixture',manager.device];
    await keys.prepare(...scope,3);
    await keys.prepare(...scope,3);
    if(!await keys.prepare(...scope,2).then(()=>false,()=>true))throw Error('draft rewound history');
    if(!await keys.prepare(...scope,4).then(()=>false,()=>true))throw Error('draft advanced history');
    await keys.observe(issuer,api.account,manager.id,'another','fixture',manager.device,0);
    const value=await manager.collection('private').read('fixture');
    if(value?.[0]!==19||value?.[1]!==73)throw Error('wrong stored bytes');
    // Simulate the prior browser storage format. The next valid read
    // must upgrade the numeric floor and retain it across connections.
    const slot=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('["private","fixture"]'));
    await new Promise((resolve,reject)=>{
      const req=indexedDB.open('xid-trusted-devices-v1');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const tx=req.result.transaction('revisions','readwrite');
        tx.objectStore('revisions').put(2,[issuer,api.account,manager.id,slot]);
        tx.oncomplete=()=>{req.result.close();resolve();};
        tx.onabort=()=>reject(tx.error);
      };
    });
    await replay(null,'legacy floor lost');
    await manager.collection('private').read('fixture');
    await replay(await collection.write('fixture',2,new Uint8Array([20,74])),'legacy floor failed to upgrade');
    const browser=await requestBrowserRead(await client('temporary'),'private',manager.device);
    const [request]=await manager.requests();
    if(request.fingerprint!==browser.fingerprint)throw Error('fingerprint mismatch');
    await manager.approve(request.id,browser.fingerprint);
    await browser.finish();
    const data=await browser.read('fixture');
    if(data.length!==2||data[0]!==19||data[1]!==73)throw Error('wrong bytes');
    browser.close();
    if(!await browser.read('fixture').then(()=>false,()=>true))throw Error('grant persisted');
    manager.close();
    await keys.forget(issuer,api.account,manager.id);
    if(!await keys.prepare(...scope,1).then(()=>false,()=>true))
      throw Error('forgotten device could still advance revisions');
  }
  keys.close();
}
const profile=await mkdtemp(join(tmpdir(),'xid-trusted-restart-'));
const issuer='https://identity.example.test';
const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>false});
const route=protectedVaultRoute({vault,accounts:{
  current:req=>['installed','temporary'].includes(req.headers['x-synthetic-session'])?
    {owner:'synthetic',hash:req.headers['x-synthetic-session']}:null,
  allowsMutation:req=>req.headers.origin===origin,recentlyConfirmed:req=>req.headers['x-synthetic-session']==='installed'
}});
let outcome;
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.headers.host!==new URL(origin).host)return res.writeHead(400).end();
  if(req.url.startsWith('/account/protected-vault'))return route(req,res,new URL(req.url,issuer));
  if(['/setup','/reopen'].includes(req.url))return res.writeHead(200,{'Content-Type':'text/html',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'"}).end('<script type="module" src="/exercise.mjs"></script>');
  if(req.url==='/exercise.mjs')return res.writeHead(200,{'Content-Type':'text/javascript'})
    .end('('+exercise.toString()+')().then(()=>fetch("/ok"),e=>fetch("/error",{method:"POST",body:e.message}));');
  if(['manager','client','crypto','transport','device-store','broker','migration','rotation'].some(name=>'/'+name+'.mjs'===req.url)){
    return res.writeHead(200,{'Content-Type':'text/javascript'})
      .end(await readFile(new URL('../../../packages/protected-storage'+req.url,import.meta.url)));
  }
  if(req.url==='/ok')outcome.resolve();
  if(req.url==='/error'){
    let message='';
    for await(const part of req)message+=part;
    outcome.reject(Error(message));
  }
  res.writeHead(204).end();
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const chrome=process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
try{
  for(const path of ['/setup','/reopen']){
    outcome=Promise.withResolvers();
    const child=spawn(chrome,['--headless','--disable-background-networking','--no-first-run',
      '--user-data-dir='+profile,origin+path],{stdio:'ignore'});
    child.once('error',outcome.reject);
    const timer=setTimeout(()=>outcome.reject(Error('Browser timeout')),20000);
    try{await outcome.promise;}
    finally{
      clearTimeout(timer);
      if(child.pid&&child.exitCode===null){child.kill();await once(child,'exit');}
    }
  }
  console.log('Chrome passed enrollment, process restart, stale/conflicting/legacy revisions, stored key read, temporary grant, close and removal.');
}finally{
  server.close();vault.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
