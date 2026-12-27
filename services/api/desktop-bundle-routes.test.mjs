// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {createServer,request} from 'node:http';
import {once} from 'node:events';

import {
  createHash,
  generateKeyPairSync,
  sign
} from 'node:crypto';

import {
  mkdir,
  mkdtemp,
  writeFile,
  unlink,
  symlink,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {
  createDesktopBundleRoutes,
  desktopBundleNamespace,
  dashboardApiProtocol
} from './desktop-bundle-routes.mjs';

const namespace='/desktop-bundles';

function digest(bytes){
  return createHash('sha256')
    .update(bytes)
    .digest('hex');
}

async function fixture(t,{enabled=true}={}){
  const root=await mkdtemp(
    join(tmpdir(),'xid-release-routes-')
  );

  const keys=generateKeyPairSync('ed25519');

  const assets=new Map([
    ['index.html',Buffer.from('<html>Fixture</html>')],
    ['assets/@expo/test.js',Buffer.from('fixture')]
  ]);

  const manifestBytes=Buffer.from(JSON.stringify({
    format:2,
    version:'1.9.13',
    sequence:1,
    revision:'a'.repeat(40),
    compatibility:{
      desktopProtocol:1,
      apiProtocol:dashboardApiProtocol
    },
    files:[...assets].map(([path,bytes])=>({
      path,
      size:bytes.length,
      sha256:digest(bytes)
    }))
  }));

  const releaseDigest=digest(manifestBytes);

  const signature=sign(
    null,
    manifestBytes,
    keys.privateKey
  );

  const directory=join(
    root,'releases',releaseDigest
  );

  await mkdir(join(root,'current'),{
    recursive:true
  });

  await mkdir(
    join(directory,'web','assets','@expo'),
    {recursive:true}
  );

  await writeFile(
    join(root,'current','manifest.json'),
    manifestBytes
  );

  await writeFile(
    join(directory,'manifest.json'),
    manifestBytes
  );

  await writeFile(
    join(directory,'manifest.sig'),
    signature
  );

  for(const [path,bytes] of assets)
    await writeFile(
      join(directory,'web',path),
      bytes
    );

  const handler=createDesktopBundleRoutes({
    root:enabled?root:undefined
  });

  const server=createServer((req,res)=>{
    if(!desktopBundleNamespace(req.url))
      return res.writeHead(418).end('Other route');

    void handler(req,res).catch(()=>{
      res.destroy();
    });
  });

  server.listen(0,'127.0.0.1');

  await once(server,'listening');

  const port=server.address().port;

  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));

    await rm(root,{
      recursive:true,
      force:true
    });
  });

  function get(path,options={}){
    return fetch(
      'http://127.0.0.1:'+port+path,
      options
    );
  }

  // Node's raw HTTP client preserves request paths
  // that fetch would otherwise normalize.
  function raw(path){
    return new Promise((resolve,reject)=>{
      const req=request({
        host:'127.0.0.1',
        port,
        path
      },res=>{
        res.resume();
        res.on('end',()=>resolve(res.statusCode));
      });

      req.on('error',reject);
      req.end();
    });
  }

  return {
    root,
    get,
    raw,
    directory,
    manifestBytes,
    signature,
    assets,
    base:namespace+'/releases/'+releaseDigest
  };
}

test('backend compatibility is independent of release publication',async t=>{
  const {get}=await fixture(t,{enabled:false});

  const response=await get(
    namespace+'/compatibility.json'
  );

  assert.equal(response.status,200);
  assert.equal(
    response.headers.get('cache-control'),
    'no-store, no-transform'
  );

  assert.deepEqual(await response.json(),{
    format:1,
    apiProtocol:dashboardApiProtocol
  });

  assert.equal(
    (await get(
      namespace+'/current/manifest.json'
    )).status,
    404
  );
});

test('current manifest is returned byte-for-byte',async t=>{
  const {get,manifestBytes}=await fixture(t);

  const response=await get(
    namespace+'/current/manifest.json'
  );

  assert.equal(response.status,200);

  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    manifestBytes
  );

  assert.equal(
    response.headers.get('cache-control'),
    'no-store, no-transform'
  );
});

test('immutable signatures and encoded assets preserve exact bytes',async t=>{
  const {
    get,base,signature,assets
  }=await fixture(t);

  const detached=await get(
    base+'/manifest.sig'
  );

  assert.equal(detached.status,200);

  assert.deepEqual(
    Buffer.from(await detached.arrayBuffer()),
    signature
  );

  for(const [path,bytes] of assets){
    const encoded=path.split('/')
      .map(encodeURIComponent).join('/');

    const response=await get(
      base+'/web/'+encoded
    );

    assert.equal(response.status,200);

    assert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      bytes
    );

    assert.match(
      response.headers.get('cache-control'),
      /immutable/
    );

    assert.equal(
      response.headers.get('content-type'),
      'application/octet-stream'
    );

    assert.equal(
      response.headers.get('content-disposition'),
      'attachment'
    );

    assert.equal(
      response.headers.get('x-content-type-options'),
      'nosniff'
    );
  }
});

test('HEAD and unsupported methods are handled safely',async t=>{
  const {get,base,signature}=await fixture(t);

  const response=await get(
    base+'/manifest.sig',
    {method:'HEAD'}
  );

  assert.equal(response.status,200);

  assert.equal(
    response.headers.get('content-length'),
    String(signature.length)
  );

  assert.equal(
    (await response.arrayBuffer()).byteLength,
    0
  );

  const rejected=await get(
    namespace+'/compatibility.json',
    {method:'POST'}
  );

  assert.equal(rejected.status,405);
  assert.equal(
    rejected.headers.get('allow'),
    'GET, HEAD'
  );
});

test('update namespace cannot serve account routes or traversal paths',async t=>{
  const {raw,base}=await fixture(t);

  for(const path of [
    base+'/web/../manifest.json',
    base+'/web/assets/%2e%2e/index.html',
    base+'/web/assets/%2Ftest.js',
    base+'/web/assets/%5Ctest.js',
    base+'/web/index.html?query=1',
    base+'/web//index.html',
    base+'/web/account/me',
    base+'/web/private.json',
    base+'/web/%69ndex.html',
    base+'/manifest.json',
    namespace+'/current/private.json'
  ]){
    assert.equal(
      await raw(path),
      404,
      path
    );
  }

  assert.equal(await raw('/account/me'),418);
});

test('unlisted files cannot be retrieved from the release directory',async t=>{
  const {
    get,base,directory
  }=await fixture(t);

  await writeFile(
    join(directory,'web','assets','unlisted.js'),
    'private fixture'
  );

  assert.equal(
    (await get(
      base+'/web/assets/unlisted.js'
    )).status,
    404
  );
});

test('corrupted published assets are refused',async t=>{
  const {
    get,base,directory,assets
  }=await fixture(t);

  const bytes=Buffer.from(
    assets.get('index.html')
  );

  bytes[0]^=1;

  await writeFile(
    join(directory,'web','index.html'),
    bytes
  );

  assert.equal(
    (await get(
      base+'/web/index.html'
    )).status,
    404
  );
});

test('current pointer cannot reference incomplete publication',async t=>{
  const {
    get,root,manifestBytes
  }=await fixture(t);

  const altered=JSON.parse(
    manifestBytes.toString('utf8')
  );

  altered.sequence=2;

  await writeFile(
    join(root,'current','manifest.json'),
    JSON.stringify(altered)
  );

  assert.equal(
    (await get(
      namespace+'/current/manifest.json'
    )).status,
    404
  );
});

test('symlinked release assets are refused',async t=>{
  const {
    root,get,base,directory
  }=await fixture(t);

  const file=join(directory,'web','index.html');
  const outside=join(root,'outside.html');

  await writeFile(outside,'<html>Fixture</html>');
  await unlink(file);

  try{
    await symlink(outside,file,'file');
  }catch(error){
    if(process.platform==='win32'&&
       ['EPERM','EACCES'].includes(error.code)){
      t.skip('Windows symlink privilege unavailable');
      return;
    }
    throw error;
  }

  assert.equal(
    (await get(
      base+'/web/index.html'
    )).status,
    404
  );
});

test('public compatibility responses never set account cookies',async t=>{
  const {get}=await fixture(t);

  const response=await get(
    namespace+'/compatibility.json',
    {
      headers:{
        cookie:'fixture-session=example',
        authorization:'Bearer fixture'
      }
    }
  );

  assert.equal(response.status,200);
  assert.equal(
    response.headers.get('set-cookie'),
    null
  );

  assert.deepEqual(await response.json(),{
    format:1,
    apiProtocol:dashboardApiProtocol
  });
});

test('a desktop update burst preserves the manifest and per-client GET or HEAD response',async t=>{
  const {get,manifestBytes,signature,base}=await fixture(t);
  const responses=await Promise.all(Array.from({length:64},async(_,i)=>{
    const head=i%3===0;
    const result=await get(namespace+'/current/manifest.json',{method:head?'HEAD':'GET'});
    const bytes=Buffer.from(await result.arrayBuffer());
    if(result.ok){
      assert.deepEqual(bytes,head?Buffer.alloc(0):manifestBytes);
      assert.equal(Number(result.headers.get('content-length')),manifestBytes.length);
    }
    return result.status;
  }));
  assert.equal(responses.filter(status=>status===200).length,64);
  const downloads=await Promise.all(Array.from({length:48},async()=>{
    const result=await get(base+'/manifest.sig');
    const bytes=Buffer.from(await result.arrayBuffer());
    if(result.ok)assert.deepEqual(bytes,signature);
    return result.status;
  }));
  assert.equal(downloads.filter(status=>status===200).length,48);
});
