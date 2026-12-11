import assert from 'node:assert/strict';

import {
  createHash,
  verify,
  X509Certificate
} from 'node:crypto';

import {
  constants
} from 'node:fs';

import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm
} from 'node:fs/promises';

import {
  basename,
  dirname,
  join,
  resolve
} from 'node:path';

import {pathToFileURL} from 'node:url';

const origin=
  'https://id.xcenter.it/mobile-updates/assets/';

const productionFingerprint=
  'c62a8aeea05f5e4961af7175c35271197cd3d381506bb49eab8e3af067322b30';

const uuid=
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const runtimePattern=/^[a-f0-9]{40,64}$/;

const revisionPattern=/^[a-f0-9]{40}$/;

const assetPattern=/^[a-f0-9]{64}\.[a-z0-9]{1,12}$/;

const MiB=1024*1024;

const hash=(bytes,algorithm='sha256')=>
  createHash(algorithm).update(bytes).digest('hex');

function certificateIdentity(bytes){
  const certificate=new X509Certificate(bytes);

  assert.equal(
    certificate.publicKey.asymmetricKeyType,
    'rsa'
  );

  assert.ok(
    certificate.publicKey.asymmetricKeyDetails
      .modulusLength>=2048
  );

  assert.ok(
    Date.parse(certificate.validFrom)<=Date.now()
  );

  assert.ok(
    Date.parse(certificate.validTo)>Date.now()
  );

  return {
    certificate,
    fingerprint:hash(
      certificate.publicKey.export({
        format:'der',
        type:'spki'
      })
    )
  };
}

async function inventory(root){
  const files=new Map();

  let entries=0;
  let total=0;

  async function visit(directory,relative=''){
    const children=await readdir(directory,{
      withFileTypes:true
    });

    for(const child of children){
      entries++;

      assert.ok(
        entries<=10000,
        'Candidate contains too many entries'
      );

      assert.match(
        child.name,/^[A-Za-z0-9._-]+$/
      );

      assert.ok(
        child.name!=='.'&&child.name!=='..'
      );

      const name=relative
        ?relative+'/'+child.name
        :child.name;

      assert.ok(
        name.length<=512&&
        name.split('/').length<=8
      );

      const path=join(root,name);

      const info=await lstat(path);

      assert.ok(
        !info.isSymbolicLink(),
        'Symlink refused: '+name
      );

      if(info.isDirectory()){
        await visit(path,name);

      }else{
        assert.ok(
          info.isFile()&&
          info.nlink===1,
          'Invalid candidate file: '+name
        );

        assert.ok(
          info.size<=128*MiB,
          'Candidate file too large'
        );

        total+=info.size;

        assert.ok(
          total<=1040*MiB,
          'Candidate exceeds total size limit'
        );

        files.set(name,{
          size:info.size,
          dev:info.dev,
          ino:info.ino
        });
      }
    }
  }

  await visit(root);

  return {files,total};
}

async function openCandidate(root,name,files,max){
  const observed=files.get(name);

  assert.ok(
    observed&&observed.size<=max,
    'Missing or oversized candidate file: '+name
  );

  const path=join(root,name);

  assert.equal(
    await realpath(path),
    path,
    'Candidate path changed or became a symlink'
  );

  const handle=await open(
    path,
    constants.O_RDONLY|
      (constants.O_NOFOLLOW||0)
  );

  try{
    const info=await handle.stat();

    assert.ok(
      info.isFile()&&
      info.nlink===1&&
      info.dev===observed.dev&&
      info.ino===observed.ino&&
      info.size===observed.size
    );

    return {handle,info};

  }catch(error){
    await handle.close();
    throw error;
  }
}

function sameFile(before,after){
  return (
    before.dev===after.dev&&
    before.ino===after.ino&&
    before.size===after.size&&
    before.mtimeMs===after.mtimeMs&&
    before.ctimeMs===after.ctimeMs
  );
}

async function readBounded(root,name,files,max){
  const {handle,info}=await openCandidate(
    root,name,files,max
  );

  try{
    const bytes=await handle.readFile();

    assert.equal(bytes.length,info.size);

    assert.ok(
      sameFile(info,await handle.stat())
    );

    return bytes;

  }finally{
    await handle.close();
  }
}

async function durableWrite(path,bytes){
  const handle=await open(path,'wx',0o600);

  try{
    await handle.writeFile(bytes);
    await handle.sync();

  }finally{
    await handle.close();
  }
}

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

function checkAsset(asset,launch){
  assert.ok(
    asset&&typeof asset==='object'
  );

  assert.equal(
    typeof asset.url,'string'
  );

  assert.ok(
    asset.url.startsWith(origin)
  );

  const filename=asset.url.slice(origin.length);

  assert.match(filename,assetPattern);

  const [digest,extension]=filename.split('.');

  assert.equal(
    asset.hash,
    Buffer.from(digest,'hex')
      .toString('base64url')
  );

  assert.match(asset.key,/^[a-f0-9]{32}$/);

  assert.match(
    asset.contentType,
    /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/
  );

  if(launch){
    assert.equal(
      asset.contentType,
      'application/javascript'
    );

    assert.equal(extension,'bundle');

  }else{
    assert.equal(
      asset.fileExtension,'.'+extension
    );
  }

  return {
    name:'publication/assets/'+filename,
    sha256:digest,
    md5:asset.key
  };
}

async function copyAsset(
  source,stage,entry,files
){
  const {handle,info}=await openCandidate(
    source,entry.name,files,128*MiB
  );

  let output;

  try{
    output=await open(
      join(stage,entry.name),
      'wx',0o600
    );

    const sha256=createHash('sha256');
    const md5=createHash('md5');

    const buffer=Buffer.allocUnsafe(MiB);

    let position=0;

    while(position<info.size){
      const size=Math.min(
        buffer.length,
        info.size-position
      );

      const {bytesRead}=await handle.read(
        buffer,0,size,position
      );

      assert.ok(bytesRead>0);

      const bytes=buffer.subarray(
        0,bytesRead
      );

      sha256.update(bytes);
      md5.update(bytes);

      let written=0;

      while(written<bytes.length){
        const result=await output.write(
          bytes,
          written,
          bytes.length-written,
          position+written
        );

        assert.ok(result.bytesWritten>0);

        written+=result.bytesWritten;
      }

      position+=bytesRead;
    }

    assert.ok(
      sameFile(info,await handle.stat()),
      'Candidate asset changed during copy'
    );

    assert.equal(
      sha256.digest('hex'),
      entry.sha256,
      'Asset SHA-256 mismatch'
    );

    assert.equal(
      md5.digest('hex'),
      entry.md5,
      'Expo asset key mismatch'
    );

    await output.sync();

    return info.size;

  }finally{
    try{
      if(output)await output.close();

    }finally{
      await handle.close();
    }
  }
}

export async function stageMobileCandidate({
  source,
  destination,
  trustedCertificate,
  expectedFingerprint,
  expected
}){
  assert.ok(
    revisionPattern.test(expected.revision)
  );

  assert.ok(
    revisionPattern.test(expected.signingRevision)
  );

  assert.match(
    expected.version,/^[0-9]+\.[0-9]+\.[0-9]+$/
  );

  for(const field of [
    'sourceRun',
    'sourceAttempt',
    'signingRun',
    'signingAttempt'
  ]){
    assert.match(
      expected[field],/^[1-9][0-9]*$/
    );
  }

  const trust=certificateIdentity(
    trustedCertificate
  );

  assert.equal(
    trust.fingerprint,
    expectedFingerprint,
    'Unexpected trusted signing identity'
  );

  source=resolve(source);
  destination=resolve(destination);

  assert.equal(await realpath(source),source);

  assert.ok(
    (await lstat(source)).isDirectory()
  );

  const parent=dirname(destination);

  assert.equal(await realpath(parent),parent);

  assert.ok(
    (await lstat(parent)).isDirectory()
  );

  assert.ok(
    !destination.startsWith(source+'/')&&
    !source.startsWith(destination+'/')&&
    source!==destination
  );

  const {files}=await inventory(source);

  const read=(name,max=4*MiB)=>
    readBounded(source,name,files,max);

  const receiptBytes=await read(
    'signing-receipt.json'
  );

  const receipt=JSON.parse(receiptBytes);

  assert.equal(receipt.format,1);

  for(const field of [
    'revision',
    'signingRevision',
    'version',
    'sourceRun',
    'sourceAttempt',
    'signingRun',
    'signingAttempt'
  ]){
    assert.equal(
      receipt[field],
      expected[field],
      'Candidate provenance mismatch: '+field
    );
  }

  assert.equal(
    receipt.nativeInputsVerified,true
  );

  assert.equal(
    receipt.productionDeploymentAuthorized,false
  );

  assert.equal(
    receipt.publicKeyFingerprint,
    trust.fingerprint
  );

  const certificateBytes=await read(
    'certificate.pem',64*1024
  );

  const supplied=certificateIdentity(
    certificateBytes
  );

  assert.deepEqual(
    supplied.certificate.raw,
    trust.certificate.raw,
    'Candidate certificate differs from trusted certificate'
  );

  assert.equal(
    hash(certificateBytes),
    receipt.certificateSha256
  );

  assert.ok(
    Array.isArray(receipt.releases)&&
    receipt.releases.length===2
  );

  const allowed=new Set([
    'certificate.pem',
    'signing-receipt.json'
  ]);

  const records=[];
  const assets=new Map();

  for(const platform of ['ios','android']){
    const matching=receipt.releases.filter(
      release=>release.platform===platform
    );

    assert.equal(matching.length,1);

    const release=matching[0];

    assert.match(release.id,uuid);

    assert.match(
      release.runtimeVersion,runtimePattern
    );

    assert.equal(
      release.revision,expected.revision
    );

    assert.equal(release.rollback,false);

    assert.equal(
      receipt.platforms[platform].runtimeVersion,
      release.runtimeVersion
    );

    const target=platform==='ios'
      ?'ios-device'
      :'android-apk';

    assert.equal(
      receipt.nativeRuntimeTargets[target]
        .runtimeVersion,
      release.runtimeVersion,
      'Installed native runtime mismatch'
    );

    const root=
      'publication/runtimes/'+platform+
      '/'+release.runtimeVersion;

    const current=root+'/current';

    const manifestPath=
      root+'/'+release.id+'/manifest.json';

    const signaturePath=
      root+'/'+release.id+'/manifest.sig';

    const pointer=await read(current,128);

    assert.equal(
      pointer.toString('utf8'),
      release.id+'\n'
    );

    const bytes=await read(manifestPath);

    const signature=await read(
      signaturePath,16384
    );

    assert.ok(
      verify(
        'RSA-SHA256',
        bytes,
        trust.certificate.publicKey,
        signature
      ),
      'Invalid signed mobile manifest'
    );

    const manifest=JSON.parse(bytes);

    assert.equal(manifest.id,release.id);

    assert.equal(
      manifest.runtimeVersion,
      release.runtimeVersion
    );

    assert.equal(
      manifest.metadata.platform,platform
    );

    assert.equal(
      manifest.metadata.revision,
      expected.revision
    );

    assert.equal(
      manifest.createdAt,release.createdAt
    );

    const created=Date.parse(
      manifest.createdAt
    );

    assert.ok(Number.isFinite(created));

    assert.ok(
      created<=Date.now()+5*60*1000,
      'Manifest timestamp is too far in the future'
    );

    assert.equal(
      manifest.extra.expoClient.version,
      expected.version
    );

    assert.equal(
      manifest.extra.expoClient.updates.url,
      'https://id.xcenter.it/mobile-updates/manifest'
    );

    assert.ok(
      Array.isArray(manifest.assets)&&
      manifest.assets.length<=4096
    );

    assert.equal(
      manifest.assets.length,
      release.assets
    );

    let total=0;

    const localKeys=new Set();

    for(const [index,asset] of [
      manifest.launchAsset,
      ...manifest.assets
    ].entries()){
      const entry=checkAsset(
        asset,index===0
      );

      assert.ok(
        !localKeys.has(entry.md5),
        'Duplicate manifest asset key'
      );

      localKeys.add(entry.md5);

      const info=files.get(entry.name);

      assert.ok(
        info,
        'Referenced asset missing'
      );

      total+=info.size;

      assert.ok(total<=512*MiB);

      if(assets.has(entry.name)){
        assert.deepEqual(
          assets.get(entry.name),entry
        );
      }else{
        assets.set(entry.name,entry);
      }

      allowed.add(entry.name);
    }

    // Publisher receipts may count deduplicated
    // input assets more than once.
    assert.ok(
      Number.isSafeInteger(release.bytes)&&
      release.bytes>=total&&
      release.bytes<=512*MiB
    );

    for(const name of [
      current,manifestPath,signaturePath
    ]){
      allowed.add(name);
    }

    records.push({
      platform,
      runtimeVersion:release.runtimeVersion,
      id:release.id,
      createdAt:manifest.createdAt,
      manifestSha256:hash(bytes),
      signatureSha256:hash(signature),
      files:[
        [current,pointer],
        [manifestPath,bytes],
        [signaturePath,signature]
      ]
    });
  }

  assert.deepEqual(
    [...files.keys()].sort(),
    [...allowed].sort(),
    'Unexpected or missing candidate files'
  );

  const lock=destination+'.lock';

  await mkdir(lock,{mode:0o700});

  let stage;

  try{
    try{
      await lstat(destination);

      throw new Error(
        'Staging destination already exists'
      );

    }catch(error){
      if(error.code!=='ENOENT')throw error;
    }

    stage=await mkdtemp(
      join(parent,'.mobile-candidate-')
    );

    const directories=new Set([stage]);

    async function prepareDirectory(path){
      if(directories.has(path))return;

      await prepareDirectory(dirname(path));

      await mkdir(path,{mode:0o700});

      directories.add(path);
    }

    const output=async(name,bytes)=>{
      const path=join(stage,name);

      await prepareDirectory(
        dirname(path)
      );

      await durableWrite(path,bytes);
    };

    let total=0;

    for(const asset of assets.values()){
      await prepareDirectory(
        dirname(join(stage,asset.name))
      );

      total+=await copyAsset(
        source,stage,asset,files
      );
    }

    for(const record of records){
      for(const [name,bytes] of record.files){
        await output(name,bytes);
      }
    }

    await output(
      'certificate.pem',certificateBytes
    );

    await output(
      'signing-receipt.json',receiptBytes
    );

    const result={
      format:1,
      ...expected,
      certificateFingerprint:
        trust.fingerprint,
      signingReceiptSha256:
        hash(receiptBytes),
      assets:assets.size,
      assetBytes:total,
      releases:records.map(
        ({files,...record})=>record
      ),
      verifiedAt:new Date().toISOString(),
      productionDeploymentAuthorized:false
    };

    await output(
      'staging-receipt.json',
      JSON.stringify(result,null,2)+'\n'
    );

    for(const directory of [
      ...directories
    ].sort((a,b)=>b.length-a.length)){
      await syncDirectory(directory);
    }

    await rename(stage,destination);

    stage=undefined;

    await syncDirectory(parent);

    return result;

  }finally{
    try{
      if(stage){
        await rm(stage,{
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

if(
  process.argv[1]&&
  import.meta.url===
    pathToFileURL(resolve(process.argv[1])).href
){
  const [
    source,
    destination,
    certificatePath,
    revision,
    signingRevision,
    version,
    sourceRun,
    sourceAttempt,
    signingRun,
    signingAttempt
  ]=process.argv.slice(2);

  assert.equal(process.argv.length,12);

  const certificateInfo=await lstat(
    certificatePath
  );

  assert.ok(
    certificateInfo.isFile()&&
    !certificateInfo.isSymbolicLink()&&
    certificateInfo.size<=64*1024
  );

  const result=await stageMobileCandidate({
    source,
    destination,
    trustedCertificate:
      await readFile(certificatePath),
    expectedFingerprint:productionFingerprint,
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

  console.log(
    'Private candidate staged; production not activated.'
  );
}
