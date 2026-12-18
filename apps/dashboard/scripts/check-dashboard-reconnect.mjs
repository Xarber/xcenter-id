// SPDX-License-Identifier: AGPL-3.0-only
// Start a local Expo web dev server on port 8137 before running this check.
// Only serves a loopback fixture in a disposable browser profile.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

async function exercise(){
  const folder='12345678-1234-4234-8234-123456789012';
  const owner='12345678-1234-4234-8234-123456789019';
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=42;
  const jpeg=canvas.toDataURL('image/jpeg').split(',')[1];
  const bytes=Uint8Array.from(atob(jpeg),x=>x.charCodeAt(0));
  const sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const files=[0,1,2].map(n=>({id:folder.slice(0,-1)+(n+3),name:'Example '+n+'.jpg',size:bytes.length,sha256,libraryKind:'photos',created:Date.now()}));
  const expires=Date.now()+180000;
  const account={id:owner,profile:{username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false},passkeys:[],emails:[]};
  const album={id:folder,name:'Album',size:bytes.length*3,kind:'photos'};
  let online=true,blocked=0,probes=0;
  Object.defineProperty(navigator,'onLine',{get:()=>online});
  const transport=window.fetch.bind(window);
  window.fetch=async (url,options)=>{
    const target=new URL(url.url||url,location.origin);
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    if(!online){blocked++;throw Error('offline');}
    const path=target.pathname.slice(9);
    if(path==='me'){probes++;return Response.json({account,sessionExpiresAt:expires});}
    if(path==='files'){
      const child=target.searchParams.get('folder')===folder;
      return Response.json({indexOwner:owner,files:child?files:[],folders:child?[]:[album],breadcrumbs:child?[album]:[],
        categories:{},total:3,limit:100000,used:bytes.length*3,secureFolders:true});
    }
    const file=files.find(f=>path==='files/'+f.id);
    if(file){
      if(target.searchParams.has('offlineDescriptor'))return Response.json({...file,owner,folder,previewKind:'photos',leaseExpiresAt:expires});
      if(target.search)return Response.json({preview:jpeg});
      return new Response(bytes);
    }
    return Response.json({accounts:[],friends:[],apps:[],events:[],items:[],ok:true});
  };
  localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
  localStorage.setItem('authnjs.dashboard.lastRelease','1.11.0');
  const get=selector=>document.querySelector(selector);
  const wait=async(name,fn)=>{
    for(let i=0;i<120;i++){
      const value=fn();
      if(value)return value;
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    throw Error(name+' | '+document.body.innerText.slice(0,400));
  };
  const button=text=>wait(text,()=>[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===text&&!el.disabled));
  await wait('online grid',()=>get('.xc-photo-tile img'));
  (await button('Select')).click();
  (await button('Select All')).click();
  (await wait('bulk keep',()=>get('button[aria-label="Keep downloaded"]:not([disabled])'))).click();
  await wait('all downloads',()=>document.querySelectorAll('.xc-photo-tile [aria-label="Downloaded"]').length===3);
  online=false;
  window.dispatchEvent(new Event('offline'));
  await wait('offline banner',()=>document.body.innerText.includes('Offline ·'));
  const tiles=()=>document.querySelectorAll('.xc-photo-tile');
  await wait('local grid',()=>tiles().length===3&&!tiles()[1].disabled);
  tiles()[1].click();
  await wait('offline slide',()=>get('.xc-photo-viewer img[src^="blob:"]')?.naturalWidth===42);
  get('.xc-photo-right').click();
  await wait('slide change',()=>get('.xc-photo-heading strong')?.textContent===files[2].name);
  if(get('.xc-photo-danger')||blocked)throw Error('offline requests or write controls '+blocked);
  const before=probes;
  online=true;
  window.dispatchEvent(new Event('online'));
  await wait('reconnect',()=>probes>before&&!document.body.innerText.includes('Offline ·'));
  if(!location.href.endsWith('/files?folder='+folder)||get('.xc-photo-heading strong')?.textContent!==files[2].name)throw Error('lost route or selection');
}

const result=Promise.withResolvers();
const server=createServer(async(req,res)=>{
  try{
    if(req.url==='/result'){
      let message='';
      for await(const part of req)message+=part;
      if(message==='ok')result.resolve();else result.reject(Error(message));
      return res.end();
    }
    const url=new URL(req.url,'http://127.0.0.1:8137');
    if(url.origin!=='http://127.0.0.1:8137')return res.writeHead(400).end();
    const page=url.pathname==='/files';
    const upstream=await fetch(page?url.origin:url,{redirect:'error'});
    res.setHeader('content-type',upstream.headers.get('content-type')||'application/octet-stream');
    if(!page)return res.end(Buffer.from(await upstream.arrayBuffer()));
    const script='<script>const post=body=>fetch("/result",{method:"POST",body});('+exercise+')().then(()=>post("ok"),error=>post(String(error)))</script>';
    res.end((await upstream.text()).replace('</head>',()=>script+'</head>'));
  }catch{res.writeHead(502).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'xid-reconnect-'));
const chrome=spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
  ['--headless','--no-first-run','--disable-background-networking','--user-data-dir='+profile,
    'http://127.0.0.1:'+server.address().port+'/files?folder=12345678-1234-4234-8234-123456789012'],{stdio:'ignore'});
chrome.once('error',result.reject);
const timer=setTimeout(()=>result.reject(Error('Browser timeout')),55000);
try{
  await result.promise;
  console.log('Chrome passed mounted dashboard bulk download, offline photo paging and reconnect.');
}finally{
  clearTimeout(timer);
  chrome.kill();
  server.close();
  server.closeAllConnections();
  if(chrome.exitCode===null&&chrome.pid)await once(chrome,'exit');
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
