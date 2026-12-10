// SPDX-License-Identifier: AGPL-3.0-only

import {
  mkdir,
  mkdtemp,
  lstat,
  open,
  rename,
  rm,
  readFile
} from 'node:fs/promises';

import {
  join,
  dirname,
  basename,
  resolve
} from 'node:path';

import {pathToFileURL} from 'node:url';
import {createPublicKey} from 'node:crypto';

import {
  inspectPackagedDashboard
} from './web-bundle-packaged.mjs';

async function safeDirectory(path){
  const info=await lstat(path);

  if(!info.isDirectory()||info.isSymbolicLink())
    throw new Error('Unsafe package preparation directory');
}

async function writeNew(path,bytes){
  const handle=await open(path,'wx',0o644);

  try{
    await handle.writeFile(bytes);
    await handle.sync();
  }finally{
    await handle.close();
  }
}

export async function preparePackagedDashboard({
  releaseDirectory,
  destination,
  digest,
  publicKey,
  expectedVersion
}){
  releaseDirectory=resolve(releaseDirectory);
  destination=resolve(destination);

  if(typeof digest!=='string'||
     !/^[a-f0-9]{64}$/.test(digest))
    throw new Error('Expected canonical release digest');

  if(typeof expectedVersion!=='string'||
     !expectedVersion)
    throw new Error('Expected desktop marketing version');

  await safeDirectory(dirname(destination));

  // Never overwrite package preparation output.
  // Build runners should supply a fresh workspace.
  try{
    await lstat(destination);
    throw new Error('Package dashboard destination already exists');
  }catch(error){
    if(error.code!=='ENOENT')throw error;
  }

  const release=await inspectPackagedDashboard({
    root:releaseDirectory,
    publicKey,
    expectedDigest:digest,
    expectedVersion
  });

  const temporary=await mkdtemp(
    join(
      dirname(destination),
      '.'+basename(destination)+'-'
    )
  );

  try{
    const web=join(temporary,'web');

    await mkdir(web);

    const {
      manifestBytes,
      signature
    }=release.signedManifest();

    await writeNew(
      join(temporary,'manifest.json'),
      manifestBytes
    );

    await writeNew(
      join(temporary,'manifest.sig'),
      signature
    );

    // Copy only signed and verified assets.
    // Unlisted source files are never packaged.
    for(const entry of release.manifest.files){
      const target=join(
        web,
        ...entry.path.split('/')
      );

      await mkdir(dirname(target),{
        recursive:true
      });

      await writeNew(
        target,
        await release.readAsset(entry.path)
      );
    }

    // Reverify the complete packaged copy.
    await inspectPackagedDashboard({
      root:temporary,
      publicKey,
      expectedDigest:digest,
      expectedVersion
    });

    await rename(temporary,destination);

    return inspectPackagedDashboard({
      root:destination,
      publicKey,
      expectedDigest:digest,
      expectedVersion
    });
  }finally{
    await rm(temporary,{
      recursive:true,
      force:true
    });
  }
}

async function main(){
  const [
    releaseDirectory,
    destination,
    digest,
    publicKeyFile
  ]=process.argv.slice(2);

  if(!releaseDirectory||
     !destination||
     !digest||
     !publicKeyFile)
    throw new Error(
      'Usage: node prepare-packaged-dashboard.mjs RELEASE_DIR DESTINATION DIGEST TRUSTED_PUBLIC_KEY'
    );

  const packageConfig=JSON.parse(
    await readFile(
      new URL('./package.json',import.meta.url),
      'utf8'
    )
  );

  // This is public verification material, not the
  // production private signing key.
  const keyBytes=await readFile(publicKeyFile);

  if(keyBytes.length>16384||
     keyBytes.includes(Buffer.from('PRIVATE KEY')))
    throw new Error('Expected public verification key only');

  const publicKey=createPublicKey(keyBytes);

  const packaged=await preparePackagedDashboard({
    releaseDirectory,
    destination,
    digest,
    publicKey,
    expectedVersion:packageConfig.version
  });

  console.log(
    'Prepared dashboard version:',
    packaged.manifest.version
  );

  console.log(
    'Prepared dashboard sequence:',
    packaged.manifest.sequence
  );

  console.log(
    'Canonical digest:',
    packaged.digest
  );

  console.log(
    'Verified packaged assets:',
    packaged.manifest.files.length
  );
}

if(process.argv[1]&&
   import.meta.url===
     pathToFileURL(resolve(process.argv[1])).href){
  main().catch(error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
