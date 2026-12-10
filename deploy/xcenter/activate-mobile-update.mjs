import assert from 'node:assert/strict';

import {
  createHash,
  randomUUID,
  verify,
  X509Certificate
} from 'node:crypto';

import {
  constants,
  createReadStream
} from 'node:fs';

import {
  chmod,
  copyFile,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  realpath,
  rename,
  rm
} from 'node:fs/promises';

import {
  dirname,
  join,
  resolve
} from 'node:path';

import {
  stageMobileCandidate
} from './stage-mobile-update.mjs';

const MiB=1024*1024;

const uuid=
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const assetPattern=
  /^[a-f0-9]{64}\.[a-z0-9]{1,12}$/;

async function syncDirectory(path){
  const handle=await open(
    path,constants.O_RDONLY
  );

  try{
    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function ensureDirectory(path){
  try{
    await mkdir(path,{mode:0o755});
  }catch(error){
    if(error.code!=='EEXIST')throw error;
  }

  const info=await lstat(path);

  assert.ok(
    info.isDirectory()&&
    !info.isSymbolicLink()&&
    !(info.mode&0o022),
    'Unsafe publication directory'
  );

  assert.equal(await realpath(path),path);

  await chmod(path,0o755);

  await syncDirectory(dirname(path));
}

async function readBounded(path,max){
  assert.equal(
    await realpath(path),path
  );

  const handle=await open(
    path,
    constants.O_RDONLY|
      (constants.O_NOFOLLOW||0)
  );

  try{
    const before=await handle.stat();

    assert.ok(
      before.isFile()&&
      before.size<=max&&
      !(before.mode&0o022)
    );

    const bytes=await handle.readFile();

    assert.equal(bytes.length,before.size);

    const after=await handle.stat();

    assert.equal(after.size,before.size);
    assert.equal(after.mtimeMs,before.mtimeMs);
    assert.equal(after.ctimeMs,before.ctimeMs);

    return bytes;

  }finally{
    await handle.close();
  }
}

async function optionalRead(path,max){
  try{
    return await readBounded(path,max);
  }catch(error){
    if(error.code==='ENOENT')return null;

    throw error;
  }
}

async function durableWrite(path,bytes){
  const handle=await open(path,'wx',0o600);

  try{
    await handle.writeFile(bytes);
    await handle.chmod(0o644);
    await handle.sync();

  }finally{
    await handle.close();
  }
}

async function digestFile(path){
  const info=await lstat(path);

  assert.ok(
    info.isFile()&&
    !info.isSymbolicLink()&&
    info.size<=128*MiB&&
    !(info.mode&0o022)
  );

  assert.equal(await realpath(path),path);

  const handle=await open(
    path,
    constants.O_RDONLY|
      (constants.O_NOFOLLOW||0)
  );

  try{
    const before=await handle.stat();

    assert.equal(before.dev,info.dev);
    assert.equal(before.ino,info.ino);
    assert.equal(before.size,info.size);

    const hash=createHash('sha256');

    const buffer=Buffer.allocUnsafe(MiB);

    let position=0;

    while(position<before.size){
      const size=Math.min(
        buffer.length,
        before.size-position
      );

      const {bytesRead}=await handle.read(
        buffer,0,size,position
      );

      assert.ok(bytesRead>0);

      hash.update(
        buffer.subarray(0,bytesRead)
      );

      position+=bytesRead;
    }

    const after=await handle.stat();

    assert.equal(after.size,before.size);
    assert.equal(after.mtimeMs,before.mtimeMs);
    assert.equal(after.ctimeMs,before.ctimeMs);

    return hash.digest('hex');

  }finally{
    await handle.close();
  }
}

async function inspectRelease(
  runtimeRoot,id,platform,runtime,key
){
  assert.match(id,uuid);

  const directory=join(runtimeRoot,id);

  const info=await lstat(directory);

  assert.ok(
    info.isDirectory()&&
    !info.isSymbolicLink()&&
    !(info.mode&0o022)
  );

  const bytes=await readBounded(
    join(directory,'manifest.json'),
    4*MiB
  );

  const signature=await readBounded(
    join(directory,'manifest.sig'),
    16384
  );

  assert.ok(
    verify('RSA-SHA256',bytes,key,signature),
    'Invalid historical release signature'
  );

  const manifest=JSON.parse(bytes);

  let createdAt;

  if(manifest.type==='rollBackToEmbedded'){
    const identity=
      manifest.extra?.xcenterPublication;

    assert.equal(identity?.id,id);
    assert.equal(identity.platform,platform);
    assert.equal(identity.runtimeVersion,runtime);

    createdAt=manifest.parameters.commitTime;

  }else{
    assert.equal(manifest.id,id);
    assert.equal(manifest.runtimeVersion,runtime);
    assert.equal(manifest.metadata.platform,platform);

    createdAt=manifest.createdAt;
  }

  const time=Date.parse(createdAt);

  assert.ok(Number.isFinite(time));

  return {
    id,time,bytes,signature
  };
}

async function inspectHistory(
  directory,platform,runtime,key
){
  const names=await readdir(directory);

  assert.ok(
    names.length<=4096,
    'Publication history limit exceeded'
  );

  const records=new Map();

  const timestamps=new Set();

  let highWater=-Infinity;

  for(const name of names){
    if(!uuid.test(name))continue;

    const record=await inspectRelease(
      directory,name,platform,runtime,key
    );

    assert.ok(
      !timestamps.has(record.time),
      'Conflicting historical timestamps'
    );

    timestamps.add(record.time);

    records.set(name,record);

    highWater=Math.max(
      highWater,record.time
    );
  }

  const pointer=await optionalRead(
    join(directory,'current'),
    128
  );

  const current=pointer
    ?pointer.toString('utf8').trim()
    :null;

  if(current!==null){
    assert.match(current,uuid);

    assert.ok(
      records.has(current),
      'Dangling current publication pointer'
    );
  }

  return {
    records,
    current,
    highWater
  };
}

async function installAsset(
  stagedAssets,liveAssets,name
){
  assert.match(name,assetPattern);

  const expected=name.split('.')[0];

  const source=join(stagedAssets,name);
  const target=join(liveAssets,name);

  assert.equal(
    await digestFile(source),expected,
    'Staged asset integrity mismatch'
  );

  try{
    assert.equal(
      await digestFile(target),expected,
      'Immutable production asset conflict'
    );

    return false;

  }catch(error){
    if(error.code!=='ENOENT')throw error;
  }

  const temporary=join(
    liveAssets,'.asset-'+randomUUID()
  );

  try{
    await copyFile(
      source,temporary,
      constants.COPYFILE_EXCL
    );

    assert.equal(
      await digestFile(temporary),
      expected
    );

    const handle=await open(
      temporary,'r+'
    );

    try{
      await handle.chmod(0o644);
      await handle.sync();
    }finally{
      await handle.close();
    }

    try{
      // Hard link is an atomic no-overwrite publication.
      await link(temporary,target);

    }catch(error){
      if(error.code!=='EEXIST')throw error;

      assert.equal(
        await digestFile(target),expected,
        'Immutable production asset conflict'
      );
    }

    await syncDirectory(liveAssets);

    return true;

  }finally{
    await rm(temporary,{force:true});
  }
}

export async function activateMobileCandidate({
  source,
  root,
  trustedCertificate,
  expectedFingerprint,
  expected
}){
  source=resolve(source);
  root=resolve(root);

  // The eventual deployment wrapper must control
  // this directory and the appliance deployment lock.
  // Never run against an arbitrary user-writable tree.

  assert.equal(await realpath(root),root);

  const info=await lstat(root);

  assert.ok(
    info.isDirectory()&&
    !info.isSymbolicLink()&&
    !(info.mode&0o022)
  );

  assert.ok(
    source!==root&&
    !source.startsWith(root+'/')&&
    !root.startsWith(source+'/')
  );

  const lock=join(
    root,'.activation-lock'
  );

  // Stale locks after a crash fail closed.
  // An operator must establish that no writer survives
  // before performing lock recovery.

  await mkdir(lock,{mode:0o700});

  let working;

  try{
    // Do not trust an existing staging receipt.
    // Reverify original candidate bytes each time.

    working=await mkdtemp(
      join(dirname(root),'.mobile-activation-')
    );

    const staged=join(working,'verified');

    const receipt=await stageMobileCandidate({
      source,
      destination:staged,
      trustedCertificate,
      expectedFingerprint,
      expected
    });

    const publicKey=new X509Certificate(
      trustedCertificate
    ).publicKey;

    const liveAssets=join(root,'assets');

    await ensureDirectory(liveAssets);
    await ensureDirectory(join(root,'runtimes'));

    const plan=[];

    // Preflight every runtime before changing any
    // current publication pointer.

    for(const release of receipt.releases){
      const platform=release.platform;
      const runtime=release.runtimeVersion;

      assert.ok(
        ['ios','android'].includes(platform)
      );

      assert.match(
        runtime,/^[a-f0-9]{40,64}$/
      );

      const platformRoot=join(
        root,'runtimes',platform
      );

      await ensureDirectory(platformRoot);

      const runtimeRoot=join(
        platformRoot,runtime
      );

      await ensureDirectory(runtimeRoot);

      const candidateRoot=join(
        staged,'publication','runtimes',
        platform,runtime
      );

      const candidate=await inspectRelease(
        candidateRoot,
        release.id,
        platform,
        runtime,
        publicKey
      );

      const history=await inspectHistory(
        runtimeRoot,
        platform,
        runtime,
        publicKey
      );

      const existing=history.records.get(
        candidate.id
      );

      if(existing){
        assert.ok(
          existing.bytes.equals(candidate.bytes)&&
          existing.signature.equals(
            candidate.signature
          ),
          'Existing release identity conflict'
        );

        assert.equal(
          candidate.time,
          history.highWater,
          'Older publication cannot be reactivated'
        );

      }else{
        assert.ok(
          candidate.time>history.highWater,
          'Publication timestamp must advance'
        );
      }

      plan.push({
        platform,
        runtime,
        runtimeRoot,
        candidate,
        existing:!!existing,
        previous:history.current
      });
    }

    // Install all immutable assets before finalizing
    // any manifest or changing any current pointer.

    const stagedAssets=join(
      staged,'publication','assets'
    );

    for(const name of await readdir(stagedAssets)){
      await installAsset(
        stagedAssets,liveAssets,name
      );
    }

    // Finalize both immutable release records.

    for(const item of plan){
      if(item.existing)continue;

      const temporary=await mkdtemp(
        join(item.runtimeRoot,'.pending-')
      );

      try{
        await durableWrite(
          join(temporary,'manifest.json'),
          item.candidate.bytes
        );

        await durableWrite(
          join(temporary,'manifest.sig'),
          item.candidate.signature
        );

        await chmod(temporary,0o755);
        await syncDirectory(temporary);

        await rename(
          temporary,
          join(
            item.runtimeRoot,
            item.candidate.id
          )
        );

        await syncDirectory(
          item.runtimeRoot
        );

      }finally{
        await rm(temporary,{
          recursive:true,force:true
        });
      }
    }

    // Each pointer is individually atomic.
    // Never rewind a signed publication to recover
    // from a partial multi-platform activation.
    // Re-running the identical candidate is safe.

    const activated=[];

    for(const item of plan){
      const pointer=join(
        item.runtimeRoot,'current'
      );

      if(item.previous!==item.candidate.id){
        const temporary=join(
          item.runtimeRoot,
          '.current-'+randomUUID()
        );

        try{
          await durableWrite(
            temporary,
            item.candidate.id+'\n'
          );

          await rename(temporary,pointer);

          await syncDirectory(
            item.runtimeRoot
          );

        }finally{
          await rm(temporary,{force:true});
        }
      }

      activated.push({
        platform:item.platform,
        runtimeVersion:item.runtime,
        id:item.candidate.id,
        previous:item.previous,
        alreadyCurrent:
          item.previous===item.candidate.id
      });
    }

    return {
      format:1,
      revision:receipt.revision,
      signingRun:receipt.signingRun,
      signingAttempt:receipt.signingAttempt,
      activated
    };

  }finally{
    try{
      if(working){
        await rm(working,{
          recursive:true,force:true
        });
      }
    }finally{
      await rm(lock,{
        recursive:true,force:true
      });
    }
  }
}
