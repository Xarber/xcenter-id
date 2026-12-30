// SPDX-License-Identifier: AGPL-3.0-only
// Only the read-only, public dashboard export belongs here. Account endpoints,
// update feeds and revision probes never enter the compression cache.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,lstatSync,realpathSync} from 'node:fs';
import {open,realpath,lstat} from 'node:fs/promises';
import {extname,join,resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {brotliCompressSync,constants,gzipSync} from 'node:zlib';

const webPages = new Set(['/passkey-cleanup','/mail-clients','/changelog','/docs','/docs/encryption','/','/signin','/signup','/native-session','/dashboard','/profile','/profile/visibility','/profile/username','/profile/developer','/security','/permissions','/settings','/developer','/apps','/devices','/storage','/files','/friends','/items','/calendar','/contacts','/mail','/admin','/support','/reauth','/offline-downloads']);
const types=new Map(Object.entries({
  html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',
  webmanifest:'application/manifest+json',json:'application/json',png:'image/png',
  svg:'image/svg+xml',css:'text/css; charset=utf-8',ttf:'font/ttf',txt:'text/plain',
  woff:'font/woff',woff2:'font/woff2',wasm:'application/wasm',webp:'image/webp',
  jpg:'image/jpeg',jpeg:'image/jpeg',otf:'font/otf',avif:'image/avif',gif:'image/gif'
}));
const immutable='public, max-age=31536000, immutable';
const asset=/^(?:assets|_expo)\//;
const compressible=/\.(?:m?js|css|svg|wasm|html|webmanifest)$/i;

// These public shell resources revalidate on every request. Never discover
// files in the top-level deployment directory or preload revision.txt.
const shell=['index.html','offline.html','manifest.webmanifest','service-worker.js',
  'authnjs-icon.svg','authnjs-192.png','authnjs-512.png'];
function sameFile(a,b){
  return b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&
    a.ctimeNs===b.ctimeNs&&a.mtimeNs===b.mtimeNs;
}

function encoding(header,versions){
  if(!header)return 'identity';
  const weights=new Map();
  for(const entry of header.split(',')){
    const parts=entry.trim().toLowerCase().split(';');
    const coding=parts[0].trim();
    if(!['br','gzip','identity','*'].includes(coding))continue;
    const value=parts.length===1?1:parts.length===2&&/^q=(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(parts[1].trim())
      ? Number(parts[1].trim().slice(2)):0;
    weights.set(coding,Math.min(weights.get(coding)??1,value));
  }
  let best=weights.get('identity')??0;
  let choice=(weights.get('identity')??(weights.get('*')===0?0:1))>0?'identity':null;
  for(const option of ['gzip','br']){
    const score=weights.get(option)??weights.get('*')??0;
    if(score>0&&score>=best&&versions?.has(option)){
      best=score;
      choice=option;
    }
  }
  return choice;
}

function variant(body){
  return {body,etag:'"'+createHash('sha256').update(body).digest('base64url')+'"'};
}

// Each deployment has its own process and fixed export. Bound startup CPU,
// metadata and retained bytes. All overflow files remain streamable.
function prepare(root,budget){
  const files=new Map();
  let remaining=budget,entries=4096,input=budget;
  function preload(name,revalidate=false){
    const full=join(root,name);
    try{
      const info=lstatSync(full,{bigint:true});
      if(!info.isFile())return;
      const size=Number(info.size);
      if(size>Math.min(input,remaining,revalidate?256*1024:16*1024**2))return;
      input-=size;
      const body=readFileSync(full);
      if(body.length!==size||!sameFile(info,lstatSync(full,{bigint:true})))return;
      const versions=new Map([['identity',variant(body)]]);
      remaining-=size;
      if(size>=1024&&compressible.test(name)){
        for(const [coding,compress] of [
          ['gzip',()=>gzipSync(body,{level:6})],
          ['br',()=>brotliCompressSync(body,{params:{[constants.BROTLI_PARAM_QUALITY]:5}})]
        ]){
          const encoded=compress();
          if(encoded.length>=size||encoded.length>remaining)continue;
          versions.set(coding,variant(encoded));
          remaining-=encoded.length;
        }
      }
      files.set(name,{versions,check:revalidate?info:null});
    }catch{ /* Unavailable or unreadable files follow the ordinary disk path. */ }
  }
  function collect(dir,depth){
    if(depth>32||remaining<=0||input<=0||entries<=0)return;
    const path=join(root,dir);
    let list;
    try{
      if(!lstatSync(path,{throwIfNoEntry:false})?.isDirectory())return;
      list=readdirSync(path,{withFileTypes:true});
    }catch{return;}
    for(const entry of list){
      if(--entries<0||remaining<=0||input<=0)break;
      if(!/^[\w@.-]+$/.test(entry.name))continue;
      const name=dir+'/'+entry.name;
      if(entry.isDirectory())collect(name,depth+1);
      if(!entry.isFile())continue;
      preload(name);
    }
  }
  for(const name of shell)preload(name,true);
  collect('_expo',0);
  collect('assets',0);
  return files;
}

async function streamFile(root,relative,req,res,headers){
  const file=join(root,relative);
  let source;
  try{
    if(await realpath(file)!==file||!(await lstat(file)).isFile())return res.writeHead(404).end();
    source=await open(file,'r');
    const info=await source.stat();
    if(!info.isFile())return res.writeHead(404).end();
    if(!encoding(req.headers['accept-encoding']))return res.writeHead(406,{'Vary':'Accept-Encoding'}).end();
    res.writeHead(200,{...headers,'Content-Length':info.size});
    if(req.method==='HEAD')return res.end();
    await pipeline(source.createReadStream(),res);
  }catch{
    if(!res.headersSent&&!res.destroyed)res.writeHead(404).end();
    else if(!res.destroyed)res.destroy();
  }finally{await source?.close().catch(()=>{});}
}

export function createDashboardAssets(directory,{budget=32*1024**2}={}){
  let root=resolve(directory);
  try{root=realpathSync(root);}catch{ /* An API-only deployment can omit the dashboard. */ }
  const files=prepare(root,budget);
  return async(req,res,path)=>{
    const relative = /^\/apps\/[A-Za-z0-9_-]{1,100}\/backups$/.test(path) || webPages.has(path)||/^\/docs\/sdk(?:\/[a-z0-9-]{1,60})?$/.test(path)||/^\/changelog\/(?:authnjs-)?\d+\.\d+\.\d+$/.test(path)||/^\/developer\/storage\/[0-9a-f-]{36}$/.test(path)||/^\/permissions\/[A-Za-z0-9_-]{1,100}$/.test(path)||
      /^\/(?:mail\/[0-9a-f-]{36}|admin\/users\/[a-z0-9._-]{3,24})$/.test(path) ? 'index.html' : path.slice(1);
    const valid = /^(?:index\.html|offline\.html|revision\.txt|manifest\.webmanifest|service-worker\.js|authnjs-[\w-]+\.(?:svg|png)|(?:_expo|assets)\/[\w@./-]+)$/.test(relative);
    if (!valid || relative.split('/').some((part) => part === '.' || part === '..') ||
        (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end();
      return;
    }
    const headers={
      'Content-Type':types.get(extname(relative).slice(1))??'application/octet-stream',
      'Cache-Control':asset.test(relative)?immutable:'no-cache',
      'X-Content-Type-Options':'nosniff'
    };
    const entry=files.get(relative);
    if(!entry)return streamFile(root,relative,req,res,headers);
    const {versions,check}=entry;
    if(check){
      const current=await lstat(join(root,relative),{bigint:true}).catch(()=>null);
      if(res.destroyed||res.writableEnded)return;
      if(!current||!current.isFile())return res.writeHead(404).end();
      // Even if a deployment is replaced in place, an old tag must never
      // return 304 for the new body. Use the uncached path until restart.
      if(!sameFile(check,current))return streamFile(root,relative,req,res,headers);
    }
    const coding=encoding(req.headers['accept-encoding'],versions);
    if(!coding)return res.writeHead(406,{'Vary':'Accept-Encoding'}).end();
    const {body,etag}=versions.get(coding);
    headers.Vary='Accept-Encoding';
    headers.ETag=etag;
    if(coding!=='identity')headers['Content-Encoding']=coding;
    if(req.headers['if-none-match']?.split(',').some(token=>{
      const tag=token.trim();
      return tag==='*'||tag===etag||tag==='W/'+etag;
    }))return res.writeHead(304,headers).end();
    res.writeHead(200,{...headers,'Content-Length':body.length});
    res.end(req.method==='HEAD'?undefined:body);
  };
}
