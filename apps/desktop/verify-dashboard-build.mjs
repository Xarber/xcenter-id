// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';

import {createPublicKey} from 'node:crypto';

import {
  lstat,
  readdir,
  readFile
} from 'node:fs/promises';

import {join} from 'node:path';

import {
  inspectPackagedDashboard
} from './web-bundle-packaged.mjs';

import {
  desktopBundleTrust
} from './web-bundle-trust.mjs';

export async function verifyDashboardResources({
  root,
  publicKey,
  digest,
  version,
  revision
}){
  assert.match(
    digest,
    /^[a-f0-9]{64}$/,
    'Expected canonical dashboard digest'
  );

  assert.match(
    revision,
    /^[a-f0-9]{40}$/,
    'Expected dashboard source revision'
  );

  const verified=await inspectPackagedDashboard({
    root,
    publicKey,
    expectedDigest:digest,
    expectedVersion:version
  });

  assert.equal(
    verified.manifest.revision,
    revision,
    'Dashboard source revision mismatch'
  );

  const expectedFiles=new Set([
    'manifest.json',
    'manifest.sig',
    ...verified.manifest.files.map(
      entry=>'web/'+entry.path
    )
  ]);

  const expectedDirectories=new Set();

  for(const file of expectedFiles){
    const parts=file.split('/');

    parts.pop();

    for(let i=1;i<=parts.length;i++)
      expectedDirectories.add(
        parts.slice(0,i).join('/')
      );
  }

  const remaining=new Set(expectedFiles);

  async function visit(directory,prefix=''){
    const names=await readdir(directory);

    for(const name of names){
      const relative=prefix
        ?prefix+'/'+name
        :name;

      const absolute=join(directory,name);

      const info=await lstat(absolute);

      assert.equal(
        info.isSymbolicLink(),
        false,
        'Unexpected resource symlink: '+relative
      );

      if(info.isDirectory()){
        assert.ok(
          expectedDirectories.has(relative),
          'Unexpected resource directory: '+relative
        );

        await visit(absolute,relative);

        continue;
      }

      assert.ok(
        info.isFile()&&remaining.delete(relative),
        'Unexpected installer resource: '+relative
      );
    }
  }

  await visit(root);

  assert.equal(
    remaining.size,
    0,
    'Missing canonical installer resources'
  );

  return verified;
}

export async function readDashboardBuildInputs({
  version,
  env=process.env,
  trust=desktopBundleTrust
}){
  const digest=env.XID_DASHBOARD_DIGEST;

  const revision=env.XID_DASHBOARD_REVISION;

  const keyFile=env.XID_DASHBOARD_PUBLIC_KEY_FILE;

  if(!digest||
     !/^[a-f0-9]{64}$/.test(digest)||
     !revision||
     !/^[a-f0-9]{40}$/.test(revision)||
     !keyFile)
    throw new Error(
      'Canonical signed dashboard build inputs required'
    );

  const info=await lstat(keyFile);

  if(!info.isFile()||
     info.isSymbolicLink()||
     info.size<1||
     info.size>16384)
    throw new Error(
      'Invalid dashboard public key file'
    );

  const bytes=await readFile(keyFile);

  if(bytes.length>16384||
     bytes.includes(Buffer.from('PRIVATE KEY'))||
     !bytes.toString('utf8').startsWith(
       '-----BEGIN PUBLIC KEY-----'
     ))
    throw new Error(
      'Build requires public verification key only'
    );

  const publicKey=createPublicKey(bytes);

  if(publicKey.asymmetricKeyType!=='ed25519')
    throw new Error(
      'Build requires Ed25519 public key'
    );

  // Preview builds currently use disposable keys.
  // Once production trust is configured, no alternate
  // build key may replace the pinned runtime key.
  if(trust.enabled||trust.publicKey!==null){
    if(typeof trust.publicKey!=='string'||
       !trust.publicKey)
      throw new Error(
        'Enabled dashboard trust requires pinned key'
      );

    const pinned=createPublicKey(
      trust.publicKey
    ).export({
      format:'der',
      type:'spki'
    });

    const supplied=publicKey.export({
      format:'der',
      type:'spki'
    });

    assert.ok(
      pinned.equals(supplied),
      'Build signing key differs from pinned trust key'
    );
  }

  return Object.freeze({
    digest,
    revision,
    version,
    publicKey
  });
}
