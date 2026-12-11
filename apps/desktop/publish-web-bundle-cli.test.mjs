// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  chmod,
  stat,
  symlink,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';

import {
  inspectPublishedRelease
} from './publish-web-bundle.mjs';

const cli=fileURLToPath(
  new URL(
    './publish-web-bundle-cli.mjs',
    import.meta.url
  )
);

const skip=process.platform==='win32';

async function fixture(t){
  const root=await mkdtemp(
    join(tmpdir(),'xid-signing-test-')
  );

  t.after(()=>rm(root,{
    recursive:true,
    force:true
  }));

  const publication=join(root,'publication');
  const exported=join(root,'export');

  const privatePath=join(root,'private.pem');
  const publicPath=join(root,'public.pem');

  await mkdir(publication);
  await mkdir(exported);

  await writeFile(
    join(exported,'index.html'),
    '<html><body>Signed test fixture</body></html>'
  );

  const keys=generateKeyPairSync('ed25519');

  await writeFile(
    privatePath,
    keys.privateKey.export({
      format:'pem',
      type:'pkcs8'
    }),
    {mode:0o600}
  );

  await writeFile(
    publicPath,
    keys.publicKey.export({
      format:'pem',
      type:'spki'
    }),
    {mode:0o644}
  );

  function run(overrides={}){
    return spawnSync(
      process.execPath,
      [
        cli,
        overrides.publication??publication,
        overrides.exported??exported,
        overrides.version??'1.9.12',
        overrides.revision??'a'.repeat(40),
        overrides.apiProtocol??'1',
        overrides.privatePath??privatePath,
        overrides.publicPath??publicPath
      ],
      {
        encoding:'utf8',
        timeout:30000
      }
    );
  }

  return {
    root,
    publication,
    exported,
    privatePath,
    publicPath,
    keys,
    run
  };
}

test('CLI publishes an independently verified canonical release',{skip},async t=>{
  const f=await fixture(t);

  const result=f.run();

  assert.equal(
    result.status,
    0,
    result.stderr
  );

  const receipt=JSON.parse(result.stdout);

  assert.equal(receipt.version,'1.9.12');
  assert.equal(receipt.sequence,1);
  assert.equal(receipt.revision,'a'.repeat(40));
  assert.equal(receipt.files,1);

  const published=await inspectPublishedRelease({
    directory:join(
      f.publication,
      'releases',
      receipt.digest
    ),
    digest:receipt.digest,
    publicKey:f.keys.publicKey
  });

  const current=await readFile(
    join(f.publication,'current','manifest.json')
  );

  assert.ok(
    current.equals(published.manifestBytes)
  );

  const second=f.run();

  assert.equal(
    second.status,
    0,
    second.stderr
  );

  assert.equal(
    JSON.parse(second.stdout).sequence,
    2
  );

  assert.ok(
    !result.stdout.includes('PRIVATE KEY')
  );
});

test('mismatched signing keys cannot publish',{skip},async t=>{
  const f=await fixture(t);

  const unrelated=generateKeyPairSync('ed25519');

  await writeFile(
    f.publicPath,
    unrelated.publicKey.export({
      format:'pem',
      type:'spki'
    })
  );

  const result=f.run();

  assert.notEqual(result.status,0);
  assert.match(result.stderr,/does not match/);

  await assert.rejects(
    stat(join(f.publication,'current')),
    {code:'ENOENT'}
  );
});

test('overly broad private key permissions are refused',{skip},async t=>{
  const f=await fixture(t);

  await chmod(f.privatePath,0o644);

  const result=f.run();

  assert.notEqual(result.status,0);

  assert.match(
    result.stderr,
    /permissions are too broad/
  );
});

test('private keys cannot reside within public export or publication',{skip},async t=>{
  const f=await fixture(t);

  for(const parent of [
    f.exported,
    f.publication
  ]){
    const inside=join(parent,'private.pem');

    await writeFile(
      inside,
      await readFile(f.privatePath),
      {mode:0o600}
    );

    const result=f.run({
      privatePath:inside
    });

    assert.notEqual(result.status,0);

    assert.match(
      result.stderr,
      /outside release and export directories/
    );
  }
});

test('symlinked private signing keys are refused',{skip},async t=>{
  const f=await fixture(t);

  const alias=join(f.root,'alias.pem');

  await symlink(f.privatePath,alias);

  const result=f.run({
    privatePath:alias
  });

  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Unsafe signing key file/);
});

test('overlapping export and publication directories are refused',{skip},async t=>{
  const f=await fixture(t);

  const result=f.run({
    publication:f.exported
  });

  assert.notEqual(result.status,0);

  assert.match(
    result.stderr,
    /directories must be disjoint/
  );
});

test('invalid API protocol and source revision are refused',{skip},async t=>{
  const f=await fixture(t);

  for(const apiProtocol of ['0','65536','01']){
    const result=f.run({apiProtocol});

    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Invalid API protocol/);
  }

  const result=f.run({revision:'invalid'});

  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Invalid source revision/);
});

test('public release assets remain readable under restrictive signing umask',{skip},async t=>{
  const f=await fixture(t);

  const previous=process.umask(0o077);

  let result;

  try{
    result=f.run();
  }finally{
    process.umask(previous);
  }

  assert.equal(result.status,0,result.stderr);

  const receipt=JSON.parse(result.stdout);

  const release=join(
    f.publication,
    'releases',
    receipt.digest
  );

  for(const path of [
    release,
    join(release,'web'),
    join(f.publication,'releases'),
    join(f.publication,'current')
  ]){
    assert.equal(
      (await stat(path)).mode&0o777,
      0o755
    );
  }

  for(const path of [
    join(release,'manifest.json'),
    join(release,'manifest.sig'),
    join(release,'web','index.html'),
    join(f.publication,'current','manifest.json')
  ]){
    assert.equal(
      (await stat(path)).mode&0o777,
      0o644
    );
  }

  assert.equal(
    (await stat(f.privatePath)).mode&0o777,
    0o600
  );
});
