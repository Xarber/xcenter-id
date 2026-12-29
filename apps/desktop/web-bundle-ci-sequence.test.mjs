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
import {previewOrder} from '../../scripts/desktop-preview-order.mjs';
import {evaluateHostedBundle} from './web-bundle-selection.mjs';

const preview='.github/workflows/desktop-preview.yml';
const direct='.github/workflows/desktop-release.yml';
function dispatch(path,run_number,id,second){
  return {
    path,run_number,id,head_sha:'a'.repeat(40),head_branch:'testing',
    event:'workflow_dispatch',created_at:'2026-12-28T22:33:'+second+'Z'
  };
}
function replay(run,others,attempt='1',overrides={}){
  const repo='example/identity';
  const env={
    GITHUB_EVENT_NAME:run.event,GITHUB_REF:'refs/heads/testing',GITHUB_REPOSITORY:repo,
    GITHUB_WORKFLOW_REF:repo+'/'+run.path+'@refs/heads/testing',
    GITHUB_RUN_NUMBER:String(run.run_number),GITHUB_RUN_ID:String(run.id),
    GITHUB_SHA:run.head_sha,...overrides
  };
  const order=previewOrder(env,path=>{
    if(path==='repos/'+repo+'/actions/runs/'+run.id)return run;
    const url=new URL(path,'https://api.github.com');
    assert.equal(url.pathname,'/repos/'+repo+'/actions/workflows/'+
      (run.path===direct?'desktop-preview.yml':'desktop-release.yml')+'/runs');
    assert.equal(url.searchParams.get('created'),'<='+run.created_at);
    return {workflow_runs:others};
  });
  return ciReleaseSequence(order,attempt);
}

test('a later web-only preview can update the same version of a desktop preview',()=>{
  const previous=dispatch(direct,18,40,30);
  const packaged=dispatch(preview,42,41,31);
  const dashboard=dispatch(direct,19,42,32);
  const newer=dispatch(direct,20,43,33);
  const next=dispatch(preview,43,44,34);
  assert.equal(replay(packaged,[previous]),60001);
  assert.equal(replay(dashboard,[packaged]),61001);
  assert.equal(replay(newer,[packaged]),62001);
  assert.equal(replay(next,[previous,newer,dashboard]),63001);
  assert.ok(replay(packaged,[previous],'999')<replay(dashboard,[packaged]));
  const runtime={desktopProtocol:1,apiProtocol:1};
  const candidate=(source,sequence,hex)=>({source,digest:hex.repeat(64),
    manifest:{version:'1.17.0',sequence,compatibility:runtime}});
  const local=candidate('packaged',42001,'a');
  const offer=sequence=>evaluateHostedBundle({runtime,local,hosted:candidate('hosted',sequence,'b')});
  assert.equal(offer(20001).reason,'local-newer');
  assert.equal(offer(replay(newer,[packaged])).action,'download');
  assert.equal(offer(replay(newer,[packaged])).reason,'hosted-newer');
});

test('simultaneous preview dispatches break ties by ID, never by job completion',()=>{
  const a=dispatch(preview,42,56,30);
  const b=dispatch(direct,19,57,30);
  assert.equal(replay(a,[b,dispatch(direct,18,51,29)]),60001);
  assert.equal(replay(b,[a]),61001);
  assert.ok(replay(b,[a])<ciReleaseSequence('1','1',true));
});

test('missing, future and unrelated run metadata cannot assign preview order',()=>{
  const a=dispatch(preview,42,56,30),b=dispatch(direct,19,50,29);
  for(const rows of [[],[{...a}],[{...b,id:0}],[{...b,run_number:-1}],
    [dispatch(direct,20,58,31)],[{...b,created_at:'invalid'}]])assert.throws(()=>replay(a,rows));
  for(const env of [{GITHUB_REF:'refs/heads/main'},{GITHUB_EVENT_NAME:'pull_request'},
    {GITHUB_RUN_NUMBER:'75'},{GITHUB_WORKFLOW_REF:'other'},{GITHUB_SHA:'b'.repeat(40)}])
    assert.throws(()=>replay(a,[b],'1',env));
  assert.throws(()=>replay({...a,path:'untrusted.yml'},[b]));
});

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
