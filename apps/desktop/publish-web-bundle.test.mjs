// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  writeFile,
  unlink,
  symlink,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';

import {
  publishWebBundle,
  inspectPublishedRelease
} from './publish-web-bundle.mjs';

const keys=generateKeyPairSync('ed25519');

async function fixture(t){
  const base=await mkdtemp(
    join(tmpdir(),'xid-publication-test-')
  );

  t.after(()=>rm(base,{
    recursive:true,
    force:true
  }));

  const root=join(base,'publication');
  const exportRoot=join(base,'export');

  await mkdir(root);
  await mkdir(exportRoot);

  await mkdir(join(exportRoot,'assets'));

  await writeFile(
    join(exportRoot,'index.html'),
    '<html>Dashboard fixture</html>'
  );

  await writeFile(
    join(exportRoot,'assets','example.js'),
    'console.log("fixture")'
  );

  const options={
    root,
    exportRoot,
    version:'1.9.13',
    revision:'a'.repeat(40),
    compatibility:{
      desktopProtocol:1,
      apiProtocol:1
    },
    privateKey:keys.privateKey,
    publicKey:keys.publicKey
  };

  function publish(overrides={}){
    return publishWebBundle({
      ...options,...overrides
    });
  }

  function current(){
    return readFile(
      join(root,'current','manifest.json')
    );
  }

  return {
    base,
    root,
    exportRoot,
    publish,
    current
  };
}

test('complete signed release is published before its current pointer',async t=>{
  const {
    root,publish,current
  }=await fixture(t);

  const release=await publish();

  assert.equal(release.manifest.sequence,1);

  assert.deepEqual(
    await current(),
    release.manifestBytes
  );

  assert.deepEqual(
    await readdir(join(root,'releases')),
    [release.digest]
  );

  const inspected=await inspectPublishedRelease({
    directory:release.directory,
    digest:release.digest,
    publicKey:keys.publicKey
  });

  assert.deepEqual(
    inspected.manifest,
    release.manifest
  );
});

test('same-version publication allocates next sequence',async t=>{
  const {publish,current}=await fixture(t);

  const first=await publish();
  const second=await publish();

  assert.equal(first.manifest.sequence,1);
  assert.equal(second.manifest.sequence,2);

  assert.notEqual(first.digest,second.digest);

  assert.deepEqual(
    await current(),
    second.manifestBytes
  );

  assert.deepEqual(
    await readFile(
      join(first.directory,'manifest.json')
    ),
    first.manifestBytes
  );
});

test('new marketing version begins with sequence one',async t=>{
  const {publish}=await fixture(t);

  await publish();
  await publish();

  const next=await publish({
    version:'1.9.14'
  });

  assert.equal(next.manifest.version,'1.9.14');
  assert.equal(next.manifest.sequence,1);
});

test('publication refuses version downgrades',async t=>{
  const {publish,current}=await fixture(t);

  const latest=await publish({
    version:'1.9.14'
  });

  await assert.rejects(
    publish({version:'1.9.13'}),
    /Publication downgrade refused/
  );

  assert.deepEqual(
    await current(),
    latest.manifestBytes
  );
});

test('publication lock refuses simultaneous writers',async t=>{
  const {root,publish}=await fixture(t);

  const lock=join(root,'.publication-lock');

  await mkdir(lock);

  await assert.rejects(
    publish(),
    /publication is locked/
  );

  assert.deepEqual(
    await readdir(root),
    ['.publication-lock']
  );

  await rm(lock,{recursive:true});

  const release=await publish();

  assert.equal(release.manifest.sequence,1);
});

test('wrong signing key cannot publish or change the current pointer',async t=>{
  const {
    root,publish,current
  }=await fixture(t);

  const initial=await publish();

  const other=generateKeyPairSync('ed25519');

  await assert.rejects(
    publish({
      privateKey:other.privateKey
    }),
    /signature verification failed/
  );

  assert.deepEqual(
    await current(),
    initial.manifestBytes
  );

  assert.deepEqual(
    await readdir(join(root,'releases')),
    [initial.digest]
  );
});

test('invalid export never changes current publication',async t=>{
  const {
    root,exportRoot,publish,current
  }=await fixture(t);

  const initial=await publish();

  await writeFile(
    join(exportRoot,'private.json'),
    'fixture'
  );

  await assert.rejects(
    publish(),
    /Unexpected export file/
  );

  assert.deepEqual(
    await current(),
    initial.manifestBytes
  );

  assert.deepEqual(
    await readdir(join(root,'releases')),
    [initial.digest]
  );
});

test('sequence allocation survives interruption before pointer switch',async t=>{
  const {
    root,publish,current
  }=await fixture(t);

  const first=await publish();
  const second=await publish();

  // Simulate a complete immutable release having
  // been written without its current pointer switch.
  await writeFile(
    join(root,'current','manifest.json'),
    first.manifestBytes
  );

  const third=await publish();

  assert.equal(second.manifest.sequence,2);
  assert.equal(third.manifest.sequence,3);

  assert.deepEqual(
    await current(),
    third.manifestBytes
  );
});

test('missing current pointer cannot cause sequence reuse',async t=>{
  const {root,publish}=await fixture(t);

  await publish();

  await unlink(
    join(root,'current','manifest.json')
  );

  const next=await publish();

  assert.equal(next.manifest.sequence,2);
});

test('corrupted current pointer prevents publication',async t=>{
  const {root,publish,current}=await fixture(t);

  await publish();

  const damaged=Buffer.from('invalid pointer');

  await writeFile(
    join(root,'current','manifest.json'),
    damaged
  );

  await assert.rejects(
    publish(),
    /pointer is inconsistent/
  );

  assert.deepEqual(
    await current(),
    damaged
  );
});

test('published asset inspection detects later corruption',async t=>{
  const {publish}=await fixture(t);

  const release=await publish();

  await writeFile(
    join(release.directory,'web','index.html'),
    Buffer.from('corrupt')
  );

  await assert.rejects(
    inspectPublishedRelease({
      directory:release.directory,
      digest:release.digest,
      publicKey:keys.publicKey
    }),
    /integrity|Unsafe publication file/
  );
});

test('abandoned publication directories are preserved for review',async t=>{
  const {root,publish,current}=await fixture(t);

  const first=await publish();

  const abandoned=join(
    root,'releases','.staging-Ab12Cd'
  );

  await mkdir(abandoned);

  await assert.rejects(
    publish(),
    /Unexpected publication inventory entry/
  );

  assert.deepEqual(
    await readdir(abandoned),
    []
  );

  assert.deepEqual(
    await current(),
    first.manifestBytes
  );
});
