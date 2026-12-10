import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createHash,
  X509Certificate
} from 'node:crypto';

import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  lstat,
  realpath,
  rm,
  symlink
} from 'node:fs/promises';

import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

import {
  publishMobileUpdate
} from '../../services/api/mobile-updates.mjs';

import {
  stageMobileCandidate
} from './stage-mobile-update.mjs';

const hash=bytes=>
  createHash('sha256')
    .update(bytes)
    .digest('hex');

async function fixture(t){
  const root=await mkdtemp(
    join(await realpath(tmpdir()),'xid-mobile-import-')
  );

  t.after(()=>rm(root,{
    recursive:true,force:true
  }));

  const source=join(root,'candidate');
  const exported=join(root,'export');
  const destination=join(root,'verified');

  await mkdir(source);
  await mkdir(exported);

  execFileSync('openssl',[
    'req','-x509',
    '-newkey','rsa:2048',
    '-nodes','-days','1',
    '-subj','/CN=Disposable Mobile Import Test',
    '-keyout',join(root,'private.pem'),
    '-out',join(root,'certificate.pem')
  ],{stdio:'ignore'});

  const certificate=await readFile(
    join(root,'certificate.pem')
  );

  const privateKey=await readFile(
    join(root,'private.pem')
  );

  const cert=new X509Certificate(
    certificate
  );

  const fingerprint=hash(
    cert.publicKey.export({
      format:'der',type:'spki'
    })
  );

  const expected={
    revision:'a'.repeat(40),
    signingRevision:'b'.repeat(40),
    version:'1.9.13',
    sourceRun:'100',
    sourceAttempt:'1',
    signingRun:'200',
    signingAttempt:'1'
  };

  const runtimes={
    ios:'c'.repeat(40),
    android:'d'.repeat(40)
  };

  const shared=Buffer.from(
    'shared test asset'
  );

  await writeFile(
    join(exported,'shared'),shared
  );

  await writeFile(
    join(exported,'ios.hbc'),
    'test ios native bundle'
  );

  await writeFile(
    join(exported,'android.hbc'),
    'test android native bundle'
  );

  await writeFile(
    join(exported,'metadata.json'),
    JSON.stringify({
      fileMetadata:{
        ios:{
          bundle:'ios.hbc',
          assets:[{path:'shared',ext:'png'}]
        },
        android:{
          bundle:'android.hbc',
          assets:[{path:'shared',ext:'png'}]
        }
      }
    })
  );

  const releases=[];

  for(const platform of ['ios','android']){
    releases.push(
      await publishMobileUpdate({
        root:join(source,'publication'),
        exportRoot:exported,
        platform,
        runtime:runtimes[platform],
        revision:expected.revision,
        certificate,
        privateKey,
        expoClient:{
          version:expected.version,
          updates:{
            url:'https://id.xcenter.it/mobile-updates/manifest'
          }
        }
      })
    );
  }

  privateKey.fill(0);

  const receipt={
    format:1,
    ...expected,
    certificateSha256:hash(certificate),
    publicKeyFingerprint:fingerprint,
    nativeInputsVerified:true,
    productionDeploymentAuthorized:false,
    platforms:{
      ios:{runtimeVersion:runtimes.ios},
      android:{runtimeVersion:runtimes.android}
    },
    nativeRuntimeTargets:{
      'ios-device':{
        runtimeVersion:runtimes.ios
      },
      'android-apk':{
        runtimeVersion:runtimes.android
      }
    },
    releases
  };

  await writeFile(
    join(source,'certificate.pem'),
    certificate
  );

  await writeFile(
    join(source,'signing-receipt.json'),
    JSON.stringify(receipt)
  );

  const options={
    source,
    destination,
    trustedCertificate:certificate,
    expectedFingerprint:fingerprint,
    expected
  };

  const manifestPath=join(
    source,'publication','runtimes','ios',
    runtimes.ios,releases[0].id,
    'manifest.json'
  );

  const assetPath=join(
    source,'publication','assets',
    hash(shared)+'.png'
  );

  return {
    root,
    source,
    destination,
    receipt,
    options,
    manifestPath,
    assetPath
  };
}

test('public-key-only staging preserves exact signed bytes',async t=>{
  const f=await fixture(t);

  const result=await stageMobileCandidate(
    f.options
  );

  assert.equal(result.assets,3);
  assert.equal(result.releases.length,2);

  assert.equal(
    result.productionDeploymentAuthorized,
    false
  );

  const relative=f.manifestPath.slice(
    f.source.length+1
  );

  assert.deepEqual(
    await readFile(join(
      f.destination,relative
    )),
    await readFile(f.manifestPath)
  );

  assert.equal(
    (await lstat(f.destination)).mode&0o777,
    0o700
  );

  assert.deepEqual(
    JSON.parse(await readFile(
      join(
        f.destination,
        'staging-receipt.json'
      )
    )),
    result
  );

  await assert.rejects(
    stageMobileCandidate(f.options),
    /already exists/
  );
});

test('tampered manifest cannot enter verified staging',async t=>{
  const f=await fixture(t);

  const bytes=await readFile(f.manifestPath);

  await writeFile(
    f.manifestPath,
    Buffer.concat([bytes,Buffer.from(' ')])
  );

  await assert.rejects(
    stageMobileCandidate(f.options),
    /Invalid signed mobile manifest/
  );

  await assert.rejects(
    lstat(f.destination),{code:'ENOENT'}
  );
});

test('same-length asset corruption is rejected',async t=>{
  const f=await fixture(t);

  const bytes=await readFile(f.assetPath);

  bytes[0]^=1;

  await writeFile(f.assetPath,bytes);

  await assert.rejects(
    stageMobileCandidate(f.options),
    /Asset SHA-256 mismatch/
  );

  await assert.rejects(
    lstat(f.destination),{code:'ENOENT'}
  );
});

test('unexpected files cannot enter publication staging',async t=>{
  const f=await fixture(t);

  await writeFile(
    join(f.source,'unexpected.pem'),
    'test unexpected file'
  );

  await assert.rejects(
    stageMobileCandidate(f.options),
    /Unexpected or missing candidate files/
  );
});

test('candidate symlinks are refused',async t=>{
  const f=await fixture(t);

  await symlink(
    join(f.root,'certificate.pem'),
    join(f.source,'linked.pem')
  );

  await assert.rejects(
    stageMobileCandidate(f.options),
    /Symlink refused/
  );
});

test('wrong workflow attempt is refused',async t=>{
  const f=await fixture(t);

  await assert.rejects(
    stageMobileCandidate({
      ...f.options,
      expected:{
        ...f.options.expected,
        signingAttempt:'2'
      }
    }),
    /Candidate provenance mismatch/
  );
});

test('unexpected signing identity is refused',async t=>{
  const f=await fixture(t);

  await assert.rejects(
    stageMobileCandidate({
      ...f.options,
      expectedFingerprint:'0'.repeat(64)
    }),
    /Unexpected trusted signing identity/
  );
});

test('mismatched installed runtime is refused',async t=>{
  const f=await fixture(t);

  f.receipt.nativeRuntimeTargets[
    'ios-device'
  ].runtimeVersion='e'.repeat(40);

  await writeFile(
    join(f.source,'signing-receipt.json'),
    JSON.stringify(f.receipt)
  );

  await assert.rejects(
    stageMobileCandidate(f.options),
    /Installed native runtime mismatch/
  );

  await assert.rejects(
    lstat(f.destination),{code:'ENOENT'}
  );
});

test('noncanonical candidate root is refused',async t=>{
  const f=await fixture(t);

  const alias=join(f.root,'candidate-alias');

  await symlink(
    f.source,alias,'dir'
  );

  await assert.rejects(
    stageMobileCandidate({
      ...f.options,
      source:alias
    }),
    {code:'ERR_ASSERTION'}
  );

  await assert.rejects(
    lstat(f.destination),
    {code:'ENOENT'}
  );
});
