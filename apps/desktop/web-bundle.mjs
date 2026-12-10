// SPDX-License-Identifier: AGPL-3.0-only

import {
  createHash,
  createPublicKey,
  verify
} from 'node:crypto';

export const bundleLimits=Object.freeze({
  manifestBytes:4*1024*1024,
  fileBytes:64*1024*1024,
  totalBytes:512*1024*1024,
  files:10000
});

const rootFiles=new Set([
  'index.html',
  'offline.html',
  'manifest.webmanifest',
  'metadata.json',
  'service-worker.js',
  'revision.txt'
]);

function reject(message){
  throw new Error('Invalid dashboard bundle: '+message);
}

function exactKeys(value,keys){
  return value!==null&&
    typeof value==='object'&&
    !Array.isArray(value)&&
    Object.keys(value).length===keys.length&&
    keys.every(key=>Object.hasOwn(value,key));
}

function versionParts(value){
  if(typeof value!=='string'||
     !/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(value))
    reject('unsupported version');

  return value.split('.').map(Number);
}

export function compareBundleVersions(a,b){
  const first=versionParts(a);
  const second=versionParts(b);

  for(let i=0;i<3;i++){
    if(first[i]>second[i])return 1;
    if(first[i]<second[i])return -1;
  }

  return 0;
}

export function validBundlePath(value){
  if(typeof value!=='string'||
     !value||
     value.length>512||
     !/^[A-Za-z0-9_@./-]+$/.test(value))
    return false;

  const parts=value.split('/');

  if(parts.some(part=>
    !part||
    part==='.'||
    part==='..'||
    part.length>255||
    part.endsWith('.')||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)
  ))return false;

  return rootFiles.has(value)||
    /^authnjs-[\w-]+\.(?:svg|png)$/.test(value)||
    /^(?:_expo|assets)\/.+$/.test(value);
}

export function sha256(bytes){
  if(!Buffer.isBuffer(bytes))
    reject('expected binary data');

  return createHash('sha256')
    .update(bytes)
    .digest('hex');
}

export function validateBundleManifest(value){
  if(!exactKeys(value,[
    'format','version','sequence','revision','compatibility','files'
  ])||value.format!==2)
    reject('unsupported manifest format');

  versionParts(value.version);
  validateReleaseSequence(value.sequence);

  if(!exactKeys(value.compatibility,[
    'desktopProtocol','apiProtocol'
  ])||!Object.values(value.compatibility).every(
    protocol=>Number.isSafeInteger(protocol)&&
      protocol>=1&&protocol<=65535
  ))reject('invalid compatibility metadata');

  if(typeof value.revision!=='string'||
     !/^[a-f0-9]{40}$/.test(value.revision))
    reject('invalid source revision');

  if(!Array.isArray(value.files)||
     value.files.length===0||
     value.files.length>bundleLimits.files)
    reject('invalid file count');

  let total=0;
  const paths=new Set();
  const directories=new Map();

  const files=value.files.map(entry=>{
    if(!exactKeys(entry,['path','size','sha256'])||
       !validBundlePath(entry.path))
      reject('unsafe asset path');

    const normalized=entry.path.toLowerCase();

    if(paths.has(normalized)||
       directories.has(normalized))
      reject('duplicate or conflicting asset path');

    const parts=normalized.split('/');

    for(let i=1;i<parts.length;i++){
      const directory=parts.slice(0,i).join('/');

      if(paths.has(directory))
        reject('conflicting file and directory');

      const spelling=entry.path.split('/').slice(0,i).join('/');

      if(directories.has(directory)&&
         directories.get(directory)!==spelling)
        reject('inconsistent directory spelling');

      directories.set(directory,spelling);
    }

    paths.add(normalized);

    if(!Number.isSafeInteger(entry.size)||
       entry.size<0||
       entry.size>bundleLimits.fileBytes)
      reject('invalid asset size');

    if(typeof entry.sha256!=='string'||
       !/^[a-f0-9]{64}$/.test(entry.sha256))
      reject('invalid asset digest');

    total+=entry.size;

    if(total>bundleLimits.totalBytes)
      reject('bundle exceeds size limit');

    return Object.freeze({
      path:entry.path,
      size:entry.size,
      sha256:entry.sha256
    });
  });

  if(!files.some(entry=>
    entry.path==='index.html'&&entry.size>0
  ))reject('missing dashboard entry point');

  return Object.freeze({
    format:2,
    version:value.version,
    sequence:value.sequence,
    revision:value.revision,
    compatibility:Object.freeze({
      desktopProtocol:value.compatibility.desktopProtocol,
      apiProtocol:value.compatibility.apiProtocol
    }),
    files:Object.freeze(files)
  });
}

export function verifyBundleManifest({
  manifestBytes,
  signature,
  publicKey
}){
  if(!Buffer.isBuffer(manifestBytes)||
     !manifestBytes.length||
     manifestBytes.length>bundleLimits.manifestBytes)
    reject('invalid manifest length');

  if(!Buffer.isBuffer(signature)||
     signature.length!==64)
    reject('invalid signature length');

  let key;

  try{
    key=publicKey?.type==='public'
      ?publicKey
      :createPublicKey(publicKey);
  }catch{
    reject('invalid trusted public key');
  }

  if(key.asymmetricKeyType!=='ed25519')
    reject('unsupported signing key');

  if(!verify(null,manifestBytes,key,signature))
    reject('signature verification failed');

  let value;

  try{
    value=JSON.parse(manifestBytes.toString('utf8'));
  }catch{
    reject('malformed manifest');
  }

  return validateBundleManifest(value);
}

export function verifyBundleAsset(entry,bytes){
  if(!entry||
     !validBundlePath(entry.path)||
     !Buffer.isBuffer(bytes)||
     bytes.length!==entry.size||
     sha256(bytes)!==entry.sha256)
    reject('asset integrity verification failed');

  return true;
}


// Compatibility must come from the trusted desktop runtime
// and an independently established backend protocol contract.
export function compatibleBundle(manifest,runtime){
  if(!runtime||
     !Number.isSafeInteger(runtime.desktopProtocol)||
     !Number.isSafeInteger(runtime.apiProtocol))
    return false;

  const compatibility=manifest?.compatibility;

  return !!compatibility&&
    compatibility.desktopProtocol===runtime.desktopProtocol&&
    compatibility.apiProtocol===runtime.apiProtocol;
}


export function validateReleaseSequence(value){
  if(!Number.isSafeInteger(value)||
     value<1||
     value>2147483647)
    reject('invalid release sequence');

  return value;
}

// Semantic version is the primary ordering key.
// Sequence distinguishes independent web revisions
// within the same marketing version.
export function compareBundleReleases(a,b){
  const first=validateReleaseSequence(a?.sequence);
  const second=validateReleaseSequence(b?.sequence);

  const version=compareBundleVersions(
    a.version,
    b.version
  );

  if(version!==0)return version;

  return first>second?1:first<second?-1:0;
}
