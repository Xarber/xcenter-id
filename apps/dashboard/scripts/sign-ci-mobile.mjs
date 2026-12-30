import assert from 'node:assert/strict';

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  X509Certificate
} from 'node:crypto';

import {
  readFile,
  writeFile,
  lstat,
  mkdir
} from 'node:fs/promises';

import {join,resolve} from 'node:path';

import {
  publishMobileUpdate
} from '../../../services/api/mobile-updates.mjs';

import {mobileRuntimeCoverage} from '../../../services/api/mobile-runtime-coverage.mjs';

import {isMainRelease} from '../../../scripts/ci-release-context.mjs';

assert.equal(
  process.env.GITHUB_ACTIONS,'true'
);

const production=isMainRelease(process.env);
assert.equal(production,process.env.XID_PRODUCTION_RELEASE_RUN==='1');
assert.ok(production||process.env.GITHUB_REF==='refs/heads/testing'&&
  process.env.GITHUB_EVENT_NAME==='workflow_dispatch');

const [
  incoming,
  verifiedFile,
  output
]=process.argv.slice(2);

assert.ok(output);

const root=resolve(incoming);

const verified=JSON.parse(
  await readFile(verifiedFile,'utf8')
);

const updateOnly=process.env.XID_MOBILE_UPDATE_ONLY==='true';
assert.equal(verified.updateOnlyReuseAuthorized,updateOnly);
assert.equal(
  updateOnly?verified.nativeSourceRevision:verified.revision,
  process.env.XID_NATIVE_SOURCE_REVISION
);
if(updateOnly){
  assert.ok(!production);
  assert.equal(verified.revision,process.env.GITHUB_SHA);
}

assert.match(
  verified.revision,/^[a-f0-9]{40}$/
);

assert.equal(
  verified.signingRevision,
  process.env.GITHUB_SHA
);

assert.equal(
  verified.nativeInputsVerified,true
);

assert.equal(
  verified.productionDeploymentAuthorized,false
);

assert.match(verified.sourceRun,/^[0-9]+$/);

assert.match(verified.sourceAttempt,/^[0-9]+$/);
if(production){
  assert.equal(verified.revision,process.env.GITHUB_SHA);
  assert.equal(verified.sourceRun,process.env.GITHUB_RUN_ID);
  assert.equal(verified.sourceAttempt,process.env.GITHUB_RUN_ATTEMPT);
}

const certificate=await readFile(
  new URL(
    '../certs/mobile-update-certificate.pem',
    import.meta.url
  )
);

const hash=bytes=>
  createHash('sha256')
    .update(bytes)
    .digest('hex');

assert.equal(
  hash(certificate),
  verified.certificateSha256
);

const cert=new X509Certificate(certificate);

const publicDer=cert.publicKey.export({
  format:'der',type:'spki'
});

assert.equal(
  hash(publicDer),
  'c62a8aeea05f5e4961af7175c35271197cd3d381506bb49eab8e3af067322b30'
);

assert.ok(
  process.env.XID_MOBILE_SIGNING_KEY,
  'Protected mobile signing secret is missing'
);

const privateBytes=Buffer.from(
  process.env.XID_MOBILE_SIGNING_KEY,
  'utf8'
);

delete process.env.XID_MOBILE_SIGNING_KEY;

try{
  const key=createPrivateKey(privateBytes);

  assert.deepEqual(
    createPublicKey(key).export({
      format:'der',type:'spki'
    }),
    publicDer
  );

  process.umask(0o077);

  await mkdir(output);

  const publication=join(
    output,'publication'
  );

  const releases=[];

  for(const {platform,runtimeVersion} of mobileRuntimeCoverage(verified)){
    const entry=verified.platforms[platform];

    assert.match(
      entry.runtimeVersion,/^[a-f0-9]{40,64}$/
    );

    const exportRoot=join(
      root,
      `xcenter-id-mobile-export-${platform}-${verified.revision}`,
      'mobile-export'
    );

    // Recheck export contents immediately before signing.

    let total=0;

    for(const file of entry.exportFiles){
      assert.ok(
        file.path.split('/').every(part=>
          /^[A-Za-z0-9._@-]+$/.test(part)&&
          part!=='.'&&part!=='..'
        )
      );

      const path=join(exportRoot,file.path);

      const info=await lstat(path);

      assert.ok(
        info.isFile()&&!info.isSymbolicLink()
      );

      assert.equal(info.size,file.size);

      assert.ok(info.size<=128*1024*1024);

      const bytes=await readFile(path);

      assert.equal(hash(bytes),file.sha256);

      total+=bytes.length;

      assert.ok(total<=512*1024*1024);
    }

    assert.equal(total,entry.exportBytes);

    const expoClient=JSON.parse(
      await readFile(
        join(exportRoot,'expo-client.json'),
        'utf8'
      )
    );

    delete expoClient._internal;

    assert.equal(
      expoClient.version,verified.version
    );

    assert.equal(
      expoClient.updates.url,
      'https://id.xcenter.it/mobile-updates/manifest'
    );

    assert.equal(
      expoClient.updates.codeSigningCertificate,
      undefined
    );

    assert.equal(
      expoClient.updates.codeSigningMetadata,
      undefined
    );

    // Put the human-readable notes inside the signed update. The client
    // must not need a third request to display an update before installing.
    const [notes]=JSON.parse(await readFile(
      new URL('../src/release-history.json',import.meta.url),'utf8'
    ));
    assert.equal(notes.version,verified.version);
    const features=notes.features.slice(0,3);
    if(features.length<3&&notes.fixes.length)
      features.push(['shield','Fixes & Improvements',notes.fixes[0]]);
    assert.ok(features.length&&features.every(row=>Array.isArray(row)&&row.length===3&&
      row.every(v=>typeof v==='string'&&v.trim()&&v.length<=500)));
    const release=await publishMobileUpdate({
      root:publication,
      exportRoot,
      platform,
      runtime:runtimeVersion,
      revision:verified.revision,
      certificate,
      privateKey:privateBytes,
      releaseFeatures:features,
      expoClient
    });

    assert.equal(release.rollback,false);

    releases.push(release);
  }

  await writeFile(
    join(output,'certificate.pem'),
    certificate,
    {flag:'wx'}
  );

  const receipt={
    ...verified,
    releases,
    signingRevision:process.env.GITHUB_SHA,
    signingRun:process.env.GITHUB_RUN_ID,
    signingAttempt:process.env.GITHUB_RUN_ATTEMPT,
    publicKeyFingerprint:hash(publicDer),
    productionDeploymentAuthorized:false
  };

  await writeFile(
    join(output,'signing-receipt.json'),
    JSON.stringify(receipt,null,2)+'\n',
    {flag:'wx'}
  );

  console.log({
    revision:receipt.revision,
    version:receipt.version,
    sourceRun:receipt.sourceRun,
    signingRun:receipt.signingRun,
    releases:receipt.releases,
    productionDeploymentAuthorized:false
  });

}finally{
  privateBytes.fill(0);
}
