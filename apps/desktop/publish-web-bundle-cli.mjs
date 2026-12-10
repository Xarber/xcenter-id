// SPDX-License-Identifier: AGPL-3.0-only

import {
  createPrivateKey,
  createPublicKey
} from 'node:crypto';

import {
  open,
  lstat,
  realpath
} from 'node:fs/promises';

import {constants} from 'node:fs';

import {
  relative,
  isAbsolute,
  sep
} from 'node:path';

import {fileURLToPath} from 'node:url';

import {
  publishWebBundle
} from './publish-web-bundle.mjs';

import {
  desktopDashboardProtocol
} from './web-bundle-packaged.mjs';

const keyLimit=16384;

function contains(parent,child){
  const rel=relative(parent,child);

  return rel===''||
    (!isAbsolute(rel)&&
     rel!=='..'&&
     !rel.startsWith('..'+sep));
}

async function directory(path){
  const info=await lstat(path);

  if(!info.isDirectory()||info.isSymbolicLink())
    throw new Error('Unsafe release directory');

  return realpath(path);
}

async function keyFile(path,{privateKey=false}={}){
  const initial=await lstat(path);

  if(!initial.isFile()||
     initial.isSymbolicLink()||
     initial.size>keyLimit)
    throw new Error('Unsafe signing key file');

  const handle=await open(
    path,
    constants.O_RDONLY|
      (constants.O_NOFOLLOW??0)
  );

  try{
    const info=await handle.stat();

    if(!info.isFile()||
       info.size<1||
       info.size>keyLimit||
       info.dev!==initial.dev||
       info.ino!==initial.ino)
      throw new Error('Signing key file changed');

    if(privateKey&&(info.mode&0o077)!==0)
      throw new Error(
        'Private signing key permissions are too broad'
      );

    const bytes=Buffer.alloc(info.size+1);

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

    if(offset!==info.size)
      throw new Error('Signing key file changed');

    return bytes.subarray(0,offset);
  }finally{
    await handle.close();
  }
}

async function main(args){
  if(process.platform==='win32')
    throw new Error(
      'Use a trusted POSIX signing host with restricted key permissions'
    );

  if(args.length!==7)
    throw new Error(
      'Usage: publish-web-bundle-cli.mjs '+
      '<publication-root> <export-root> <version> '+
      '<source-revision> <api-protocol> '+
      '<private-key-file> <public-key-file>'
    );

  const [
    rootArgument,
    exportArgument,
    version,
    revision,
    protocolArgument,
    privatePath,
    publicPath
  ]=args;

  if(!/^[a-f0-9]{40}$/.test(revision))
    throw new Error('Invalid source revision');

  if(!/^[1-9]\d{0,4}$/.test(protocolArgument))
    throw new Error('Invalid API protocol');

  const apiProtocol=Number(protocolArgument);

  if(apiProtocol>65535)
    throw new Error('Invalid API protocol');

  const root=await directory(rootArgument);

  const exportRoot=await directory(
    exportArgument
  );

  if(contains(root,exportRoot)||
     contains(exportRoot,root))
    throw new Error(
      'Publication and export directories must be disjoint'
    );

  const repository=await realpath(
    fileURLToPath(
      new URL('../../',import.meta.url)
    )
  );

  const privateLocation=await realpath(
    privatePath
  );

  const publicLocation=await realpath(
    publicPath
  );

  for(const location of [
    privateLocation,
    publicLocation
  ]){
    if(contains(root,location)||
       contains(exportRoot,location))
      throw new Error(
        'Signing key files must remain outside release and export directories'
      );
  }

  if(contains(repository,privateLocation))
    throw new Error(
      'Private signing key must remain outside the repository'
    );

  const privateBytes=await keyFile(
    privatePath,
    {privateKey:true}
  );

  let privateKey;

  try{
    privateKey=createPrivateKey({
      key:privateBytes,
      format:'pem',
      type:'pkcs8'
    });
  }finally{
    privateBytes.fill(0);
  }

  const publicBytes=await keyFile(
    publicPath
  );

  if(!publicBytes.toString('utf8')
    .startsWith('-----BEGIN PUBLIC KEY-----'))
    throw new Error(
      'An independently provisioned public key is required'
    );

  const publicKey=createPublicKey({
    key:publicBytes,
    format:'pem',
    type:'spki'
  });

  if(privateKey.asymmetricKeyType!=='ed25519'||
     publicKey.asymmetricKeyType!=='ed25519')
    throw new Error('Ed25519 signing keys required');

  const derived=createPublicKey(privateKey)
    .export({
      format:'der',
      type:'spki'
    });

  const trusted=publicKey.export({
    format:'der',
    type:'spki'
  });

  if(!derived.equals(trusted))
    throw new Error(
      'Private signing key does not match trusted public key'
    );

  const published=await publishWebBundle({
    root,
    exportRoot,
    version,
    revision,

    compatibility:{
      desktopProtocol:desktopDashboardProtocol,
      apiProtocol
    },

    privateKey,
    publicKey
  });

  // Report only public release metadata.
  // Never emit signing key bytes.
  console.log(JSON.stringify({
    digest:published.digest,
    version:published.manifest.version,
    sequence:published.manifest.sequence,
    revision:published.manifest.revision,
    compatibility:published.manifest.compatibility,
    files:published.manifest.files.length,

    bytes:published.manifest.files.reduce(
      (total,file)=>total+file.size,
      0
    )
  },null,2));
}

void main(process.argv.slice(2)).catch(error=>{
  console.error(
    'Dashboard publication refused:',
    error.message
  );

  process.exitCode=1;
});
