// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtemp,
  mkdir,
  readdir,
  writeFile,
  readFile,
  unlink,
  symlink,
  rm
} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';

import {
  createBundleStore
} from './web-bundle-store.mjs';

import {
  signBundleManifest
} from './generate-web-bundle.mjs';

import {sha256} from './web-bundle.mjs';

const keys=generateKeyPairSync('ed25519');

const runtime={
  desktopProtocol:1,
  apiProtocol:1
};

function release(
  version='1.9.13',
  content='dashboard',
  compatibility=runtime,
  key=keys.privateKey,
  sequence=1
){
  const assets=new Map([
    [
      'index.html',
      Buffer.from(`<html>${content}</html>`)
    ],
    [
      '_expo/static/js/web/main.js',
      Buffer.from('console.log("fixture")')
    ]
  ]);

  const signed=signBundleManifest({
    format:2,
    version,
    sequence,
    revision:'a'.repeat(40),
    compatibility,
    files:[...assets].map(([path,bytes])=>({
      path,
      size:bytes.length,
      sha256:sha256(bytes)
    }))
  },key);

  return {
    ...signed,
    digest:sha256(signed.manifestBytes),
    readAsset:async entry=>
      Buffer.from(assets.get(entry.path))
  };
}

async function fixture(t,maxBytes){
  const root=await mkdtemp(
    join(tmpdir(),'xid-bundle-store-test-')
  );

  t.after(()=>rm(root,{
    recursive:true,
    force:true
  }));

  const reopen=()=>createBundleStore({
    root,
    runtime,
    maxBytes,
    publicKey:keys.publicKey
  });

  return {
    root,
    store:reopen(),
    reopen
  };
}

async function install(store,input){
  const candidate=await store.stage(input);
  await store.beginTrial(candidate.digest);
  await store.confirmTrial(candidate.digest);
  return candidate;
}

test('complete staged bundle is verified but not activated',async t=>{
  const {store}=await fixture(t);
  const input=release();

  const candidate=await store.stage(input);
  const state=await store.state();

  assert.equal(candidate.digest,input.digest);
  assert.equal(state.active,null);
  assert.equal(state.trial,null);
  assert.equal(state.highWater,null);

  assert.equal(
    (await store.inspect(input.digest)).manifest.version,
    '1.9.13'
  );
});

test('corrupt incoming assets never enter the cache',async t=>{
  const {store,root}=await fixture(t);
  const input=release();

  input.readAsset=async()=>Buffer.from('corrupt');

  await assert.rejects(
    store.stage(input),
    /integrity/
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    []
  );

  assert.equal((await store.state()).active,null);
});

test('interrupted staging leaves active installation intact',async t=>{
  const {store,root}=await fixture(t);

  const first=await install(store,release());
  const second=release('1.9.14');

  let count=0;
  const read=second.readAsset;

  second.readAsset=async entry=>{
    if(++count===2)throw new Error('Interrupted transfer');
    return read(entry);
  };

  await assert.rejects(
    store.stage(second),
    /Interrupted transfer/
  );

  assert.equal(
    (await store.state()).active,
    first.digest
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    [first.digest]
  );
});

test('untrusted manifest cannot initiate asset retrieval',async t=>{
  const {store}=await fixture(t);

  const other=generateKeyPairSync('ed25519');
  const input=release(
    '1.9.14',
    'untrusted',
    runtime,
    other.privateKey
  );

  let requested=false;

  input.readAsset=async()=>{
    requested=true;
    return Buffer.alloc(0);
  };

  await assert.rejects(
    store.stage(input),
    /signature verification failed/
  );

  assert.equal(requested,false);
});

test('incompatible bundle is rejected before retrieving assets',async t=>{
  const {store}=await fixture(t);

  const input=release(
    '2.0.0',
    'incompatible',
    {desktopProtocol:2,apiProtocol:1}
  );

  let requested=false;

  input.readAsset=async()=>{
    requested=true;
    return Buffer.alloc(0);
  };

  await assert.rejects(
    store.stage(input),
    /Incompatible/
  );

  assert.equal(requested,false);
});

test('staging an identical release reuses verified cache',async t=>{
  const {store}=await fixture(t);
  const input=release();

  const first=await store.stage(input);

  input.readAsset=async()=>{
    throw new Error('Should not download twice');
  };

  const second=await store.stage(input);

  assert.equal(first.digest,second.digest);
});

test('confirmed activation survives reopening the store',async t=>{
  const {store,reopen}=await fixture(t);

  const candidate=await install(store,release());

  const recovery=await reopen().recoverStartup();

  assert.equal(
    recovery.selected.digest,
    candidate.digest
  );

  assert.equal(recovery.recoveredTrial,false);

  assert.equal(
    recovery.highWater.digest,
    candidate.digest
  );
});

test('unconfirmed trial recovers the last known good bundle',async t=>{
  const {store,reopen}=await fixture(t);

  const first=await install(store,release());

  const second=await store.stage(
    release('1.9.14')
  );

  await store.beginTrial(second.digest);

  const state=await store.state();

  assert.equal(state.active,first.digest);
  assert.equal(state.trial,second.digest);

  const recovery=await reopen().recoverStartup();

  assert.equal(recovery.recoveredTrial,true);

  assert.equal(
    recovery.selected.digest,
    first.digest
  );

  assert.equal(
    recovery.highWater.digest,
    second.digest
  );
});

test('successful update retains previous confirmed version',async t=>{
  const {store}=await fixture(t);

  const first=await install(store,release());

  const second=await install(
    store,
    release('1.9.14')
  );

  const state=await store.state();

  assert.equal(state.active,second.digest);
  assert.equal(state.previous,first.digest);
  assert.equal(state.trial,null);
});

test('corrupted active bundle recovers previous verified bundle',async t=>{
  const {store,reopen}=await fixture(t);

  const first=await install(store,release());

  const second=await install(
    store,
    release('1.9.14')
  );

  await writeFile(
    join(second.directory,'index.html'),
    'corrupt'
  );

  const recovery=await reopen().recoverStartup();

  assert.equal(
    recovery.selected.digest,
    first.digest
  );

  assert.equal(
    recovery.highWater.version,
    '1.9.14'
  );
});

test('persistent high-water state rejects remote downgrade',async t=>{
  const {store,reopen}=await fixture(t);

  await install(store,release('1.9.12'));

  const latest=await store.stage(
    release('1.9.14')
  );

  await store.beginTrial(latest.digest);
  await store.rejectTrial(latest.digest);

  const next=reopen();

  const older=await next.stage(
    release('1.9.13')
  );

  await assert.rejects(
    next.beginTrial(older.digest),
    /downgrade/
  );
});

test('same-version manifest substitution is refused',async t=>{
  const {store}=await fixture(t);

  await install(store,release());

  const alternative=await store.stage(
    release('1.9.13','different content')
  );

  await assert.rejects(
    store.beginTrial(alternative.digest),
    /version-conflict/
  );
});

test('wrong trial identity cannot be confirmed',async t=>{
  const {store}=await fixture(t);

  const candidate=await store.stage(release());

  await store.beginTrial(candidate.digest);

  await assert.rejects(
    store.confirmTrial('f'.repeat(64)),
    /trial does not match/
  );

  assert.equal(
    (await store.state()).active,
    null
  );
});

test('corruption before confirmation prevents activation',async t=>{
  const {store}=await fixture(t);

  const candidate=await store.stage(release());

  await store.beginTrial(candidate.digest);

  await unlink(
    join(candidate.directory,'index.html')
  );

  await assert.rejects(
    store.confirmTrial(candidate.digest),
    /no longer valid/
  );

  assert.equal(
    (await store.state()).active,
    null
  );
});

test('corrupt state is not silently replaced',async t=>{
  const {store,root,reopen}=await fixture(t);

  await install(store,release());

  await writeFile(
    join(root,'state.json'),
    '{"format":1}'
  );

  await assert.rejects(
    reopen().recoverStartup(),
    /refusing automatic reset/
  );
});

test('symlinked cached asset is refused',async t=>{
  const {store,root}=await fixture(t);
  const candidate=await store.stage(release());

  const asset=join(candidate.directory,'index.html');
  const replacement=join(root,'replacement.html');

  await writeFile(replacement,'replacement');
  await unlink(asset);

  try{
    await symlink(replacement,asset,'file');
  }catch(error){
    if(process.platform==='win32'&&
       ['EPERM','EACCES'].includes(error.code)){
      t.skip('Windows symlink privilege unavailable');
      return;
    }

    throw error;
  }

  await assert.rejects(
    store.inspect(candidate.digest),
    /Unsafe/
  );
});

test('invalid cache identity cannot select arbitrary filesystem paths',async t=>{
  const {store}=await fixture(t);

  for(const digest of [
    '../state.json',
    '/etc/passwd',
    'private',
    'a'.repeat(63)
  ]){
    await assert.rejects(
      store.inspect(digest),
      /Invalid bundle digest/
    );
  }
});

test('same-version update activates and preserves previous revision',async t=>{
  const {store,reopen}=await fixture(t);

  const first=await install(
    store,
    release(
      '1.9.13','first revision',
      runtime,keys.privateKey,1
    )
  );

  const second=await install(
    store,
    release(
      '1.9.13','second revision',
      runtime,keys.privateKey,2
    )
  );

  const state=await reopen().state();

  assert.equal(state.active,second.digest);
  assert.equal(state.previous,first.digest);
  assert.equal(state.highWater.version,'1.9.13');
  assert.equal(state.highWater.sequence,2);

  const recovery=await reopen().recoverStartup();

  assert.equal(
    recovery.selected.manifest.sequence,2
  );
});

test('failed same-version trial retains persistent sequence high-water',async t=>{
  const {store,reopen}=await fixture(t);

  const first=await install(
    store,
    release(
      '1.9.13','first revision',
      runtime,keys.privateKey,1
    )
  );

  const third=await store.stage(
    release(
      '1.9.13','third revision',
      runtime,keys.privateKey,3
    )
  );

  await store.beginTrial(third.digest);
  await store.rejectTrial(third.digest);

  const next=reopen();

  const second=await next.stage(
    release(
      '1.9.13','second revision',
      runtime,keys.privateKey,2
    )
  );

  await assert.rejects(
    next.beginTrial(second.digest),
    /downgrade/
  );

  const state=await next.state();

  assert.equal(state.active,first.digest);
  assert.equal(state.highWater.sequence,3);
});

test('corrupted newest revision recovers older known-good same-version bundle',async t=>{
  const {store,reopen}=await fixture(t);

  const first=await install(
    store,
    release(
      '1.9.13','first revision',
      runtime,keys.privateKey,1
    )
  );

  const second=await install(
    store,
    release(
      '1.9.13','second revision',
      runtime,keys.privateKey,2
    )
  );

  await writeFile(
    join(second.directory,'index.html'),
    'corrupt'
  );

  const recovery=await reopen().recoverStartup();

  assert.equal(recovery.selected.digest,first.digest);
  assert.equal(recovery.selected.manifest.sequence,1);
  assert.equal(recovery.highWater.sequence,2);
});

test('unreferenced cached releases have a bounded retention count',async t=>{
  const {store,root}=await fixture(t);

  let latest;

  for(let i=1;i<=5;i++){
    latest=await store.stage(
      release(
        '1.9.13',
        'revision '+i,
        runtime,
        keys.privateKey,
        i
      )
    );
  }

  const entries=await readdir(
    join(root,'bundles')
  );

  assert.equal(entries.length,2);
  assert.ok(entries.includes(latest.digest));

  const maintenance=await store.maintain();

  assert.equal(
    maintenance.retainedUnreferenced,
    2
  );

  assert.equal(maintenance.overBudget,false);
});

test('maintenance preserves active previous and pending trial bundles',async t=>{
  const {store,root}=await fixture(t);

  const first=await install(
    store,release('1.9.12')
  );

  const second=await install(
    store,release('1.9.13')
  );

  const trial=await store.stage(
    release('1.9.14')
  );

  await store.beginTrial(trial.digest);

  for(let i=15;i<=18;i++){
    await store.stage(
      release('1.9.'+i)
    );
  }

  await store.maintain();

  const entries=await readdir(
    join(root,'bundles')
  );

  for(const candidate of [first,second,trial]){
    assert.ok(entries.includes(candidate.digest));
    await store.inspect(candidate.digest);
  }

  assert.equal(entries.length,5);

  const state=await store.state();

  assert.equal(state.active,second.digest);
  assert.equal(state.previous,first.digest);
  assert.equal(state.trial,trial.digest);
});

test('failed trial high-water bundle survives ordinary cache eviction',async t=>{
  const {store,root}=await fixture(t);

  const active=await install(
    store,release('1.9.12')
  );

  const latest=await store.stage(
    release('1.9.20')
  );

  await store.beginTrial(latest.digest);
  await store.rejectTrial(latest.digest);

  for(let i=13;i<=16;i++){
    await store.stage(
      release('1.9.'+i)
    );
  }

  await store.maintain();

  const entries=await readdir(
    join(root,'bundles')
  );

  assert.ok(entries.includes(active.digest));
  assert.ok(entries.includes(latest.digest));

  const state=await store.state();

  assert.equal(state.active,active.digest);
  assert.equal(state.highWater.digest,latest.digest);
});

test('abandoned staging is removed without touching unknown paths',async t=>{
  const {store,root}=await fixture(t);

  await store.state();

  const bundles=join(root,'bundles');

  const abandoned=join(
    bundles,'.staging-Ab12Cd'
  );

  const unknown=join(
    bundles,'unrecognized-directory'
  );

  await mkdir(abandoned);
  await mkdir(unknown);

  await writeFile(
    join(abandoned,'incomplete'),
    'fixture'
  );

  await writeFile(
    join(unknown,'keep'),
    'fixture'
  );

  const result=await store.maintain();

  assert.equal(result.abandoned,1);
  assert.equal(result.unknownEntries,1);

  assert.deepEqual(
    await readdir(bundles),
    ['unrecognized-directory']
  );

  assert.deepEqual(
    await readdir(unknown),
    ['keep']
  );
});

test('cache quota is enforced before requesting assets',async t=>{
  const {store,root}=await fixture(t,1);

  const input=release();

  let requested=false;

  input.readAsset=async()=>{
    requested=true;
    return Buffer.alloc(0);
  };

  await assert.rejects(
    store.stage(input),
    /cache quota/
  );

  assert.equal(requested,false);

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    []
  );
});

test('cache quota never evicts a confirmed active bundle',async t=>{
  const initial=release('1.9.12');

  const manifest=JSON.parse(
    initial.manifestBytes.toString('utf8')
  );

  const bytes=
    initial.manifestBytes.length+
    initial.signature.length+
    manifest.files.reduce(
      (sum,entry)=>sum+entry.size,0
    );

  const {store,root}=await fixture(t,bytes);

  const active=await install(store,initial);

  const next=release('1.9.13');

  let requested=false;

  const read=next.readAsset;

  next.readAsset=async entry=>{
    requested=true;
    return read(entry);
  };

  await assert.rejects(
    store.stage(next),
    /cache quota/
  );

  assert.equal(requested,false);

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    [active.digest]
  );

  assert.equal(
    (await store.state()).active,
    active.digest
  );

  await store.inspect(active.digest);
});

test('corrupt unreferenced release can be repaired from signed assets',async t=>{
  const {store}=await fixture(t);
  const input=release();

  const first=await store.stage(input);

  await writeFile(
    join(first.directory,'index.html'),
    'corrupt'
  );

  await assert.rejects(
    store.inspect(first.digest),
    /integrity|oversized/
  );

  const repaired=await store.stage(input);

  assert.equal(repaired.digest,first.digest);

  await store.inspect(repaired.digest);

  assert.equal((await store.state()).active,null);
});

test('corrupt active release requires recovery before repair',async t=>{
  const {store,reopen}=await fixture(t);
  const input=release();

  const active=await install(store,input);

  await unlink(
    join(active.directory,'index.html')
  );

  let requested=false;

  const read=input.readAsset;

  input.readAsset=async entry=>{
    requested=true;
    return read(entry);
  };

  await assert.rejects(
    store.stage(input),
    /requires recovery first/
  );

  assert.equal(requested,false);

  const next=reopen();

  const recovered=await next.recoverStartup();

  assert.equal(recovered.selected,null);
  assert.equal(recovered.highWater.digest,active.digest);

  const repaired=await next.stage(input);

  assert.equal(repaired.digest,active.digest);
  assert.equal(requested,true);

  await next.beginTrial(repaired.digest);
  await next.confirmTrial(repaired.digest);

  assert.equal(
    (await next.state()).active,
    active.digest
  );
});

test('symlinked cache destination is never followed or removed',async t=>{
  const {store,root}=await fixture(t);

  await store.state();

  const input=release();

  const outside=join(root,'outside');

  await mkdir(outside);
  await writeFile(join(outside,'keep'),'fixture');

  const destination=join(
    root,'bundles',input.digest
  );

  try{
    await symlink(
      outside,destination,'dir'
    );
  }catch(error){
    if(process.platform==='win32'&&
       ['EPERM','EACCES'].includes(error.code)){
      t.skip('Windows symlink privilege unavailable');
      return;
    }

    throw error;
  }

  await assert.rejects(
    store.stage(input),
    /Unsafe bundle directory/
  );

  await assert.rejects(
    store.maintain(),
    /Unsafe bundle directory/
  );

  assert.deepEqual(
    await readdir(outside),
    ['keep']
  );
});

test('malformed activation state prevents cache garbage collection',async t=>{
  const {store,root}=await fixture(t);

  const candidate=await install(
    store,release()
  );

  await writeFile(
    join(root,'state.json'),
    '{"format":2}'
  );

  await assert.rejects(
    store.maintain(),
    /refusing automatic reset/
  );

  assert.deepEqual(
    await readdir(join(root,'bundles')),
    [candidate.digest]
  );

  await store.inspect(candidate.digest);
});

test('diagnostics never alter activation state',async t=>{
  const {root,store}=await fixture(t);

  const first=await install(
    store,release('1.9.13','first',runtime,keys.privateKey,1)
  );

  const second=await install(
    store,release('1.9.13','second',runtime,keys.privateKey,2)
  );

  const third=await store.stage(
    release('1.9.13','third',runtime,keys.privateKey,3)
  );

  const statePath=join(root,'state.json');

  const before=await readFile(statePath);

  const diagnostic=await store.diagnosticSnapshot(
    third.digest
  );

  assert.equal(diagnostic.active.digest,second.digest);
  assert.equal(diagnostic.rollback.digest,first.digest);
  assert.equal(diagnostic.downloaded.digest,third.digest);

  assert.equal(diagnostic.active.sequence,2);
  assert.equal(diagnostic.rollback.sequence,1);
  assert.equal(diagnostic.downloaded.sequence,3);

  assert.equal(diagnostic.active.verified,true);
  assert.equal(diagnostic.rollback.verified,true);
  assert.equal(diagnostic.downloaded.verified,true);

  assert.equal(diagnostic.trial,null);
  assert.equal(diagnostic.highWater.sequence,2);

  assert.deepEqual(
    await readFile(statePath),
    before
  );

  await store.beginTrial(third.digest);

  const beforeTrial=await readFile(statePath);

  const pending=await store.diagnosticSnapshot(
    third.digest
  );

  assert.equal(pending.active.digest,second.digest);
  assert.equal(pending.trial.digest,third.digest);
  assert.equal(pending.highWater.sequence,3);

  assert.deepEqual(
    await readFile(statePath),
    beforeTrial
  );
});

test('diagnostics identify corrupt bundles without repairing or activating them',async t=>{
  const {root,store}=await fixture(t);

  const candidate=await install(
    store,release()
  );

  const statePath=join(root,'state.json');
  const before=await readFile(statePath);

  await writeFile(
    join(
      root,'bundles',candidate.digest,
      'web','index.html'
    ),
    'corrupt'
  );

  const diagnostic=await store.diagnosticSnapshot();

  assert.equal(
    diagnostic.active.digest,
    candidate.digest
  );

  assert.equal(
    diagnostic.active.verified,
    false
  );

  assert.equal(
    diagnostic.downloaded.verified,
    false
  );

  assert.deepEqual(
    await readFile(statePath),
    before
  );

  await assert.rejects(
    store.inspect(candidate.digest)
  );
});

test('diagnostics do not reset malformed persistent state',async t=>{
  const {root,store}=await fixture(t);

  await store.stage(release());

  const statePath=join(root,'state.json');

  const corrupt=Buffer.from(
    '{"format":2,"unexpected":true}\n'
  );

  await writeFile(statePath,corrupt);

  await assert.rejects(
    store.diagnosticSnapshot()
  );

  assert.deepEqual(
    await readFile(statePath),
    corrupt
  );
});
