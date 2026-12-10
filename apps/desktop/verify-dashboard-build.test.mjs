// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdir,
  mkdtemp,
  writeFile,
  symlink,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  verifyDashboardResources,
  readDashboardBuildInputs
} from './verify-dashboard-build.mjs';

const version='1.9.12';
const revision='a'.repeat(40);

async function fixture(t){
  const root=await mkdtemp(
    join(tmpdir(),'xid-installer-test-')
  );

  t.after(()=>rm(root,{
    recursive:true,
    force:true
  }));

  const exported=join(root,'export');
  const publication=join(root,'publication');

  await mkdir(exported);
  await mkdir(publication);

  await writeFile(
    join(exported,'index.html'),
    '<html>Canonical installer fixture</html>'
  );

  const keys=generateKeyPairSync('ed25519');

  const publicPath=join(root,'public.pem');

  await writeFile(
    publicPath,
    keys.publicKey.export({
      format:'pem',
      type:'spki'
    })
  );

  const release=await publishWebBundle({
    root:publication,
    exportRoot:exported,
    version,
    revision,

    compatibility:{
      desktopProtocol:1,
      apiProtocol:1
    },

    privateKey:keys.privateKey,
    publicKey:keys.publicKey
  });

  const env={
    XID_DASHBOARD_DIGEST:release.digest,
    XID_DASHBOARD_REVISION:revision,
    XID_DASHBOARD_PUBLIC_KEY_FILE:publicPath
  };

  const options={
    root:release.directory,
    publicKey:keys.publicKey,
    digest:release.digest,
    version,
    revision
  };

  return {
    root,
    keys,
    release,
    env,
    options,
    publicPath
  };
}

test('complete canonical installer resource verifies',async t=>{
  const f=await fixture(t);

  const verified=await verifyDashboardResources(
    f.options
  );

  assert.equal(
    verified.digest,
    f.release.digest
  );
});

test('unexpected unsigned installer files are refused',async t=>{
  const f=await fixture(t);

  await writeFile(
    join(f.release.directory,'unexpected.txt'),
    'Unsigned data'
  );

  await assert.rejects(
    verifyDashboardResources(f.options),
    /Unexpected installer resource/
  );
});

test('unexpected installer directories are refused',async t=>{
  const f=await fixture(t);

  await mkdir(
    join(f.release.directory,'unexpected')
  );

  await assert.rejects(
    verifyDashboardResources(f.options),
    /Unexpected resource directory/
  );
});

test('resource symlinks are refused',{
  skip:process.platform==='win32'
},async t=>{
  const f=await fixture(t);

  await symlink(
    f.publicPath,
    join(f.release.directory,'unexpected.pem')
  );

  await assert.rejects(
    verifyDashboardResources(f.options),
    /Unexpected resource symlink/
  );
});

test('installer source revision must match build revision',async t=>{
  const f=await fixture(t);

  await assert.rejects(
    verifyDashboardResources({
      ...f.options,
      revision:'b'.repeat(40)
    }),
    /source revision mismatch/
  );
});

test('corrupted installed assets cannot pass verification',async t=>{
  const f=await fixture(t);

  await writeFile(
    join(f.release.directory,'web','index.html'),
    'Corrupted fixture'
  );

  await assert.rejects(
    verifyDashboardResources(f.options)
  );
});

test('build refuses missing canonical input metadata',async()=>{
  await assert.rejects(
    readDashboardBuildInputs({
      version,
      env:{}
    }),
    /build inputs required/
  );
});

test('disposable preview key is accepted with disabled trust',async t=>{
  const f=await fixture(t);

  const result=await readDashboardBuildInputs({
    version,
    env:f.env,
    trust:{
      enabled:false,
      publicKey:null
    }
  });

  assert.equal(
    result.digest,
    f.release.digest
  );

  assert.equal(
    result.publicKey.asymmetricKeyType,
    'ed25519'
  );
});

test('production build key must match pinned runtime trust',async t=>{
  const f=await fixture(t);

  const unrelated=generateKeyPairSync('ed25519');

  await assert.rejects(
    readDashboardBuildInputs({
      version,
      env:f.env,
      trust:{
        enabled:true,

        publicKey:unrelated.publicKey.export({
          format:'pem',
          type:'spki'
        })
      }
    }),
    /differs from pinned trust key/
  );
});

test('build refuses private signing key input',async t=>{
  const f=await fixture(t);

  const privatePath=join(
    f.root,
    'private.pem'
  );

  await writeFile(
    privatePath,
    f.keys.privateKey.export({
      format:'pem',
      type:'pkcs8'
    }),
    {mode:0o600}
  );

  await assert.rejects(
    readDashboardBuildInputs({
      version,
      env:{
        ...f.env,
        XID_DASHBOARD_PUBLIC_KEY_FILE:privatePath
      }
    }),
    /public verification key only/
  );
});
