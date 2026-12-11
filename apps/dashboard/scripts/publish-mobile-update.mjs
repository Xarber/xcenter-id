import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

import {
  lstat,
  readFile,
  realpath
} from 'node:fs/promises';

import {resolve,sep} from 'node:path';

import {
  publishMobileUpdate
} from '../../../services/api/mobile-updates.mjs';

const [
  root,exportRoot,platform,runtime,revision,keyFile
]=process.argv.slice(2);

assert.equal(process.argv.length,8);

const keyInfo=await lstat(keyFile);

assert.ok(
  keyInfo.isFile()&&
  !keyInfo.isSymbolicLink()&&
  keyInfo.size<=32768&&
  (keyInfo.mode&0o077)===0
);

const privatePath=await realpath(keyFile);

const repository=await realpath(
  new URL('../../../',import.meta.url)
);

assert.ok(
  !privatePath.startsWith(repository+sep),
  'Signing key must remain outside source control'
);

const config=JSON.parse(
  await readFile(
    new URL('../app.json',import.meta.url),
    'utf8'
  )
).expo;

assert.deepEqual(
  config.runtimeVersion,
  {policy:'fingerprint'}
);

const certificate=await readFile(
  new URL(
    '../certs/mobile-update-certificate.pem',
    import.meta.url
  )
);

const require=createRequire(import.meta.url);

const {getConfig}=require('@expo/config');

const projectRoot=fileURLToPath(
  new URL('../',import.meta.url)
);

const {exp:expoClient}=getConfig(
  projectRoot,
  {
    isPublicConfig:true,
    skipSDKVersionRequirement:true
  }
);

delete expoClient._internal;

assert.equal(
  expoClient.updates?.codeSigningCertificate,
  undefined
);

assert.equal(
  expoClient.updates?.codeSigningMetadata,
  undefined
);

const privateKey=await readFile(privatePath);

try{
  const result=await publishMobileUpdate({
    root:resolve(root),
    exportRoot:resolve(exportRoot),
    platform,
    runtime,
    revision,
    certificate,
    privateKey,

    expoClient
  });

  console.log(JSON.stringify(result,null,2));

}finally{
  privateKey.fill(0);
}
