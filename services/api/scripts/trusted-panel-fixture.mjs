// SPDX-License-Identifier: AGPL-3.0-only
// Test-only origin with disposable sessions and no real authentication or data.
// Invoked as a child of check-trusted-panel.py. Never deploy or proxy this fixture.
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {openProtectedVault} from '../protected-vault.mjs';
import {protectedVaultRoute} from '../protected-vault-route.mjs';

async function bootstrap(){
  const {mountTrustedPanel}=await import('/trusted-panel.mjs');
  const {protectedTransport}=await import('/transport.mjs');
  const {deviceStore}=await import('/device-store.mjs');
  const {openManager,requestBrowserRead}=await import('/manager.mjs');
  const issuer='https://identity.example.test';
  const sender=confirmed=>{
    const session=crypto.randomUUID();
    return (target,options)=>{
      const url=new URL(target);
      if(url.origin!==issuer||!url.pathname.startsWith('/account/protected-vault'))throw Error('wrong origin');
      return fetch(url.pathname,{...options,headers:{...options.headers,
        'X-Synthetic-Session':session,'X-Synthetic-Mode':confirmed?'device':'temporary'}});
    };
  };
  const send=sender(true);
  const remote=await protectedTransport(issuer,send).bind();
  const api=await deviceStore();
  const config={issuer,account:remote.account,accountName:'Test account · <sample>',send,store:api,
    authorize:async()=>({issuer,account:window.wrongAccount?'different':remote.account})};
  const root=document.querySelector('main');
  window.trust=mountTrustedPanel(root,config);
  window.sameOriginDenied=()=>{
    try{mountTrustedPanel(root,{...config,issuer:location.origin});return false;}catch{return true;}
  };
  const withManager=async work=>{
    const manager=await openManager(remote,api);
    try{return await work(manager);}finally{manager.close();}
  };
  const good=bytes=>bytes.length===2&&bytes[0]===19&&bytes[1]===73;
  window.prepareSample=()=>withManager(async manager=>{
    await manager.collection('private').write('fixture',1,new Uint8Array([19,73]));
    return true;
  });
  window.canRead=()=>withManager(async manager=>good(await manager.collection('private').read('fixture'))).catch(()=>false);
  let browser;
  window.startWeb=()=>withManager(async manager=>{
    browser=await requestBrowserRead(await protectedTransport(issuer,sender(false)).bind(),'private',manager.device);
    return browser.fingerprint;
  });
  window.finishWeb=async()=>{
    try{await browser.finish();return good(await browser.read('fixture'));}
    catch{return false;}
    finally{browser.close();}
  };
}
const issuer='https://identity.example.test';
const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>false});
const route=protectedVaultRoute({vault,accounts:{
  current:req=>/^[a-f0-9-]{36}$/.test(req.headers['x-synthetic-session'])?
    {owner:'synthetic',hash:req.headers['x-synthetic-session']}:null,
  allowsMutation:req=>req.headers.origin===origin,
  recentlyConfirmed:req=>req.headers['x-synthetic-mode']==='device'
}});
const files=new Set(['trusted-panel.css',...['trusted-panel','trusted-view','manager','client','crypto','transport',
  'device-store','broker','migration','rotation'].map(name=>name+'.mjs')]);
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if(req.headers.host!==new URL(origin).host)return res.writeHead(400).end();
  if(req.url.startsWith('/account/protected-vault'))return route(req,res,new URL(req.url,issuer));
  if(req.method!=='GET')return res.writeHead(405).end();
  if(req.url==='/'||req.url==='/large')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    .end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<title>Test device</title><link rel="stylesheet" href="/trusted-panel.css"><link rel="stylesheet" href="'+
      (req.url==='/large'?'/large.css':'/default.css')+'"><main></main><script type="module" src="/fixture.mjs"></script></html>');
  if(req.url==='/default.css'||req.url==='/large.css')return res.writeHead(200,{'Content-Type':'text/css'})
    .end('body{margin:0}'+(req.url==='/large.css'?'html{font-size:20px}':''));
  if(req.url==='/fixture.mjs')return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
    .end('('+bootstrap.toString()+')();');
  if(files.has(req.url.slice(1)))return res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':'text/javascript; charset=utf-8'})
    .end(await readFile(new URL('../../../packages/protected-storage'+req.url,import.meta.url)));
  res.writeHead(404).end();
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
process.stdout.write(origin+'\n');
process.stdin.resume();
await once(process.stdin,'end');
server.close();
server.closeAllConnections();
vault.close();
