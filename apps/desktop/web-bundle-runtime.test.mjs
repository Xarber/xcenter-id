// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {selectOfflineDashboard} from './web-bundle-offline.mjs';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  preparePackagedDashboard
} from './prepare-packaged-dashboard.mjs';

import {
  createDashboardRuntime
} from './web-bundle-runtime.mjs';

import {
  createBundleStore
} from './web-bundle-store.mjs';

import {
  updateOrigin
} from './web-bundle-transport.mjs';

const keys=generateKeyPairSync('ed25519');

const runtime={
  desktopProtocol:1,
  apiProtocol:1
};

const prefix=updateOrigin+'/desktop-bundles';

function response(url,bytes,status=200){
  const result=new Response(bytes,{status});

  Object.defineProperties(result,{
    url:{value:url},
    redirected:{value:false}
  });

  return result;
}

async function fixture(t){
  const base=await mkdtemp(
    join(tmpdir(),'xid-runtime-test-')
  );

  t.after(()=>rm(base,{
    recursive:true,
    force:true
  }));

  const root=join(base,'cache');
  const publication=join(base,'publication');
  const exportRoot=join(base,'export');
  const packagedRoot=join(base,'packaged');

  await mkdir(publication);
  await mkdir(exportRoot);

  await writeFile(
    join(exportRoot,'index.html'),
    '<html>Packaged dashboard</html>'
  );

  async function publish(overrides={}){
    return publishWebBundle({
      root:publication,
      exportRoot,
      version:'1.9.13',
      revision:'a'.repeat(40),
      compatibility:runtime,
      privateKey:keys.privateKey,
      publicKey:keys.publicKey,
      ...overrides
    });
  }

  const initial=await publish();

  await preparePackagedDashboard({
    releaseDirectory:initial.directory,
    destination:packagedRoot,
    digest:initial.digest,
    expectedVersion:'1.9.13',
    publicKey:keys.publicKey
  });

  await writeFile(
    join(exportRoot,'index.html'),
    '<html>Updated dashboard</html>'
  );

  const latest=await publish();

  let hosted=latest;
  let backend=1;
  let failCompatibility=false;
  let failManifest=false;
  let failAsset=false;
  let changeBackendAfterAsset=false;

  const calls=[];

  async function fetchImpl(url,options){
    calls.push(url);

    options.signal.throwIfAborted();

    if(url===prefix+'/compatibility.json'){
      if(failCompatibility)
        return response(url,null,404);

      return response(
        url,
        JSON.stringify({
          format:1,
          apiProtocol:backend
        })
      );
    }

    if(url===prefix+'/current/manifest.json'){
      if(failManifest)
        throw new Error('Unavailable');

      return response(url,hosted.manifestBytes);
    }

    const releasePrefix=
      prefix+'/releases/'+hosted.digest;

    if(url===releasePrefix+'/manifest.sig')
      return response(url,hosted.signature);

    if(url.startsWith(releasePrefix+'/web/')){
      if(failAsset)
        throw new Error('Interrupted');

      const path=url.slice(
        (releasePrefix+'/web/').length
      ).split('/').map(decodeURIComponent);

      const bytes=await readFile(
        join(hosted.directory,'web',...path)
      );

      if(changeBackendAfterAsset)
        backend=2;

      return response(url,bytes);
    }

    return response(url,null,404);
  }

  function controller(overrides={}){
    return createDashboardRuntime({
      root,
      packagedRoot,
      expectedVersion:'1.9.13',
      publicKey:keys.publicKey,
      fetchImpl,
      ...overrides
    });
  }

  function store(){
    return createBundleStore({
      root,
      publicKey:keys.publicKey,
      runtime
    });
  }

  return {
    root,
    packagedRoot,
    exportRoot,
    initial,
    latest,
    publish,
    calls,
    controller,
    store,

    setHosted(value){
      hosted=value;
    },

    setBackend(value){
      backend=value;
    },

    unavailableCompatibility(){
      failCompatibility=true;
    },

    unavailableManifest(){
      failManifest=true;
    },

    interruptedAsset(){
      failAsset=true;
    },

    changeBackendDuringDownload(){
      changeBackendAfterAsset=true;
    }
  };
}

test('verified packaged dashboard is selected without downloading older hosted assets',async t=>{
  const f=await fixture(t);

  f.setHosted(f.initial);

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'local');
  assert.equal(result.reason,'current');
  assert.equal(result.candidate.digest,f.initial.digest);
  assert.equal(result.trial,false);

  assert.equal(
    f.calls.filter(url=>url.includes('/web/')).length,
    0
  );
});

test('newer hosted revision is verified and enters an unconfirmed trial',async t=>{
  const f=await fixture(t);

  const controller=f.controller();
  const result=await controller.prepareStartup();

  assert.equal(result.mode,'local');
  assert.equal(result.trial,true);
  assert.equal(result.candidate.digest,f.latest.digest);

  const state=await f.store().state();

  assert.equal(state.active,null);
  assert.equal(state.trial,f.latest.digest);

  const html=await result.candidate.readAsset(
    'index.html'
  );

  assert.match(html.toString(),/Updated dashboard/);
});

test('explicit trial confirmation survives next startup',async t=>{
  const f=await fixture(t);

  const controller=f.controller();
  const start=await controller.prepareStartup();

  const confirmed=await controller.confirmTrial(
    start.candidate.digest
  );

  assert.equal(confirmed.trial,false);
  assert.equal(confirmed.candidate.source,'active');

  const next=await f.controller().prepareStartup();

  assert.equal(next.candidate.digest,f.latest.digest);
  assert.equal(next.reason,'current');
  assert.equal(next.trial,false);
});

test('failed trial returns verified packaged fallback',async t=>{
  const f=await fixture(t);

  const controller=f.controller();
  const start=await controller.prepareStartup();

  const rejected=await controller.rejectTrial(
    start.candidate.digest
  );

  assert.equal(rejected.mode,'local');
  assert.equal(rejected.trial,false);
  assert.equal(rejected.candidate.digest,f.initial.digest);

  const state=await f.store().state();

  assert.equal(state.trial,null);
  assert.equal(state.active,null);
  assert.equal(state.highWater.digest,f.latest.digest);
});

test('abandoned trial is not automatically repeated',async t=>{
  const f=await fixture(t);

  const first=await f.controller().prepareStartup();

  assert.equal(first.trial,true);

  const next=await f.controller().prepareStartup();

  assert.equal(next.reason,'previously-attempted-release');
  assert.equal(next.recoveredTrial,true);
  assert.equal(next.trial,false);
  assert.equal(next.candidate.digest,f.initial.digest);
});

test('later signed release may replace an unsuccessful trial',async t=>{
  const f=await fixture(t);

  const first=f.controller();

  await first.prepareStartup();
  await first.rejectTrial(f.latest.digest);

  const newer=await f.publish();

  f.setHosted(newer);

  const next=await f.controller().prepareStartup();

  assert.equal(next.trial,true);
  assert.equal(next.candidate.digest,newer.digest);
  assert.equal(next.candidate.manifest.sequence,3);
});

test('unavailable compatibility never enables local live API usage',async t=>{
  const f=await fixture(t);

  f.unavailableCompatibility();

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'hosted');
  assert.equal(result.candidate,null);
  assert.equal(result.backendVerified,false);
  assert.equal(result.offlineCandidate.digest,f.initial.digest);
  assert.equal(f.calls.length,1);
});

test('incompatible packaged dashboard cannot become local fallback',async t=>{
  const f=await fixture(t);

  f.setBackend(2);

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'hosted');
  assert.equal(result.candidate,null);
  assert.equal(result.reason,'incompatible');
});

test('unavailable update preserves verified compatible package',async t=>{
  const f=await fixture(t);

  f.unavailableManifest();

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'local');
  assert.equal(result.reason,'update-unavailable');
  assert.equal(result.candidate.digest,f.initial.digest);
});

test('interrupted download does not activate incomplete bundle',async t=>{
  const f=await fixture(t);

  f.interruptedAsset();

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'local');
  assert.equal(result.candidate.digest,f.initial.digest);
  assert.equal((await f.store().state()).trial,null);
});

test('wrong trial identity cannot be confirmed',async t=>{
  const f=await fixture(t);

  const controller=f.controller();

  await controller.prepareStartup();

  await assert.rejects(
    controller.confirmTrial('f'.repeat(64)),
    /Runtime trial identity mismatch/
  );

  assert.equal(
    (await f.store().state()).trial,
    f.latest.digest
  );
});

test('backend protocol changes prevent trial confirmation',async t=>{
  const f=await fixture(t);

  const controller=f.controller();

  await controller.prepareStartup();

  f.setBackend(2);

  await assert.rejects(
    controller.confirmTrial(f.latest.digest),
    /Backend compatibility changed/
  );

  assert.equal(
    (await f.store().state()).active,
    null
  );

  const rejected=await controller.rejectTrial(
    f.latest.digest
  );

  assert.equal(rejected.mode,'hosted');
  assert.equal(rejected.candidate,null);
  assert.equal(rejected.backendVerified,false);
});

test('corrupt persistent state is not bypassed by runtime startup',async t=>{
  const f=await fixture(t);

  await f.store().state();

  await writeFile(
    join(f.root,'state.json'),
    '{"format":2}'
  );

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'hosted');
  assert.equal(result.reason,'persistent-state-unavailable');

  assert.equal(
    await readFile(
      join(f.root,'state.json'),
      'utf8'
    ),
    '{"format":2}'
  );
});

test('controller cannot start twice in the same process',async t=>{
  const f=await fixture(t);

  const controller=f.controller();

  await controller.prepareStartup({
    checkUpdates:false
  });

  await assert.rejects(
    controller.prepareStartup(),
    /startup already prepared/
  );
});

test('backend changing during download prevents stale local fallback',async t=>{
  const f=await fixture(t);

  f.changeBackendDuringDownload();

  const result=await f.controller().prepareStartup();

  assert.equal(result.mode,'hosted');
  assert.equal(result.reason,'compatibility-changed');
  assert.equal(result.candidate,null);
  assert.equal(result.backendVerified,false);
  assert.equal((await f.store().state()).trial,null);
});


test('health loss at final state commit preserves unconfirmed trial',async t=>{
  const f=await fixture(t);

  const controller=f.controller();

  const prepared=await controller.prepareStartup();

  assert.equal(prepared.trial,true);

  const before=await f.store().state();

  let checks=0;

  await assert.rejects(
    controller.confirmTrial(
      prepared.candidate.digest,
      {
        assertHealthy(){
          checks++;

          // The initial runtime assessment succeeds.
          // The final persistent commit guard refuses.
          return checks===1;
        }
      }
    ),
    /activation guard refused commit/
  );

  assert.equal(checks,2);

  const after=await f.store().state();

  assert.deepEqual(after,before);

  assert.equal(
    after.trial,
    prepared.candidate.digest
  );

  const rejected=await controller.rejectTrial(
    prepared.candidate.digest
  );

  assert.equal(rejected.trial,false);

  assert.equal(
    (await f.store().state()).trial,
    null
  );
});
test('cold offline startup opens confirmed updates only and preserves trial and rollback pointers',async t=>{
  const f=await fixture(t);
  const offline=()=>selectOfflineDashboard({
    root:f.root,packagedRoot:f.packagedRoot,publicKey:keys.publicKey,expectedVersion:'1.9.13',
  });
  const control=f.controller();
  assert.equal((await offline()).digest,f.initial.digest);
  const {candidate}=await control.prepareStartup();
  const before=await f.store().state();
  assert.equal(before.trial,candidate.digest);
  assert.equal((await offline()).digest,f.initial.digest);
  assert.deepEqual(await f.store().state(),before);
  await control.confirmTrial(candidate.digest);
  const count=f.calls.length;
  const accepted=await offline();
  assert.equal(accepted.source,'active');
  assert.equal(accepted.digest,candidate.digest);
  assert.match((await accepted.readAsset('index.html')).toString(),/Updated dashboard/);
  const cached=await f.store().inspect(candidate.digest);
  await writeFile(join(cached.directory,'index.html'),'broken');
  assert.equal((await offline()).digest,f.initial.digest);
  assert.equal((await f.store().state()).active,candidate.digest);
  assert.equal(f.calls.length,count);
});

test('desktop manual preview authenticates notes without staging, then pins a download for next launch',async t=>{
  const f=await fixture(t);
  await mkdir(join(f.exportRoot,'assets'));
  const details={version:'1.9.14',features:[['key','New setting','What changed']],fixes:['Navigation']};
  await writeFile(join(f.exportRoot,'assets/xid-update.json'),JSON.stringify(details));
  const release=await f.publish({version:details.version});
  f.setHosted(release);
  const a=f.controller();
  assert.equal((await a.prepareStartup({checkUpdates:false})).candidate.digest,f.initial.digest);
  await assert.rejects(a.checkForUpdate({download:true}));
  const preview=await a.checkForUpdate();
  assert.equal(preview.action,'available');
  assert.equal(preview.digest,release.digest);
  assert.deepEqual(preview.notes,[{title:'New setting',description:'What changed'},{title:'Fixes & Improvements',description:'Navigation'}]);
  assert.ok(preview.bytes>0);
  assert.ok(!f.calls.some(url=>url.endsWith('index.html')));
  assert.equal((await a.checkForUpdate({download:true,expectedDigest:f.latest.digest})).reason,'release-changed');
  const staged=await a.checkForUpdate({download:true,expectedDigest:release.digest});
  assert.equal(staged.action,'staged');
  const state=await f.store().state();
  assert.ok(!state.trial&&!state.active&&!state.highWater);
  assert.equal((await f.controller().prepareStartup({expectedDigest:f.latest.digest})).trial,false);
  const next=f.controller();
  const result=await next.prepareStartup({expectedDigest:release.digest});
  assert.equal(result.trial,true);
  assert.equal(result.candidate.digest,release.digest);
  assert.equal((await next.checkForUpdate()).action,'unavailable');
  await next.rejectTrial(release.digest);
  const b=f.controller();
  await b.prepareStartup({checkUpdates:false});
  assert.equal((await b.checkForUpdate()).reason,'previously-attempted-release');
});

test('release preview rejects a modified subresource and leaves the installed app intact',async t=>{
  const f=await fixture(t);
  const path='assets/xid-update.json';
  await mkdir(join(f.exportRoot,'assets'));
  const bytes=JSON.stringify({version:'1.9.13',features:[]});
  await writeFile(join(f.exportRoot,path),bytes);
  const next=await f.publish();
  f.setHosted(next);
  await writeFile(join(next.directory,'web',path),bytes.replace('13','14'));
  const runtime=f.controller();
  await runtime.prepareStartup({checkUpdates:false});
  await assert.rejects(runtime.checkForUpdate());
  assert.equal((await f.store().state()).trial,null);
});

test('manual approvals cannot redirect a check, bypass settings or survive a renderer change',async()=>{
  const {createDesktopUpdates}=await import('./desktop-update-control.mjs');
  const digest='c'.repeat(64),calls=[],requested=[];
  const settings={autoCheck:false,autoDownload:false};
  let instance={async checkForUpdate({download,expectedDigest}){
    calls.push(expectedDigest);
    return {action:download?'staged':'available',digest};
  }};
  let t=100;
  const control=createDesktopUpdates({getRuntime:()=>instance,preferences:()=>settings,
    requestRestart:value=>requested.push(value),now:()=>t});
  await control.check({automatic:true});
  assert.equal(calls.length,0);
  await assert.rejects(control.check({digest}));
  settings.autoCheck=true;
  const both=await Promise.all([control.check({automatic:true}),control.check()]);
  assert.deepEqual(calls,[null]);
  assert.equal(both[0].digest,digest);
  await control.check({automatic:true});
  assert.equal(calls.length,1);
  instance={...instance};
  await assert.rejects(control.check({digest}));
  await control.check();
  await assert.rejects(control.check({digest:'b'.repeat(64)}));
  await control.check({digest});
  assert.deepEqual(requested,[digest]);
  settings.autoDownload=true;t+=31*60*1000;
  await control.check({automatic:true});
  assert.deepEqual(calls,[null,null,digest,null,digest]);
  assert.deepEqual(requested,[digest]);
});
