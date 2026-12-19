// SPDX-License-Identifier: AGPL-3.0-only
// Read-only acceptance probe. Download to memory, never install or run the assets.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,verify,X509Certificate} from 'node:crypto';
import {createBundleTransport,updateOrigin} from '../apps/desktop/web-bundle-transport.mjs';
import {sha256,verifyBundleManifest} from '../apps/desktop/web-bundle.mjs';

const publicKey=await readFile(new URL('../config/desktop-dashboard-signing-public.pem',import.meta.url));
const certificate=await readFile(new URL('../apps/dashboard/certs/mobile-update-certificate.pem',import.meta.url));
async function get(path,headers={}){
  return fetch(updateOrigin+path,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
}
async function bytes(response,limit){
  assert.equal(response.status,200);
  const chunks=[];
  let length=0;
  for await(const part of response.body){
    length+=part.length;
    assert.ok(length<=limit,'Oversized update response');
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}
async function revision(){
  const value=(await bytes(await get('/revision.txt'),128)).toString().trim();
  assert.match(value,/^[a-f0-9]{40}$/);
  return value;
}
const expected=await revision();
console.log('Production',expected);
async function desktop(){
  const {apiProtocol}=await createBundleTransport({publicKey}).readCompatibility();
  const client=createBundleTransport({publicKey,runtime:{desktopProtocol:1,apiProtocol}});
  const result=await client.stageUpdate({store:{
    state:async()=>({}),
    async stage({manifestBytes,signature,readAsset}){
      const manifest=verifyBundleManifest({manifestBytes,signature,publicKey});
      const files=[...manifest.files];
      assert.ok(files.some(file=>file.path==='index.html'));
      await Promise.all(Array.from({length:4},async()=>{
        while(files.length){
          const file=files.pop();
          const data=await readAsset(file);
          if(file.path==='revision.txt')assert.equal(data.toString().trim(),manifest.revision);
        }
      }));
      console.log('Desktop signed feed',manifest.revision,manifest.version,manifest.sequence,manifest.files.length,'assets verified');
      assert.equal(manifest.revision,expected,'Desktop feed differs from production');
      return {digest:sha256(manifestBytes)};
    }
  }});
  assert.equal(result.action,'staged',result.reason);
}
async function mobile(path,platform){
  const receipt=JSON.parse(await readFile(path,'utf8'));
  assert.equal(receipt.platform,platform);
  assert.match(receipt.runtimeVersion,/^[a-f0-9]{40,64}$/);
  assert.equal(receipt.certificateSha256,sha256(certificate));
  const headers={'Expo-Platform':platform,'Expo-Runtime-Version':receipt.runtimeVersion,
    'Expo-Protocol-Version':'1','Expo-Expect-Signature':'keyid="main", alg="rsa-v1_5-sha256"',
    Accept:'application/expo+json'};
  const response=await get('/mobile-updates/manifest',headers);
  assert.equal(response.headers.get('expo-protocol-version'),'1');
  console.log(platform,receipt.runtimeVersion,response.status);
  if(response.status===204)throw Error('No matching OTA published');
  const raw=await bytes(response,4*1024*1024);
  const signature=/^sig="([a-zA-Z0-9+/=]+)", keyid="main", alg="rsa-v1_5-sha256"$/.exec(response.headers.get('expo-signature'));
  assert.ok(signature,'Missing mobile update signature');
  const cert=new X509Certificate(certificate);
  assert.ok(Date.parse(cert.validFrom)<=Date.now()&&Date.now()<Date.parse(cert.validTo));
  assert.ok(verify('RSA-SHA256',raw,cert.publicKey,Buffer.from(signature[1],'base64')));
  const manifest=JSON.parse(raw);
  assert.equal(manifest.metadata.platform,platform);
  assert.equal(manifest.runtimeVersion,receipt.runtimeVersion);
  assert.equal(manifest.metadata.revision,expected,'Mobile feed differs from production');
  assert.ok(Array.isArray(manifest.assets)&&manifest.assets.length<=4096);
  let remaining=512*1024*1024;
  for(const entry of [manifest.launchAsset,...manifest.assets]){
    assert.match(entry.hash,/^[a-zA-Z0-9_-]{43}$/);
    const digest=Buffer.from(entry.hash,'base64url').toString('hex');
    const prefix='/mobile-updates/assets/'+digest+'.';
    assert.ok(entry.url.startsWith(updateOrigin+prefix));
    const ext=entry.url.slice((updateOrigin+prefix).length);
    assert.match(ext,/^[a-z0-9]{1,12}$/);
    const data=await bytes(await get(prefix+ext),Math.min(remaining,128*1024*1024));
    remaining-=data.length;
    assert.equal(createHash('sha256').update(data).digest('base64url'),entry.hash);
  }
  console.log(platform,'signed feed and assets verified',manifest.id);
}

const [ios,android]=process.argv.slice(2);
assert.ok(ios&&android,'Supply the iOS then Android runtime receipt paths');
const results=await Promise.allSettled([desktop(),mobile(ios,'ios'),mobile(android,'android')]);
for(const [index,result] of results.entries()){
  if(result.status==='rejected'){
    console.error(['Desktop','iOS','Android'][index],result.reason.message);
    process.exitCode=1;
  }
}
assert.equal(await revision(),expected,'Production changed during the probe');
