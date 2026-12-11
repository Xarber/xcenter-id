// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtemp,
  mkdir,
  writeFile,
  symlink,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';

import {
  compatibleBundle,
  validateBundleManifest,
  verifyBundleManifest,
  verifyBundleAsset
} from './web-bundle.mjs';

import {
  buildBundleManifest,
  signBundleManifest
} from './generate-web-bundle.mjs';

const keys=generateKeyPairSync('ed25519');

const metadata={
  version:'1.9.13',
  sequence:1,
  revision:'a'.repeat(40),
  compatibility:{
    desktopProtocol:1,
    apiProtocol:1
  }
};

async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),'xid-bundle-test-'));

  t.after(()=>rm(root,{recursive:true,force:true}));

  await mkdir(join(root,'assets'));
  await writeFile(join(root,'assets','example.js'),'example');
  await writeFile(join(root,'index.html'),'<html></html>');

  return root;
}

test('reproducible generation and deterministic signing',async t=>{
  const root=await fixture(t);

  const first=await buildBundleManifest(root,metadata);
  const second=await buildBundleManifest(root,metadata);

  assert.deepEqual(first,second);
  assert.deepEqual(first.files.map(f=>f.path),[
    'assets/example.js',
    'index.html'
  ]);

  const one=signBundleManifest(first,keys.privateKey);
  const two=signBundleManifest(second,keys.privateKey);

  assert.deepEqual(one,two);

  assert.deepEqual(
    verifyBundleManifest({
      ...one,
      publicKey:keys.publicKey
    }),
    first
  );
});

test('modified export bytes change manifest',async t=>{
  const root=await fixture(t);

  const first=await buildBundleManifest(root,metadata);

  await writeFile(join(root,'assets','example.js'),'changed');

  const second=await buildBundleManifest(root,metadata);

  assert.notEqual(
    first.files[0].sha256,
    second.files[0].sha256
  );

  assert.throws(
    ()=>verifyBundleAsset(
      first.files[0],
      Buffer.from('changed')
    ),
    /integrity/
  );
});

test('unexpected root files cannot enter release bundle',async t=>{
  const root=await fixture(t);

  await writeFile(join(root,'private.json'),'fixture');

  await assert.rejects(
    buildBundleManifest(root,metadata),
    /Unexpected export file/
  );
});

test('unexpected directories cannot enter release bundle',async t=>{
  const root=await fixture(t);

  await mkdir(join(root,'account'));

  await assert.rejects(
    buildBundleManifest(root,metadata),
    /Unexpected export directory/
  );
});

test('symlinked assets cannot enter release bundle',async t=>{
  const root=await fixture(t);

  try{
    await symlink(
      join(root,'index.html'),
      join(root,'assets','linked.html'),
      'file'
    );
  }catch(error){
    if(process.platform==='win32'&&
       ['EPERM','EACCES'].includes(error.code)){
      t.skip('Windows symlink privilege unavailable');
      return;
    }
    throw error;
  }

  await assert.rejects(
    buildBundleManifest(root,metadata),
    /Symlink/
  );
});

test('compatibility must match both protocol contracts',async t=>{
  const root=await fixture(t);
  const manifest=await buildBundleManifest(root,metadata);

  assert.equal(compatibleBundle(manifest,{
    desktopProtocol:1,apiProtocol:1
  }),true);

  for(const runtime of [
    {desktopProtocol:2,apiProtocol:1},
    {desktopProtocol:1,apiProtocol:2},
    {desktopProtocol:1},
    {desktopProtocol:'1',apiProtocol:1},
    null
  ])assert.equal(compatibleBundle(manifest,runtime),false);
});

test('newer incompatible bundle is not accepted',async t=>{
  const root=await fixture(t);

  const manifest=await buildBundleManifest(root,{
    ...metadata,
    version:'99.0.0',
    compatibility:{
      desktopProtocol:2,
      apiProtocol:2
    }
  });

  assert.equal(compatibleBundle(manifest,{
    desktopProtocol:1,
    apiProtocol:1
  }),false);
});

test('missing or malformed compatibility is rejected',async t=>{
  const root=await fixture(t);
  const manifest=await buildBundleManifest(root,metadata);

  for(const compatibility of [
    undefined,
    null,
    {},
    {desktopProtocol:0,apiProtocol:1},
    {desktopProtocol:1,apiProtocol:'1'},
    {desktopProtocol:1,apiProtocol:65536},
    {desktopProtocol:1,apiProtocol:1,extra:true}
  ]){
    assert.throws(
      ()=>validateBundleManifest({
        ...manifest,
        compatibility
      }),
      /invalid compatibility/
    );
  }
});

test('ambiguous cross-platform directory spelling is rejected',async t=>{
  const root=await fixture(t);
  const manifest=await buildBundleManifest(root,metadata);

  const files=[
    ...manifest.files,
    {...manifest.files[0],path:'assets/Folder/one.js'},
    {...manifest.files[0],path:'assets/folder/two.js'}
  ];

  assert.throws(
    ()=>validateBundleManifest({...manifest,files}),
    /inconsistent directory spelling/
  );
});

test('compatibility metadata is covered by the signature',async t=>{
  const root=await fixture(t);
  const manifest=await buildBundleManifest(root,metadata);

  const signed=signBundleManifest(manifest,keys.privateKey);

  const altered=Buffer.from(
    signed.manifestBytes.toString().replace(
      '"apiProtocol":1',
      '"apiProtocol":2'
    )
  );

  assert.throws(
    ()=>verifyBundleManifest({
      ...signed,
      manifestBytes:altered,
      publicKey:keys.publicKey
    }),
    /signature verification failed/
  );
});

test('independent revisions have distinct signed identities',async t=>{
  const root=await fixture(t);

  const first=await buildBundleManifest(root,{
    ...metadata,sequence:1
  });

  const second=await buildBundleManifest(root,{
    ...metadata,sequence:2
  });

  const one=signBundleManifest(first,keys.privateKey);
  const two=signBundleManifest(second,keys.privateKey);

  assert.equal(first.version,second.version);
  assert.deepEqual(first.files,second.files);
  assert.notDeepEqual(one.manifestBytes,two.manifestBytes);
  assert.notDeepEqual(one.signature,two.signature);

  assert.equal(
    verifyBundleManifest({
      ...two,publicKey:keys.publicKey
    }).sequence,
    2
  );
});
