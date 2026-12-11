// SPDX-License-Identifier: AGPL-3.0-only

import {
  lstat,
  open
} from 'node:fs/promises';

import {join,resolve} from 'node:path';

import {
  bundleLimits,
  sha256,
  verifyBundleManifest,
  verifyBundleAsset,
  compatibleBundle
} from './web-bundle.mjs';

export const desktopDashboardProtocol=1;

async function directory(path){
  const info=await lstat(path);

  if(!info.isDirectory()||info.isSymbolicLink())
    throw new Error('Unsafe packaged dashboard directory');
}

async function boundedRead(path,limit){
  const info=await lstat(path);

  if(!info.isFile()||
     info.isSymbolicLink()||
     info.size>limit)
    throw new Error('Unsafe packaged dashboard file');

  const handle=await open(path,'r');

  try{
    const stat=await handle.stat();

    if(!stat.isFile()||stat.size>limit)
      throw new Error('Unsafe packaged dashboard file');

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
      throw new Error('Packaged dashboard file changed');

    return bytes.subarray(0,offset);
  }finally{
    await handle.close();
  }
}

async function assetPath(root,entry){
  const parts=entry.path.split('/');
  const filename=parts.pop();

  let parent=root;

  await directory(parent);

  for(const part of parts){
    parent=join(parent,part);

    await directory(parent);
  }

  return join(parent,filename);
}

export async function inspectPackagedDashboard({
  root,
  publicKey,
  runtime,
  expectedDigest=null,
  expectedVersion=null
}){
  root=resolve(root);

  await directory(root);

  const manifestBytes=await boundedRead(
    join(root,'manifest.json'),
    bundleLimits.manifestBytes
  );

  const signature=await boundedRead(
    join(root,'manifest.sig'),
    64
  );

  const digest=sha256(manifestBytes);

  if(expectedDigest!==null&&
     digest!==expectedDigest)
    throw new Error('Packaged dashboard identity mismatch');

  const manifest=verifyBundleManifest({
    manifestBytes,
    signature,
    publicKey
  });

  if(expectedVersion!==null&&
     manifest.version!==expectedVersion)
    throw new Error('Packaged dashboard version mismatch');

  if(runtime&&
     !compatibleBundle(manifest,runtime))
    throw new Error('Incompatible packaged dashboard');

  if(manifest.compatibility.desktopProtocol!==
     desktopDashboardProtocol)
    throw new Error('Unsupported desktop dashboard protocol');

  const web=join(root,'web');

  await directory(web);

  const byPath=new Map(
    manifest.files.map(entry=>[entry.path,entry])
  );

  async function readAsset(path){
    const entry=byPath.get(path);

    if(!entry)
      throw new Error('Unlisted packaged dashboard asset');

    const bytes=await boundedRead(
      await assetPath(web,entry),
      entry.size
    );

    verifyBundleAsset(entry,bytes);

    return bytes;
  }

  // Verify everything before exposing a usable candidate.
  for(const entry of manifest.files)
    await readAsset(entry.path);

  return Object.freeze({
    source:'packaged',
    digest,
    manifest,
    directory:web,
    readAsset,

    // Return defensive copies so callers cannot mutate
    // the verified signed identity.
    signedManifest(){
      return {
        manifestBytes:Buffer.from(manifestBytes),
        signature:Buffer.from(signature)
      };
    }
  });
}
