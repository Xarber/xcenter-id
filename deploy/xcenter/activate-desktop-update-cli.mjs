// SPDX-License-Identifier: AGPL-3.0-only
// Operator-only. Run under the appliance production lock after installer preflight.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createPublicKey} from 'node:crypto';
import {lstat,readFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {activateSignedWebBundle} from '../../apps/desktop/publish-web-bundle.mjs';
import {bundleLimits,sha256} from '../../apps/desktop/web-bundle.mjs';
import {desktopBundleTrust} from '../../apps/desktop/web-bundle-trust.mjs';
import {desktopDashboardProtocol} from '../../apps/desktop/web-bundle-packaged.mjs';
import {dashboardApiProtocol} from '../../services/api/desktop-bundle-routes.mjs';

const [operation,revision,run,attempt,matrixDigest,previousDigest]=process.argv.slice(2);
assert.equal(process.argv.length,8);
assert.equal(operation,'--activate');
assert.equal(process.getuid?.(),0);
assert.match(revision,/^[0-9a-f]{40}$/);
for(const value of [run,attempt])assert.match(value,/^[1-9][0-9]*$/);
for(const value of [matrixDigest,previousDigest])assert.match(value,/^[0-9a-f]{64}$/);

const data='/srv/xcenter/data';
const releases=join(data,'.xcenter-id-releases');
const target=join(releases,revision);
const proof=join(target,'proof');
const root=join(data,'xcenter-id-desktop-bundles');
const exportRoot=join(target,'stage','web');
async function trusted(file,limit){
  const info=await lstat(file);
  assert.equal(await realpath(file),file);
  assert.equal(info.uid,0);
  assert.equal(info.mode&0o022,0);
  if(limit===undefined){
    assert(info.isDirectory());
    return;
  }
  assert(info.isFile()&&info.nlink===1&&info.size>0&&info.size<=limit);
  const bytes=await readFile(file);
  assert.equal(info.size,bytes.length);
  return bytes;
}

for(const directory of [releases,target,proof,join(target,'stage'),exportRoot,
  root,join(root,'current'),join(root,'releases')]){
  await trusted(directory);
  assert.equal(execFileSync('findmnt',['-no','TARGET','--target',directory],{encoding:'utf8'}).trim(),data);
}
const matrixBytes=await trusted(join(proof,'candidate.json'),65536);
assert.equal(sha256(matrixBytes),matrixDigest,'Incorrect candidate approval');
const matrix=JSON.parse(matrixBytes);
assert.equal(matrix.state,'Built');
assert.equal(matrix.revision,revision);
assert.equal(matrix.workflowRun,run);
assert.equal(matrix.workflowAttempt,attempt);
assert.equal(Object.keys(matrix.assets).length,9);
const receipt=JSON.parse(await trusted(join(proof,'receipt.json'),65536));
assert.equal(receipt.workflowRun,run);
assert.equal(receipt.workflowAttempt,matrix.producerAttempts.dashboard);
assert.match(receipt.workflowAttempt,/^[1-9][0-9]*$/);
assert(Number(receipt.workflowAttempt)<=Number(attempt));
assert.equal(receipt.revision,revision);
assert.equal(receipt.version,matrix.version);
assert.equal(receipt.sequence,matrix.dashboardSequence);
assert.equal(receipt.digest,matrix.dashboardDigest);
assert.equal((await trusted(join(exportRoot,'revision.txt'),128)).toString().trim(),revision);
assert(desktopBundleTrust.enabled&&desktopBundleTrust.updatesEnabled);

// Go through the local TLS virtual host, including the operator's proxy configuration.
const live=execFileSync('curl',['--noproxy','*','--resolve','id.xcenter.it:443:127.0.0.1',
  '--silent','--show-error','--fail','--max-time','10','--max-filesize','128',
  'https://id.xcenter.it/revision.txt'],{encoding:'utf8'}).trim();
assert.equal(live,revision,'Web and API must be live before the desktop feed changes');

const published=await activateSignedWebBundle({
  root,exportRoot,publicKey:createPublicKey(desktopBundleTrust.publicKey),
  compatibility:{desktopProtocol:desktopDashboardProtocol,apiProtocol:dashboardApiProtocol},
  previousDigest,digest:matrix.dashboardDigest,revision,
  version:matrix.version,sequence:matrix.dashboardSequence,
  manifestBytes:await trusted(join(proof,'manifest.json'),bundleLimits.manifestBytes),
  signature:await trusted(join(proof,'manifest.sig'),64)
});
console.log(JSON.stringify({revision,run,attempt,previousDigest,digest:published.digest,
  sequence:published.manifest.sequence,version:published.manifest.version}));
