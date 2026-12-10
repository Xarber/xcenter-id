// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  unlink,
  symlink,
  readdir,
  rm
} from 'node:fs/promises';

import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {generateKeyPairSync} from 'node:crypto';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  inspectPackagedDashboard
} from './web-bundle-packaged.mjs';

import {
  preparePackagedDashboard
} from './prepare-packaged-dashboard.mjs';

const keys=generateKeyPairSync('ed25519');

const runtime={
  desktopProtocol:1,
  apiProtocol:1
};

async function fixture(t,compatibility=runtime){
  const root=await mkdtemp(
    join(tmpdir(),'xid-packaged-dashboard-')
  );

  t.after(()=>rm(root,{
    recursive:true,
    force:true
  }));

  const exportRoot=join(root,'export');
  const publication=join(root,'publication');

  await mkdir(exportRoot);
  await mkdir(publication);

  await mkdir(join(exportRoot,'assets'));

  await writeFile(
    join(exportRoot,'index.html'),
    '<html>Fixture dashboard</html>'
  );

  await writeFile(
    join(exportRoot,'assets','main.js'),
    'console.log("fixture")'
  );

  const release=await publishWebBundle({
    root:publication,
    exportRoot,
    version:'1.9.13',
    revision:'a'.repeat(40),
    compatibility,
    privateKey:keys.privateKey,
    publicKey:keys.publicKey
  });

  const destination=join(root,'packaged');

  function prepare(overrides={}){
    return preparePackagedDashboard({
      releaseDirectory:release.directory,
      destination,
      digest:release.digest,
      publicKey:keys.publicKey,
      expectedVersion:'1.9.13',
      ...overrides
    });
  }

  return {
    root,
    publication,
    release,
    destination,
    prepare
  };
}

test('packaged copy preserves the canonical signed release identity',async t=>{
  const {
    release,prepare,destination
  }=await fixture(t);

  const packaged=await prepare();

  assert.equal(packaged.source,'packaged');
  assert.equal(packaged.digest,release.digest);

  assert.deepEqual(
    packaged.manifest,
    release.manifest
  );

  assert.deepEqual(
    await readFile(
      join(destination,'manifest.json')
    ),
    release.manifestBytes
  );

  assert.deepEqual(
    await readFile(
      join(destination,'manifest.sig')
    ),
    release.signature
  );

  for(const entry of packaged.manifest.files){
    assert.deepEqual(
      await packaged.readAsset(entry.path),
      await readFile(
        join(
          release.directory,
          'web',
          ...entry.path.split('/')
        )
      )
    );
  }
});

test('different platform copies use exactly the same signed manifest',async t=>{
  const {root,prepare,publication}=await fixture(t);

  const copies=[];

  for(const platform of [
    'mac-arm64',
    'mac-x64',
    'windows-x64',
    'linux-x64'
  ]){
    copies.push(await prepare({
      destination:join(root,platform)
    }));
  }

  for(const copy of copies){
    assert.equal(copy.digest,copies[0].digest);

    assert.deepEqual(
      copy.signedManifest(),
      copies[0].signedManifest()
    );

    assert.equal(copy.manifest.sequence,1);
  }

  assert.equal(
    (await readdir(
      join(publication,'releases')
    )).length,
    1
  );
});

test('packaging refuses a different marketing version',async t=>{
  const {prepare}=await fixture(t);

  await assert.rejects(
    prepare({
      expectedVersion:'1.9.14'
    }),
    /version mismatch/
  );
});

test('packaging refuses a different canonical digest',async t=>{
  const {prepare}=await fixture(t);

  await assert.rejects(
    prepare({
      digest:'f'.repeat(64)
    }),
    /identity mismatch/
  );
});

test('packaging refuses an untrusted release signature',async t=>{
  const {prepare}=await fixture(t);

  const other=generateKeyPairSync('ed25519');

  await assert.rejects(
    prepare({
      publicKey:other.publicKey
    }),
    /signature verification failed/
  );
});

test('packaging refuses incompatible desktop protocol',async t=>{
  const {prepare}=await fixture(t,{
    desktopProtocol:2,
    apiProtocol:1
  });

  await assert.rejects(
    prepare(),
    /Unsupported desktop dashboard protocol/
  );
});

test('packaged candidate requires compatible backend when known',async t=>{
  const {
    prepare,destination
  }=await fixture(t);

  await prepare();

  await assert.rejects(
    inspectPackagedDashboard({
      root:destination,
      publicKey:keys.publicKey,
      runtime:{
        desktopProtocol:1,
        apiProtocol:2
      }
    }),
    /Incompatible packaged dashboard/
  );
});

test('corrupt canonical asset cannot enter package',async t=>{
  const {prepare,release}=await fixture(t);

  await writeFile(
    join(release.directory,'web','index.html'),
    'corrupt'
  );

  await assert.rejects(
    prepare(),
    /integrity|Unsafe packaged dashboard file/
  );
});

test('packaged assets are checked again on every read',async t=>{
  const {prepare}=await fixture(t);

  const candidate=await prepare();

  await writeFile(
    join(candidate.directory,'index.html'),
    'corrupt'
  );

  await assert.rejects(
    candidate.readAsset('index.html'),
    /integrity|Unsafe packaged dashboard file/
  );
});

test('unlisted files cannot enter or be read from packaged dashboard',async t=>{
  const {prepare,release,destination}=await fixture(t);

  await writeFile(
    join(release.directory,'web','private.json'),
    'fixture'
  );

  const candidate=await prepare();

  assert.deepEqual(
    (await readdir(
      join(destination,'web')
    )).sort(),
    ['assets','index.html']
  );

  for(const path of [
    'private.json',
    '../manifest.json',
    'assets/../index.html',
    '/etc/passwd'
  ]){
    await assert.rejects(
      candidate.readAsset(path),
      /Unlisted packaged dashboard asset/
    );
  }
});

test('signed identity buffers are not externally mutable',async t=>{
  const {prepare,release}=await fixture(t);

  const candidate=await prepare();

  const first=candidate.signedManifest();

  first.manifestBytes.fill(0);
  first.signature.fill(0);

  assert.deepEqual(
    candidate.signedManifest(),
    {
      manifestBytes:release.manifestBytes,
      signature:release.signature
    }
  );
});

test('package preparation never overwrites existing output',async t=>{
  const {prepare,destination}=await fixture(t);

  await prepare();

  const original=await readFile(
    join(destination,'manifest.json')
  );

  await assert.rejects(
    prepare(),
    /destination already exists/
  );

  assert.deepEqual(
    await readFile(
      join(destination,'manifest.json')
    ),
    original
  );
});

test('symlinked packaged assets are refused',async t=>{
  const {
    root,prepare,destination
  }=await fixture(t);

  await prepare();

  const file=join(
    destination,'web','index.html'
  );

  const external=join(root,'external.html');

  await writeFile(
    external,
    await readFile(file)
  );

  await unlink(file);

  try{
    await symlink(external,file,'file');
  }catch(error){
    if(process.platform==='win32'&&
       ['EPERM','EACCES'].includes(error.code)){
      t.skip('Windows symlink privilege unavailable');
      return;
    }

    throw error;
  }

  await assert.rejects(
    inspectPackagedDashboard({
      root:destination,
      publicKey:keys.publicKey
    }),
    /Unsafe packaged dashboard file/
  );
});
