import assert from 'node:assert/strict';

import {
  createPrivateKey,
  createPublicKey,
  createHash
} from 'node:crypto';

import {
  readFile,
  writeFile,
  mkdir,
  mkdtemp,
  rm
} from 'node:fs/promises';

import {join,resolve} from 'node:path';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  preparePackagedDashboard
} from './prepare-packaged-dashboard.mjs';

import {
  verifyDashboardResources
} from './verify-dashboard-build.mjs';

import {
  ciReleaseSequence
} from './web-bundle-ci-sequence.mjs';

import {
  dashboardApiProtocol
} from '../../services/api/desktop-bundle-routes.mjs';

import {isMainRelease} from '../../scripts/ci-release-context.mjs';

const repository=resolve(
  import.meta.dirname,'../..'
);

assert.equal(process.env.GITHUB_ACTIONS,'true');
const production=isMainRelease(process.env);
assert.ok(production||process.env.GITHUB_REF==='refs/heads/testing'&&
  ['push','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME));

const revision=process.env.GITHUB_SHA;

assert.match(revision,/^[a-f0-9]{40}$/);

const sequence=ciReleaseSequence(
  production?process.env.GITHUB_RUN_NUMBER:process.env.XID_PREVIEW_ORDER,
  process.env.GITHUB_RUN_ATTEMPT,
  production
);

const [source,destination]=process.argv.slice(2);

assert.ok(source&&destination);
assert.equal(process.argv.length,4);

const exportRoot=resolve(source);
const output=resolve(destination);

const version=JSON.parse(
  await readFile(
    join(repository,'apps/desktop/package.json'),
    'utf8'
  )
).version;

const dashboard=JSON.parse(
  await readFile(
    join(repository,'apps/dashboard/package.json'),
    'utf8'
  )
);

const native=JSON.parse(
  await readFile(
    join(repository,'apps/dashboard/app.json'),
    'utf8'
  )
).expo;

assert.equal(version,dashboard.version);
assert.equal(version,native.version);

assert.equal(
  (
    await readFile(
      join(exportRoot,'revision.txt'),
      'utf8'
    )
  ).trim(),
  revision
);

const publicBytes=await readFile(
  join(
    repository,
    'config/desktop-dashboard-signing-public.pem'
  )
);

const publicKey=createPublicKey(publicBytes);

assert.equal(publicKey.asymmetricKeyType,'ed25519');

const publicDer=publicKey.export({
  format:'der',
  type:'spki'
});

const fingerprint=createHash('sha256')
  .update(publicDer)
  .digest('hex');

assert.equal(
  fingerprint,
  'aec62495cb8fb36c23cb2136b7b505d7c88627d0bd229f3737912887b4da2f41'
);

assert.ok(
  process.env.XID_SIGNING_KEY,
  'Permanent dashboard signing secret is unavailable'
);

const privateBytes=Buffer.from(
  process.env.XID_SIGNING_KEY,
  'utf8'
);

delete process.env.XID_SIGNING_KEY;

let privateKey;

try{
  privateKey=createPrivateKey(privateBytes);
}finally{
  privateBytes.fill(0);
}

assert.equal(privateKey.asymmetricKeyType,'ed25519');

assert.ok(
  createPublicKey(privateKey).export({
    format:'der',
    type:'spki'
  }).equals(publicDer),
  'Signing secret does not match the permanent public identity'
);

process.umask(0o077);

const temporary=await mkdtemp(
  join(process.env.RUNNER_TEMP,'xid-production-signing-')
);

try{
  const publication=join(temporary,'publication');

  await mkdir(publication);

  const release=await publishWebBundle({
    root:publication,
    exportRoot,
    version,
    revision,
    compatibility:{
      desktopProtocol:1,
      apiProtocol:dashboardApiProtocol
    },
    privateKey,
    publicKey,
    requestedSequence:sequence
  });

  await mkdir(output);

  const resources=join(output,'release');

  await preparePackagedDashboard({
    releaseDirectory:release.directory,
    destination:resources,
    digest:release.digest,
    expectedVersion:version,
    publicKey
  });

  await verifyDashboardResources({
    root:resources,
    publicKey,
    digest:release.digest,
    version,
    revision
  });

  const receipt={
    digest:release.digest,
    version,
    revision,
    sequence,
    compatibility:release.manifest.compatibility,
    files:release.manifest.files.length,
    publicKeyFingerprint:fingerprint,
    workflowRun:process.env.GITHUB_RUN_ID,
    workflowAttempt:process.env.GITHUB_RUN_ATTEMPT
  };

  await writeFile(
    join(output,'public.pem'),
    publicBytes,
    {flag:'wx'}
  );

  await writeFile(
    join(output,'receipt.json'),
    JSON.stringify(receipt,null,2)+'\n',
    {flag:'wx'}
  );

  console.log(JSON.stringify(receipt,null,2));
  console.log('Permanent canonical dashboard signing passed.');
}finally{
  await rm(temporary,{
    recursive:true,
    force:true
  });
}
