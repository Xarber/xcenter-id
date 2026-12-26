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
  activateSignedWebBundle,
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

async function signedInputs(t){
  const producer=await fixture(t);
  const target=await fixture(t);
  const prior=await target.publish();
  const next=await producer.publish({version:'1.10.0',revision:'b'.repeat(40),requestedSequence:8});
  const options={
    root:target.root,exportRoot:producer.exportRoot,publicKey:keys.publicKey,
    version:next.manifest.version,revision:next.manifest.revision,
    sequence:next.manifest.sequence,compatibility:next.manifest.compatibility,
    digest:next.digest,previousDigest:prior.digest,
    manifestBytes:next.manifestBytes,signature:next.signature
  };
  return {producer,target,prior,next,options};
}

test('operator installs an existing signed export without signing or duplicating a release',async t=>{
  const {target,prior,next,options}=await signedInputs(t);
  const installed=await activateSignedWebBundle(options);
  assert.deepEqual(await target.current(),next.manifestBytes);
  assert.deepEqual(installed.signature,next.signature);
  assert.equal(installed.digest,next.digest);
  await activateSignedWebBundle(options);
  assert.equal((await readdir(join(target.root,'releases'))).length,2);

  // Simulate interruption between immutable publication and pointer replacement.
  await writeFile(join(target.root,'current','manifest.json'),prior.manifestBytes);
  await activateSignedWebBundle(options);
  assert.deepEqual(await target.current(),next.manifestBytes);
  await writeFile(join(installed.directory,'web','index.html'),'interrupted');
  await assert.rejects(activateSignedWebBundle(options),/integrity/);
});

test('operator rejects the wrong receipt, untrusted signatures, stale approvals and damaged files',async t=>{
  const {target,prior,options}=await signedInputs(t);
  for(const change of [
    {version:'9.0.0'},{revision:'c'.repeat(40)},{digest:'c'.repeat(64)},{sequence:7},
    {compatibility:{apiProtocol:2,desktopProtocol:1}},
    {publicKey:generateKeyPairSync('ed25519').publicKey},{signature:Buffer.alloc(64)},
    {previousDigest:'a'.repeat(64)},{previousDigest:null},{previousDigest:undefined},
    {signature:'not a buffer'},{manifestBytes:Buffer.alloc(4*1024*1024+1)}
  ])await assert.rejects(activateSignedWebBundle({...options,...change}));
  await writeFile(join(options.exportRoot,'assets','example.js'),'corrupt');
  await assert.rejects(activateSignedWebBundle(options),/integrity/);
  assert.deepEqual(await target.current(),prior.manifestBytes);
  assert.deepEqual(await readdir(join(options.root,'releases')),[prior.digest]);
});

test('a valid old signed export cannot move the feed backwards even with the current pointer',async t=>{
  const {target,next,options}=await signedInputs(t);
  await activateSignedWebBundle(options);
  const newRelease=await target.publish({version:next.manifest.version,revision:'c'.repeat(40)});
  await assert.rejects(activateSignedWebBundle({...options,previousDigest:newRelease.digest}),/monotonic/);
  assert.deepEqual(await target.current(),newRelease.manifestBytes);
});
