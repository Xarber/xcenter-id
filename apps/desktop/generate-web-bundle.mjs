// SPDX-License-Identifier: AGPL-3.0-only

import {
  lstat,
  readdir,
  readFile
} from 'node:fs/promises';

import {join,resolve} from 'node:path';

import {
  createPrivateKey,
  createPublicKey,
  sign
} from 'node:crypto';

import {
  bundleLimits,
  validBundlePath,
  sha256,
  validateBundleManifest,
  verifyBundleManifest
} from './web-bundle.mjs';

export async function buildBundleManifest(root,metadata){
  root=resolve(root);

  const rootInfo=await lstat(root);

  if(!rootInfo.isDirectory()||rootInfo.isSymbolicLink())
    throw new Error('Invalid web export root');

  const files=[];
  let total=0;

  async function visit(directory,prefix=''){
    const entries=await readdir(directory,{
      withFileTypes:true
    });

    for(const entry of entries){
      const relative=prefix+entry.name;
      const path=join(directory,entry.name);

      const info=await lstat(path);

      if(info.isSymbolicLink())
        throw new Error('Symlink in web export: '+relative);

      if(info.isDirectory()){
        if(relative!=='assets'&&
           relative!=='_expo'&&
           !validBundlePath(relative+'/placeholder'))
          throw new Error('Unexpected export directory: '+relative);

        await visit(path,relative+'/');
        continue;
      }

      if(!info.isFile()||!validBundlePath(relative))
        throw new Error('Unexpected export file: '+relative);

      if(files.length>=bundleLimits.files||
         info.size>bundleLimits.fileBytes||
         total+info.size>bundleLimits.totalBytes)
        throw new Error('Web export exceeds bundle limits');

      const bytes=await readFile(path);

      if(bytes.length!==info.size)
        throw new Error('Export changed during generation: '+relative);

      files.push({
        path:relative,
        size:bytes.length,
        sha256:sha256(bytes)
      });

      total+=bytes.length;
    }
  }

  await visit(root);

  files.sort((a,b)=>
    a.path<b.path?-1:a.path>b.path?1:0
  );

  return validateBundleManifest({
    format:2,
    version:metadata.version,
    sequence:metadata.sequence,
    revision:metadata.revision,
    compatibility:metadata.compatibility,
    files
  });
}

export function signBundleManifest(manifest,privateKey){
  const validated=validateBundleManifest(manifest);

  const key=privateKey?.type==='private'
    ?privateKey
    :createPrivateKey(privateKey);

  if(key.asymmetricKeyType!=='ed25519')
    throw new Error('Bundle signing requires Ed25519');

  // Sign exact UTF-8 bytes, not a reconstructed
  // manifest obtained from an untrusted source.
  const manifestBytes=Buffer.from(
    JSON.stringify(validated)+'\n',
    'utf8'
  );

  const signature=sign(null,manifestBytes,key);

  // Immediately verify the signed result.
  verifyBundleManifest({
    manifestBytes,
    signature,
    publicKey:createPublicKey(key)
  });

  return {manifestBytes,signature};
}
