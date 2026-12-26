// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer,request} from 'node:http';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {createDashboardAssets} from './dashboard-assets.mjs';

const bytes=Buffer.from('console.log("dashboard")\n'.repeat(200));
const path='/_expo/static/app-b362.js';
async function fixture(t,options){
  const dir=mkdtempSync(join(tmpdir(),'xid-static-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const root=join(dir,'web');
  mkdirSync(join(root,'_expo/static'),{recursive:true});
  mkdirSync(join(root,'assets'));
  writeFileSync(join(root,path),bytes);
  writeFileSync(join(root,'index.html'),'index');
  writeFileSync(join(root,'assets/font.woff2'),'font');
  writeFileSync(join(root,'revision.txt'),'before');
  writeFileSync(join(dir,'secret.js'),bytes);
  symlinkSync(join(dir,'secret.js'),join(root,'assets/cache.js'));
  symlinkSync(dir,join(root,'_expo/linked'),'dir');
  const serve=createDashboardAssets(root,options);
  const server=createServer((req,res)=>serve(req,res,req.url)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  function get(path,encoding,method='GET',extra={}){
    const headers=encoding===undefined?extra:{...extra,'accept-encoding':encoding};
    return new Promise((ok,fail)=>{
      const req=request({hostname:'127.0.0.1',port:server.address().port,path,headers,method},async res=>{
        try{
          const body=[];
          for await(const chunk of res)body.push(chunk);
          ok({status:res.statusCode,headers:res.headers,body:Buffer.concat(body)});
        }catch(error){fail(error);}
      });
      req.on('error',fail).end();
    });
  }
  return {get,root};
}

test('reuses public asset variants, honors q values, HEAD and per-variant validators',async t=>{
  const {get}=await fixture(t);
  const tags=new Map();
  for(const [request,expected] of [
    [undefined,'identity'],['','identity'],['gzip','gzip'],['gzip, deflate, br','br'],
    ['br;q=0.25, gzip;q=0.9','gzip'],['GZip;q=0,br;q=0','identity'],
    ['BR; q=1.000, gzip;q=0.4','br'],['br;q=0, *;q=1','gzip'],
    ['identity;q=1,br;q=0.5','identity'],['gzip;q=1.1','identity'],['gzip,gzip;q=0','identity']
  ]){
    const {status,body,headers}=await get(path,request);
    assert.equal(status,200);
    assert.equal(headers['content-encoding']??'identity',expected);
    assert.equal(headers.vary,'Accept-Encoding');
    assert.match(headers['cache-control'],/public.*immutable/);
    assert.equal(Number(headers['content-length']),body.length);
    assert.deepEqual(expected==='br'?brotliDecompressSync(body):expected==='gzip'?gunzipSync(body):body,bytes);
    if(tags.has(expected))assert.equal(tags.get(expected),headers.etag);
    tags.set(expected,headers.etag);
  }
  assert.equal(new Set(tags.values()).size,3);
  const head=await get(path,'gzip','HEAD');
  assert.equal(head.status,200);
  assert.equal(head.body.length,0);
  assert.equal(head.headers.etag,tags.get('gzip'));
  const check=(tag)=>get(path,'br','GET',{'if-none-match':tag});
  for(const match of ['*',tags.get('br'),'"other", W/'+tags.get('br')]){
    const response=await check(match);
    assert.equal(response.status,304);
    assert.equal(response.headers.etag,tags.get('br'));
    assert.equal(response.body.length,0);
  }
  assert.equal((await check(tags.get('gzip'))).status,200);
  assert.equal((await get(path,'*;q=0')).status,406);
  assert.equal((await get(path,'identity;q=0,deflate')).status,406);
});

test('only public immutable paths use the cache and unavailable files fail closed',async t=>{
  const {get,root}=await fixture(t);
  for(const file of ['/','/signin','/contacts','/admin/users/test','/docs/sdk/files','/changelog/1.2.3']){
    const response=await get(file,'gzip');
    assert.equal(response.body.toString(),'index');
    assert.equal(response.headers['cache-control'],'no-cache');
    assert.equal(response.headers['content-encoding'],undefined);
  }
  assert.equal((await get('/revision.txt')).body.toString(),'before');
  writeFileSync(join(root,'revision.txt'),'after');
  assert.equal((await get('/revision.txt')).body.toString(),'after');
  for(const file of ['/assets/cache.js','/_expo/linked/secret.js','/_expo/../index.html','/_expo/static',
    '/assets/missing.svg','/private/secret.js','/account/inbox','/assets/%2e%2e/foo','/assets/./font.woff2']){
    assert.equal((await get(file,'br')).status,404,file);
  }
  assert.equal((await get(path,'br','POST')).status,404);
  assert.equal((await get('/assets/font.woff2')).headers['content-type'],'font/woff2');
});

test('overflow uses ordinary bounded file streaming and HEAD without a shared copy',async t=>{
  const {get}=await fixture(t,{budget:100});
  const data=await get(path,'gzip');
  assert.equal(data.headers['content-encoding'],undefined);
  assert.deepEqual(data.body,bytes);
  assert.equal((await get(path,'identity;q=0')).status,406);
  const result=await get(path,'gzip','HEAD');
  assert.equal(result.body.length,0);
  assert.equal(Number(result.headers['content-length']),bytes.length);
});
