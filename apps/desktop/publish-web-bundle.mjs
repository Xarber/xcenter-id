// SPDX-License-Identifier: AGPL-3.0-only

import {
  mkdir,
  mkdtemp,
  chmod,
  realpath,
  readdir,
  lstat,
  open,
  rename,
  rmdir,
  rm
} from 'node:fs/promises';

import {join,resolve,relative,isAbsolute,sep} from 'node:path';
import {randomUUID} from 'node:crypto';

import {
  bundleLimits,
  sha256,
  compareBundleVersions,
  compareBundleReleases,
  compatibleBundle,
  validateReleaseSequence,
  verifyBundleManifest,
  verifyBundleAsset
} from './web-bundle.mjs';

import {
  buildBundleManifest,
  signBundleManifest
} from './generate-web-bundle.mjs';

const releaseInventoryLimit=4096;

function validDigest(value){
  return typeof value==='string'&&
    /^[a-f0-9]{64}$/.test(value);
}

async function checkDirectory(path){
  const info=await lstat(path);

  if(!info.isDirectory()||info.isSymbolicLink())
    throw new Error('Unsafe publication directory');
}

async function syncDirectory(path){
  if(process.platform==='win32')return;

  const handle=await open(path,'r');

  try{
    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function ensureDirectory(path,parent){
  let created=false;

  try{
    await mkdir(path,{mode:0o755});
    created=true;
  }catch(error){
    if(error.code!=='EEXIST')throw error;
  }

  await checkDirectory(path);

  if(created){
    if(process.platform!=='win32')
      await chmod(path,0o755);

    await syncDirectory(parent);
  }
}

async function readBounded(path,limit){
  const info=await lstat(path);

  if(!info.isFile()||
     info.isSymbolicLink()||
     info.size>limit)
    throw new Error('Unsafe publication file');

  const handle=await open(path,'r');

  try{
    const stat=await handle.stat();

    if(!stat.isFile()||stat.size>limit)
      throw new Error('Unsafe publication file');

    const bytes=Buffer.alloc(stat.size+1);

    let offset=0;

    while(offset<bytes.length){
      const {bytesRead}=await handle.read(
        bytes,
        offset,
        bytes.length-offset,
        offset
      );

      if(!bytesRead)break;

      offset+=bytesRead;
    }

    if(offset!==stat.size)
      throw new Error('Publication file changed');

    return bytes.subarray(0,offset);
  }finally{
    await handle.close();
  }
}

async function writeNew(path,bytes){
  const handle=await open(path,'wx',0o644);

  try{
    await handle.writeFile(bytes);

    // Published manifests and assets are public data.
    // The operator's private signing-key umask must not
    // accidentally prevent backend reads.
    if(process.platform!=='win32')
      await handle.chmod(0o644);

    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function assetPath(root,entry,create=false){
  const parts=entry.path.split('/');
  const filename=parts.pop();

  let parent=root;

  await checkDirectory(parent);

  for(const part of parts){
    const next=join(parent,part);

    if(create)
      await ensureDirectory(next,parent);
    else
      await checkDirectory(next);

    parent=next;
  }

  return join(parent,filename);
}

export async function inspectPublishedRelease({
  directory,
  digest,
  publicKey,
  verifyAssets=true
}){
  if(!validDigest(digest))
    throw new Error('Invalid published release digest');

  await checkDirectory(directory);

  const manifestBytes=await readBounded(
    join(directory,'manifest.json'),
    bundleLimits.manifestBytes
  );

  if(sha256(manifestBytes)!==digest)
    throw new Error('Published release identity mismatch');

  const signature=await readBounded(
    join(directory,'manifest.sig'),
    64
  );

  const manifest=verifyBundleManifest({
    manifestBytes,
    signature,
    publicKey
  });

  if(verifyAssets){
    const web=join(directory,'web');

    await checkDirectory(web);

    for(const entry of manifest.files){
      const path=await assetPath(web,entry);

      verifyBundleAsset(
        entry,
        await readBounded(path,entry.size)
      );
    }
  }

  return {
    digest,
    directory,
    manifest,
    manifestBytes,
    signature
  };
}

async function inventory(releases,publicKey){
  const names=await readdir(releases);

  if(names.length>releaseInventoryLimit)
    throw new Error('Release inventory exceeds limit');

  const identities=new Set();

  const entries=[];

  for(const name of names){
    // Do not guess whether an abandoned publication
    // is safe to remove. Require operator inspection.
    if(!validDigest(name))
      throw new Error(
        'Unexpected publication inventory entry'
      );

    const candidate=await inspectPublishedRelease({
      directory:join(releases,name),
      digest:name,
      publicKey,
      verifyAssets:false
    });

    const identity=
      candidate.manifest.version+':'+
      candidate.manifest.sequence;

    if(identities.has(identity))
      throw new Error('Conflicting published release identity');

    identities.add(identity);
    entries.push(candidate);
  }

  return entries.sort((a,b)=>
    compareBundleReleases(
      b.manifest,a.manifest
    )
  );
}

async function readCurrent(current,entries){
  let bytes;

  try{
    bytes=await readBounded(
      join(current,'manifest.json'),
      bundleLimits.manifestBytes
    );
  }catch(error){
    if(error.code==='ENOENT')return null;
    throw error;
  }

  const identity=sha256(bytes);

  const candidate=entries.find(
    entry=>entry.digest===identity
  );

  if(!candidate||
     !candidate.manifestBytes.equals(bytes))
    throw new Error('Current publication pointer is inconsistent');

  return candidate;
}

function allocateSequence(version,entries){
  compareBundleVersions(version,version);

  const latest=entries[0];

  if(latest&&compareBundleVersions(
    version,
    latest.manifest.version
  )<0)
    throw new Error('Publication downgrade refused');

  const previous=entries.find(
    entry=>entry.manifest.version===version
  );

  const sequence=previous
    ?previous.manifest.sequence+1
    :1;

  return validateReleaseSequence(sequence);
}

export async function publishWebBundle(options){
  return publish(options,null);
}

// A CI-signed bundle must reach the feed byte for byte. The caller supplies
// the expected identity from the verified release matrix, not the manifest.
export async function activateSignedWebBundle({
  root,exportRoot,publicKey,compatibility,digest,previousDigest,
  version,revision,sequence,manifestBytes,signature
}){
  if(!Buffer.isBuffer(manifestBytes)||manifestBytes.length>bundleLimits.manifestBytes||
     !Buffer.isBuffer(signature)||signature.length!==64||
     !validDigest(digest)||!(previousDigest===null||validDigest(previousDigest)))
    throw new Error('Invalid signed activation input');

  manifestBytes=Buffer.from(manifestBytes);
  signature=Buffer.from(signature);
  const manifest=verifyBundleManifest({manifestBytes,signature,publicKey});
  if(sha256(manifestBytes)!==digest||manifest.revision!==revision||
     manifest.version!==version||manifest.sequence!==sequence||
     !compatibleBundle(manifest,compatibility))
    throw new Error('Signed dashboard does not match approved release');

  return publish({root,exportRoot,publicKey,version,requestedSequence:sequence},
    {manifest,manifestBytes,signature,digest,previousDigest});
}

async function replaceCurrent(current,manifestBytes){
  const next=join(current,'.manifest-'+randomUUID());
  try{
    await writeNew(next,manifestBytes);
    await rename(next,join(current,'manifest.json'));
    await syncDirectory(current);
  }finally{
    await rm(next,{force:true});
  }
}

async function publish({
  root,
  exportRoot,
  version,
  revision,
  compatibility,
  privateKey,
  publicKey,
  requestedSequence
},signed){
  root=resolve(root);
  exportRoot=resolve(exportRoot);

  // The caller must provision an isolated release
  // directory before invoking this operation.
  await checkDirectory(root);
  await checkDirectory(exportRoot);

  root=await realpath(root);
  exportRoot=await realpath(exportRoot);

  function contains(parent,child){
    const rel=relative(parent,child);

    return rel===''||
      (!isAbsolute(rel)&&
       rel!=='..'&&
       !rel.startsWith('..'+sep));
  }

  if(contains(root,exportRoot)||
     contains(exportRoot,root))
    throw new Error(
      'Publication and export directories must be disjoint'
    );

  const lock=join(root,'.publication-lock');

  try{
    await mkdir(lock,{mode:0o700});
  }catch(error){
    if(error.code==='EEXIST')
      throw new Error('Release publication is locked');

    throw error;
  }

  let staging=null;

  try{
    const releases=join(root,'releases');
    const current=join(root,'current');

    await ensureDirectory(releases,root);
    await ensureDirectory(current,root);

    const entries=await inventory(
      releases,
      publicKey
    );

    const active=await readCurrent(current,entries);

    if(signed){
      const previous=active?.digest??null;
      if(previous!==signed.previousDigest&&previous!==signed.digest)
        throw new Error('Desktop feed changed after approval');
      const latest=entries[0];
      if(latest?.digest===signed.digest){
        // Interrupted after the durable release rename, or already live.
        const existing=await inspectPublishedRelease({
          directory:latest.directory,digest:latest.digest,publicKey
        });
        if(!existing.manifestBytes.equals(signed.manifestBytes)||
           !existing.signature.equals(signed.signature))
          throw new Error('Published release differs from signed input');
        if(previous!==signed.digest)await replaceCurrent(current,existing.manifestBytes);
        return existing;
      }
    }

    // Allocate from the entire signed inventory,
    // including complete releases left behind by a
    // crash before switching the current pointer.
    const minimumSequence=allocateSequence(
      version,entries
    );

    const sequence=requestedSequence===undefined
      ?minimumSequence
      :validateReleaseSequence(requestedSequence);

    if(sequence<minimumSequence)
      throw new Error(
        'Requested publication sequence is not monotonic'
      );

    const manifest=signed?.manifest??await buildBundleManifest(
      exportRoot,
      {
        version,
        sequence,
        revision,
        compatibility
      }
    );

    const {
      manifestBytes,
      signature
    }=signed??signBundleManifest(
      manifest,
      privateKey
    );

    // Independently supplied trust key. Do not trust
    // a key merely because it was derived from the
    // private key supplied to this invocation.
    verifyBundleManifest({
      manifestBytes,
      signature,
      publicKey
    });

    const digest=sha256(manifestBytes);

    const destination=join(releases,digest);

    staging=await mkdtemp(
      join(releases,'.staging-')
    );

    const web=join(staging,'web');

    await ensureDirectory(web,staging);

    for(const entry of manifest.files){
      const source=await assetPath(
        exportRoot,entry
      );

      const bytes=await readBounded(
        source,entry.size
      );

      // Refuse source changes between inventory
      // generation and publication.
      verifyBundleAsset(entry,bytes);

      const target=await assetPath(
        web,entry,true
      );

      await writeNew(target,bytes);
      await syncDirectory(join(target,'..'));
    }

    await writeNew(
      join(staging,'manifest.json'),
      manifestBytes
    );

    await writeNew(
      join(staging,'manifest.sig'),
      signature
    );

    await inspectPublishedRelease({
      directory:staging,
      digest,
      publicKey
    });

    await syncDirectory(web);

    // Keep staging private until the complete signed
    // release has passed independent verification.
    if(process.platform!=='win32')
      await chmod(staging,0o755);

    await syncDirectory(staging);

    // Never replace an existing release directory.
    try{
      await lstat(destination);
      throw new Error('Published release already exists');
    }catch(error){
      if(error.code!=='ENOENT')throw error;
    }

    // Publication is serialized by the directory lock.
    await rename(staging,destination);
    staging=null;

    await syncDirectory(releases);

    const published=await inspectPublishedRelease({
      directory:destination,
      digest,
      publicKey
    });

    // The complete immutable release exists before
    // any client can discover it through "current".
    await replaceCurrent(current,manifestBytes);

    return published;
  }finally{
    try{
      if(staging)
        await rm(staging,{
          recursive:true,
          force:true
        });
    }finally{
      await rmdir(lock);
      await syncDirectory(root);
    }
  }
}
