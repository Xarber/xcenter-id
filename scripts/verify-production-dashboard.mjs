import assert from 'node:assert/strict';
import {createPublicKey} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {verifyDashboardResources} from '../apps/desktop/verify-dashboard-build.mjs';
import {dashboardApiProtocol} from '../services/api/desktop-bundle-routes.mjs';

const [directory,metadataFile,matrixFile]=process.argv.slice(2);
const receipt=JSON.parse(await readFile(join(directory,'receipt.json'),'utf8'));
const run=JSON.parse(await readFile(metadataFile,'utf8'));
assert.equal(receipt.workflowRun,String(run.id));
const producers=process.env.XID_PRODUCER_ATTEMPTS
  ?JSON.parse(await readFile(process.env.XID_PRODUCER_ATTEMPTS,'utf8')):null;
const attempt=producers?producers.dashboard:String(run.run_attempt);
assert.match(attempt,/^[1-9][0-9]*$/);
assert.ok(Number(attempt)<=run.run_attempt);
assert.equal(receipt.workflowAttempt,attempt);
assert.equal(receipt.revision,run.head_sha);
assert.match(receipt.version,/^[0-9]+\.[0-9]+\.[0-9]+$/);

if(matrixFile){
  const matrix=JSON.parse(await readFile(matrixFile,'utf8'));
  if(producers){
    if(matrix.producerAttempts)assert.deepEqual(matrix.producerAttempts,producers);
    else assert.ok(Object.values(producers).every(value=>value===String(run.run_attempt)));
  }
  assert.equal(receipt.version,matrix.version);
  assert.equal(receipt.digest,matrix.dashboardDigest);
  assert.equal(receipt.sequence,matrix.dashboardSequence);
}

const publicKey=createPublicKey(await readFile(new URL('../config/desktop-dashboard-signing-public.pem',import.meta.url)));
const verified=await verifyDashboardResources({
  root:join(directory,'release'),publicKey,digest:receipt.digest,version:receipt.version,revision:receipt.revision,
});
assert.equal(verified.manifest.sequence,receipt.sequence);
assert.equal(verified.manifest.compatibility.apiProtocol,dashboardApiProtocol);
assert.ok(verified.manifest.files.some(file=>file.path==='index.html'));
assert.equal(
  (await readFile(join(directory,'release','web','revision.txt'),'utf8')).trim(),
  receipt.revision,
);
console.log(`Verified canonical web export ${receipt.version} at ${receipt.revision} (sequence ${receipt.sequence}).`);
