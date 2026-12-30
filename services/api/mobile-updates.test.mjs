import test from 'node:test';
import assert from 'node:assert/strict';

import {createServer} from 'node:http';

import {
  createHash,
  X509Certificate,
  verify
} from 'node:crypto';

import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm
} from 'node:fs/promises';

import {
  execFileSync
} from 'node:child_process';

import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {
  publishMobileUpdate,
  createMobileUpdateRoutes
} from './mobile-updates.mjs';

const runtime='a'.repeat(40);
const revision='b'.repeat(40);

const launch=Buffer.from('test native bundle');

const image=Buffer.from('test image bytes');

async function fixture(t){
  const root=await mkdtemp(
    join(tmpdir(),'xid-mobile-ota-')
  );

  t.after(()=>rm(root,{
    recursive:true,force:true
  }));

  const exported=join(root,'export');

  const publication=join(root,'publication');

  await mkdir(exported);
  await mkdir(publication);

  await writeFile(
    join(exported,'bundle.hbc'),launch
  );

  await writeFile(
    join(exported,'image'),image
  );

  await writeFile(
    join(exported,'metadata.json'),
    JSON.stringify({
      fileMetadata:{
        ios:{
          bundle:'bundle.hbc',
          assets:[{path:'image',ext:'png'}]
        },
        android:{
          bundle:'bundle.hbc',
          assets:[{path:'image',ext:'png'}]
        }
      }
    })
  );

  execFileSync('openssl',[
    'req','-x509',
    '-newkey','rsa:2048',
    '-nodes','-days','1',
    '-subj','/CN=OTA Test Only',
    '-keyout',join(root,'private.pem'),
    '-out',join(root,'certificate.pem')
  ],{stdio:'ignore'});

  const certificate=await readFile(
    join(root,'certificate.pem')
  );

  const privateKey=await readFile(
    join(root,'private.pem')
  );

  const options={
    root:publication,
    exportRoot:exported,
    platform:'ios',
    runtime,
    revision,
    certificate,
    privateKey,
    releaseFeatures:[['storage','Files','Read saved documents offline.']],
    expoClient:{
      version:'1.0.0',name:'X-Center ID Test'
    }
  };

  const published=await publishMobileUpdate(options);

  const handler=createMobileUpdateRoutes({
    root:publication,
    certificate
  });

  const server=createServer((req,res)=>{
    void handler(req,res);
  });

  await new Promise(resolve=>
    server.listen(0,'127.0.0.1',resolve)
  );

  t.after(()=>new Promise(resolve=>
    server.close(resolve)
  ));

  const base=
    'http://127.0.0.1:'+server.address().port;

  const headers={
    'expo-protocol-version':'1',
    'expo-platform':'ios',
    'expo-runtime-version':runtime,
    'expo-expect-signature':
      'sig, keyid="main", alg="rsa-v1_5-sha256"',
    accept:'application/expo+json'
  };

  const request=(path='/mobile-updates/manifest',
    overrides={},method='GET')=>
    fetch(base+path,{
      method,
      headers:{
        ...headers,...overrides
      }
    });

  return {
    root,exported,publication,
    certificate,privateKey,
    options,published,request
  };
}

test('signed manifest and all assets verify',async t=>{
  const f=await fixture(t);

  const response=await f.request();

  assert.equal(response.status,200);

  assert.equal(
    response.headers.get('expo-protocol-version'),
    '1'
  );

  assert.equal(
    response.headers.has('set-cookie'),
    false
  );

  const bytes=Buffer.from(
    await response.arrayBuffer()
  );

  const header=response.headers.get('expo-signature');

  const signature=Buffer.from(
    /sig="([^"]+)"/.exec(header)[1],
    'base64'
  );

  const key=new X509Certificate(
    f.certificate
  ).publicKey;

  assert.ok(
    verify(
      'RSA-SHA256',bytes,key,signature
    )
  );

  const manifest=JSON.parse(bytes);

  assert.deepEqual(manifest.extra.xcenterRelease,{
    version:'1.0.0',features:f.options.releaseFeatures,bytes:launch.length+image.length
  });
  assert.equal(manifest.id,f.published.id);
  assert.equal(manifest.runtimeVersion,runtime);

  for(const asset of [
    manifest.launchAsset,...manifest.assets
  ]){
    const result=await f.request(
      new URL(asset.url).pathname
    );

    assert.equal(result.status,200);

    const data=Buffer.from(
      await result.arrayBuffer()
    );

    assert.equal(
      createHash('sha256')
        .update(data)
        .digest('base64url'),
      asset.hash
    );
  }
});

test('multipart manifest response is signed',async t=>{
  const f=await fixture(t);

  const response=await f.request(
    undefined,{
      accept:'multipart/mixed'
    }
  );

  assert.equal(response.status,200);

  const contentType=response.headers.get(
    'content-type'
  );

  const boundary=contentType.split('boundary=')[1];

  const text=await response.text();

  assert.ok(text.startsWith('--'+boundary));

  const separator=text.indexOf('\r\n\r\n');

  const signature=Buffer.from(
    /sig="([^"]+)"/.exec(
      text.slice(0,separator)
    )[1],
    'base64'
  );

  const manifest=text.slice(
    separator+4,
    text.lastIndexOf('\r\n--'+boundary+'--')
  );

  assert.ok(
    verify(
      'RSA-SHA256',
      Buffer.from(manifest),
      new X509Certificate(
        f.certificate
      ).publicKey,
      signature
    )
  );
});

test('the stable feed does not answer other channels even for the same runtime',async t=>{
  const f=await fixture(t);
  for(const channel of ['beta','testing','stable, beta']){
    const response=await f.request(undefined,{'expo-channel-name':channel});
    assert.equal(response.status,204);
    assert.match(response.headers.get('vary'),/Expo-Channel-Name/i);
  }
  assert.equal((await f.request(undefined,{'expo-channel-name':'stable'})).status,200);
  assert.equal((await f.request()).status,200);
});

test('incompatible runtime receives no update',async t=>{
  const f=await fixture(t);

  const response=await f.request(
    undefined,{
      'expo-runtime-version':'c'.repeat(40)
    }
  );

  assert.equal(response.status,204);
});

test('iOS update cannot be offered to Android',async t=>{
  const f=await fixture(t);

  assert.equal(
    (await f.request(
      undefined,{'expo-platform':'android'}
    )).status,
    204
  );
});

test('already current update needs no download',async t=>{
  const f=await fixture(t);

  assert.equal(
    (await f.request(
      undefined,{
        'expo-current-update-id':f.published.id
      }
    )).status,
    204
  );
});

test('invalid methods and unsupported protocol fail',async t=>{
  const f=await fixture(t);

  assert.equal(
    (await f.request(
      undefined,{},'POST'
    )).status,
    405
  );

  assert.equal(
    (await f.request(
      undefined,{
        'expo-protocol-version':'99'
      }
    )).status,
    406
  );
});

test('tampered manifest is never served',async t=>{
  const f=await fixture(t);

  const path=join(
    f.publication,'runtimes','ios',
    runtime,f.published.id,'manifest.json'
  );

  const content=await readFile(path);

  await writeFile(
    path,Buffer.concat([content,Buffer.from(' ')])
  );

  assert.equal(
    (await f.request()).status,
    503
  );
});

test('unsafe export asset paths are rejected',async t=>{
  const f=await fixture(t);

  await writeFile(
    join(f.exported,'metadata.json'),
    JSON.stringify({
      fileMetadata:{
        ios:{
          bundle:'../private.pem',
          assets:[]
        }
      }
    })
  );

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt:new Date(
        Date.parse(f.published.createdAt)+1000
      ).toISOString()
    }),
    /Unsafe update file path/
  );

  assert.equal(
    (await f.request()).status,
    200
  );
});

test('older publication cannot replace current',async t=>{
  const f=await fixture(t);

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt:'2020-01-01T00:00:00.000Z'
    }),
    /timestamp must advance/
  );

  assert.equal(
    (await f.request()).status,
    200
  );
});

test('second update preserves old immutable assets',async t=>{
  const f=await fixture(t);

  const old=await (
    await f.request()
  ).json();

  await writeFile(
    join(f.exported,'bundle.hbc'),
    'new native bundle'
  );

  const updated=await publishMobileUpdate({
    ...f.options,
    createdAt:new Date(
      Date.parse(f.published.createdAt)+1000
    ).toISOString()
  });

  assert.notEqual(updated.id,f.published.id);

  const current=await (
    await f.request()
  ).json();

  assert.equal(current.id,updated.id);

  const original=await f.request(
    new URL(old.launchAsset.url).pathname
  );

  assert.deepEqual(
    Buffer.from(await original.arrayBuffer()),
    launch
  );
});

test('missing pointer cannot permit older publication',async t=>{
  const f=await fixture(t);

  await rm(join(
    f.publication,'runtimes','ios',
    runtime,'current'
  ));

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt:'2020-01-01T00:00:00.000Z'
    }),
    /timestamp must advance/
  );
});

test('corrupted historical signature blocks publication',async t=>{
  const f=await fixture(t);

  await writeFile(
    join(
      f.publication,'runtimes','ios',
      runtime,f.published.id,'manifest.sig'
    ),
    Buffer.alloc(256)
  );

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt:new Date(
        Date.parse(f.published.createdAt)+1000
      ).toISOString()
    }),
    /Invalid historical release signature/
  );
});

test('immutable asset corruption cannot be overwritten',async t=>{
  const f=await fixture(t);

  const manifest=await (
    await f.request()
  ).json();

  const filename=manifest.launchAsset.url
    .split('/').at(-1);

  const path=join(
    f.publication,'assets',filename
  );

  const corrupted=Buffer.from(
    'corrupted existing asset'
  );

  await writeFile(path,corrupted);

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt:new Date(
        Date.parse(f.published.createdAt)+1000
      ).toISOString()
    }),
    /Immutable update asset conflict/
  );

  assert.deepEqual(
    await readFile(path),corrupted
  );

  assert.equal(
    (await (await f.request()).json()).id,
    f.published.id
  );
});

test('restrictive signing umask preserves public readability',async t=>{
  const {stat}=await import('node:fs/promises');

  const previous=process.umask(0o077);

  let f;

  try{
    f=await fixture(t);
  }finally{
    process.umask(previous);
  }

  const root=join(
    f.publication,'runtimes','ios',runtime
  );

  for(const directory of [
    f.publication,
    join(f.publication,'assets'),
    join(f.publication,'runtimes'),
    join(f.publication,'runtimes','ios'),
    root,
    join(root,f.published.id)
  ]){
    assert.equal(
      (await stat(directory)).mode&0o777,
      0o755,
      directory
    );
  }

  for(const path of [
    join(root,'current'),
    join(root,f.published.id,'manifest.json'),
    join(root,f.published.id,'manifest.sig')
  ]){
    assert.equal(
      (await stat(path)).mode&0o777,
      0o644,
      path
    );
  }

  const manifest=await (
    await f.request()
  ).json();

  for(const asset of [
    manifest.launchAsset,...manifest.assets
  ]){
    const filename=asset.url.split('/').at(-1);

    assert.equal(
      (await stat(join(
        f.publication,'assets',filename
      ))).mode&0o777,
      0o644
    );
  }
});

test('unactivated finalized release preserves high water',async t=>{
  const f=await fixture(t);

  await publishMobileUpdate({
    ...f.options,
    createdAt:new Date(
      Date.parse(f.published.createdAt)+2000
    ).toISOString()
  });

  await writeFile(
    join(
      f.publication,'runtimes','ios',
      runtime,'current'
    ),
    f.published.id+'\n'
  );

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt:new Date(
        Date.parse(f.published.createdAt)+1000
      ).toISOString()
    }),
    /timestamp must advance/
  );
});

test('signed rollback preserves runtime scope and history',async t=>{
  const f=await fixture(t);

  const embedded='11111111-1111-4111-8111-111111111111';

  const createdAt=new Date(
    Date.parse(f.published.createdAt)+1000
  ).toISOString();

  const rollback=await publishMobileUpdate({
    ...f.options,
    exportRoot:undefined,
    rollbackToEmbedded:true,
    createdAt
  });

  assert.equal(rollback.rollback,true);
  assert.equal(rollback.assets,0);
  assert.equal(rollback.bytes,0);

  const response=await f.request(
    undefined,{
      accept:'multipart/mixed',
      'expo-current-update-id':f.published.id,
      'expo-embedded-update-id':embedded
    }
  );

  assert.equal(response.status,200);

  const boundary=response.headers.get(
    'content-type'
  ).split('boundary=')[1];

  const text=await response.text();

  const separator=text.indexOf('\r\n\r\n');

  const headers=text.slice(0,separator);

  assert.ok(headers.includes('name="directive"'));

  const bytes=Buffer.from(
    text.slice(
      separator+4,
      text.lastIndexOf(
        '\r\n--'+boundary+'--'
      )
    )
  );

  const signature=Buffer.from(
    /sig="([^"]+)"/.exec(headers)[1],
    'base64'
  );

  assert.ok(
    verify(
      'RSA-SHA256',bytes,
      new X509Certificate(
        f.certificate
      ).publicKey,
      signature
    )
  );

  const directive=JSON.parse(bytes);

  assert.equal(
    directive.type,
    'rollBackToEmbedded'
  );

  assert.equal(
    directive.parameters.commitTime,
    createdAt
  );

  assert.deepEqual(
    directive.extra.xcenterPublication,
    {
      id:rollback.id,
      platform:'ios',
      runtimeVersion:runtime,
      revision
    }
  );

  assert.equal(
    (await f.request(
      undefined,{
        accept:'multipart/mixed',
        'expo-current-update-id':embedded,
        'expo-embedded-update-id':embedded
      }
    )).status,
    204
  );

  assert.equal(
    (await f.request(
      undefined,{accept:'multipart/mixed'}
    )).status,
    400
  );

  assert.equal(
    (await f.request()).status,
    406
  );

  assert.equal(
    (await f.request(
      undefined,{
        accept:'multipart/mixed',
        'expo-platform':'android',
        'expo-embedded-update-id':embedded
      }
    )).status,
    204
  );

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      createdAt
    }),
    /timestamp must advance/
  );

  const restored=await publishMobileUpdate({
    ...f.options,
    createdAt:new Date(
      Date.parse(createdAt)+1000
    ).toISOString()
  });

  assert.equal(restored.rollback,false);

  assert.equal(
    (await (await f.request()).json()).id,
    restored.id
  );
});

test('tampered rollback is refused',async t=>{
  const f=await fixture(t);

  const rollback=await publishMobileUpdate({
    ...f.options,
    rollbackToEmbedded:true,
    createdAt:new Date(
      Date.parse(f.published.createdAt)+1000
    ).toISOString()
  });

  const path=join(
    f.publication,'runtimes','ios',
    runtime,rollback.id,'manifest.json'
  );

  await writeFile(
    path,
    Buffer.concat([
      await readFile(path),
      Buffer.from(' ')
    ])
  );

  assert.equal(
    (await f.request(
      undefined,{
        accept:'multipart/mixed',
        'expo-embedded-update-id':
          '11111111-1111-4111-8111-111111111111'
      }
    )).status,
    503
  );
});

test('rollback requires an existing publication',async t=>{
  const f=await fixture(t);

  await assert.rejects(
    publishMobileUpdate({
      ...f.options,
      platform:'android',
      rollbackToEmbedded:true
    }),
    /no publication/
  );
});

test('corrupted mobile assets are refused before delivery',async t=>{
  const f=await fixture(t);

  const manifest=await (
    await f.request()
  ).json();

  const path=new URL(
    manifest.launchAsset.url
  ).pathname;

  const name=path.split('/').at(-1);

  const stored=join(
    f.publication,'assets',name
  );

  const original=await readFile(stored);

  const corrupted=Buffer.from(original);

  corrupted[0]^=1;

  // Same-size corruption must also be detected.
  await writeFile(stored,corrupted);

  for(const method of ['GET','HEAD']){
    const response=await f.request(
      path,{},method
    );

    assert.equal(response.status,503);

    assert.equal(
      response.headers.get('retry-after'),
      '1'
    );

    assert.ok(
      !response.headers.get('cache-control')
        ?.includes('immutable')
    );
  }

  await writeFile(stored,original);

  const recovered=await f.request(path);

  assert.equal(recovered.status,200);

  assert.deepEqual(
    Buffer.from(await recovered.arrayBuffer()),
    original
  );
});

test('missing mobile asset returns not found',async t=>{
  const f=await fixture(t);

  const manifest=await (
    await f.request()
  ).json();

  const path=new URL(
    manifest.launchAsset.url
  ).pathname;

  await rm(join(
    f.publication,'assets',
    path.split('/').at(-1)
  ));

  const response=await f.request(path);

  assert.equal(response.status,404);
});

test('verified HEAD preserves exact mobile asset metadata',async t=>{
  const f=await fixture(t);

  const manifest=await (
    await f.request()
  ).json();

  const path=new URL(
    manifest.launchAsset.url
  ).pathname;

  const head=await f.request(path,{},'HEAD');

  assert.equal(head.status,200);

  assert.equal(
    Number(head.headers.get('content-length')),
    launch.length
  );

  assert.equal(
    (await head.arrayBuffer()).byteLength,
    0
  );

  const get=await f.request(path);

  assert.equal(get.status,200);

  assert.deepEqual(
    Buffer.from(await get.arrayBuffer()),
    launch
  );
});

test('simultaneous app launches share verification and preserve each runtime, current ID and response format',async t=>{
  const {request}=await fixture(t);
  const current=await (await request()).json();
  const results=await Promise.all(Array.from({length:64},async(_,i)=>{
    const kind=i%5;
    const response=await request(undefined,[
      {'expo-current-update-id':current.id},
      {'expo-channel-name':'other'},
      {'expo-platform':'android'},
      {accept:'multipart/mixed'},
      {accept:'application/expo+json'}
    ][kind]);
    const text=await response.text();
    if(response.status===503)return false;
    assert.equal(response.status,kind<3?204:200);
    if(kind<3)assert.equal(text,'');
    if(kind===3){
      assert.match(response.headers.get('content-type'),/^multipart\/mixed/);
      assert.ok(text.includes(current.id));
      assert.match(text,/expo-signature: /);
    }
    if(kind===4){
      assert.ok(response.headers.get('expo-signature'));
      assert.deepEqual(JSON.parse(text),current);
    }
    return true;
  }));
  assert.equal(results.filter(Boolean).length,64);
});
