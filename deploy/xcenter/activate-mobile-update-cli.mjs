import assert from 'node:assert/strict';

import {
  lstat,
  readFile,
  realpath
} from 'node:fs/promises';

import {resolve} from 'node:path';

import {
  activateMobileCandidate
} from './activate-mobile-update.mjs';

const root=
  '/srv/xcenter/data/xcenter-id-mobile-updates';

const certificatePath=
  '/srv/xcenter/data/xcenter-id-mobile-trust/certificate.pem';

const expectedFingerprint=
  'c62a8aeea05f5e4961af7175c35271197cd3d381506bb49eab8e3af067322b30';

const [
  operation,
  source,
  revision,
  signingRevision,
  version,
  sourceRun,
  sourceAttempt,
  signingRun,
  signingAttempt
]=process.argv.slice(2);

assert.equal(process.argv.length,11);

assert.equal(
  operation,'--activate',
  'Explicit production activation required'
);

assert.equal(
  process.getuid?.(),0,
  'Production publication requires root'
);

assert.equal(
  await realpath(root),root
);

assert.equal(
  await realpath(certificatePath),
  certificatePath
);

const trust=await lstat(certificatePath);

assert.ok(
  trust.isFile()&&
  trust.uid===0&&
  !(trust.mode&0o022)&&
  trust.size<=64*1024
);

const candidate=resolve(source);

assert.ok(
  candidate.startsWith(
    '/srv/xcenter/data/.xcenter-id-mobile-candidates/'
  ),
  'Candidate must be in the trusted deployment staging tree'
);

const candidateInfo=await lstat(candidate);

assert.ok(
  candidateInfo.isDirectory()&&
  !candidateInfo.isSymbolicLink()&&
  candidateInfo.uid===0&&
  !(candidateInfo.mode&0o077)
);

const result=await activateMobileCandidate({
  source:candidate,
  root,
  trustedCertificate:
    await readFile(certificatePath),
  expectedFingerprint,
  expected:{
    revision,
    signingRevision,
    version,
    sourceRun,
    sourceAttempt,
    signingRun,
    signingAttempt
  }
});

console.log(JSON.stringify(result,null,2));
