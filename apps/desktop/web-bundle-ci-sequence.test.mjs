import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ciReleaseSequence
} from './web-bundle-ci-sequence.mjs';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  mkdir,
  mkdtemp,
  writeFile,
  rm
} from 'node:fs/promises';

import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {generateKeyPairSync} from 'node:crypto';
import {isMainRelease} from '../../scripts/ci-release-context.mjs';

test('workflow attempts have distinct release sequences',()=>{
  assert.equal(ciReleaseSequence('1','1'),1001);
  assert.equal(ciReleaseSequence('1','2'),1002);
  assert.equal(ciReleaseSequence('2','1'),2001);

  assert.ok(
    ciReleaseSequence('1','999')<
    ciReleaseSequence('2','1')
  );
});

test('invalid workflow sequences are refused',()=>{
  for(const [run,attempt] of [
    ['0','1'],
    ['1','0'],
    ['01','1'],
    ['1','1000'],
    ['1.5','1'],
    ['99999999999','1'],
    [undefined,'1']
  ]){
    assert.throws(
      ()=>ciReleaseSequence(run,attempt)
    );
  }
});

test('main signing requires the production workflow and uses its own sequence range',()=>{
  const context={
    GITHUB_ACTIONS:'true',
    GITHUB_REPOSITORY:'Xarber/xcenter-id',
    GITHUB_REF:'refs/heads/main',
    GITHUB_EVENT_NAME:'push',
    GITHUB_WORKFLOW_REF:'Xarber/xcenter-id/.github/workflows/production-release.yml@refs/heads/main',
  };
  assert.equal(isMainRelease(context),true);
  assert.equal(isMainRelease({...context,GITHUB_EVENT_NAME:'workflow_dispatch'}),true);
  assert.equal(isMainRelease({...context,GITHUB_EVENT_NAME:'pull_request'}),false);
  assert.equal(isMainRelease({...context,GITHUB_REF:'refs/heads/testing'}),false);
  assert.equal(isMainRelease({...context,GITHUB_WORKFLOW_REF:
    'Xarber/xcenter-id/.github/workflows/desktop-release.yml@refs/heads/main'}),false);
  assert.ok(ciReleaseSequence('99999','999')<ciReleaseSequence('1','1',true));
  assert.ok(ciReleaseSequence('1','2',true)<ciReleaseSequence('2','1',true));
  assert.throws(()=>ciReleaseSequence('100000','1'));
});

test('explicit publication sequences cannot reuse existing identities',async t=>{
  const base=await mkdtemp(
    join(tmpdir(),'xid-ci-sequence-')
  );

  t.after(()=>rm(base,{
    recursive:true,
    force:true
  }));

  const root=join(base,'publication');
  const exportRoot=join(base,'export');

  await mkdir(root);
  await mkdir(exportRoot);

  await writeFile(
    join(exportRoot,'index.html'),
    '<html>CI sequence fixture</html>'
  );

  const keys=generateKeyPairSync('ed25519');

  function publish(requestedSequence){
    return publishWebBundle({
      root,
      exportRoot,
      version:'1.9.13',
      revision:'a'.repeat(40),
      compatibility:{
        desktopProtocol:1,
        apiProtocol:1
      },
      ...keys,
      requestedSequence
    });
  }

  const first=await publish(1001);

  assert.equal(first.manifest.sequence,1001);

  await assert.rejects(
    publish(1001),
    /not monotonic/
  );

  await assert.rejects(
    publish(1000),
    /not monotonic/
  );

  const second=await publish(2001);

  assert.equal(second.manifest.sequence,2001);

  const automatic=await publish();

  assert.equal(automatic.manifest.sequence,2002);
});
