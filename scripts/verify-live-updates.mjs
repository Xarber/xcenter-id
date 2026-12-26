// SPDX-License-Identifier: AGPL-3.0-only
// Read-only acceptance probe. Download to memory, never install or run the assets.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,verify,X509Certificate} from 'node:crypto';
import {createBundleTransport,updateOrigin} from '../apps/desktop/web-bundle-transport.mjs';
import {sha256,verifyBundleManifest} from '../apps/desktop/web-bundle.mjs';

import {mobileRuntimeCoverage} from '../services/api/mobile-runtime-coverage.mjs';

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
async function mobile(receipt,platform,release){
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
  // Only an explicit stable request or a legacy binary can receive this release.
  assert.match(response.headers.get('vary')??'',/\bexpo-channel-name\b/i);
  const stable=await get('/mobile-updates/manifest',{...headers,'Expo-Channel-Name':'stable'});
  assert.deepEqual(await bytes(stable,4*1024*1024),raw,'Explicit stable manifest differs');
  assert.equal(stable.headers.get('expo-signature'),response.headers.get('expo-signature'));
  const other=await get('/mobile-updates/manifest',{...headers,'Expo-Channel-Name':'testing'});
  assert.equal(other.status,204,'Stable release leaked to a different channel');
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
  if(release){
    assert.equal(manifest.id,release.id,'Wrong signed edition of this release');
    assert.equal(manifest.assets.length,release.assets);
  }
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

const [ios,android,...extra]=process.argv.slice(2);
assert.ok(ios&&android&&!extra.length,'Supply --signed signing-receipt.json or the iOS and Android export receipts');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const targets=[];
if(ios==='--signed'){
  const receipt=await read(android);
  assert.equal(receipt.revision,expected);
  assert.equal(receipt.allNativeRuntimes,true,'Incomplete installer matrix');
  assert.equal(receipt.nativeInputsVerified,true,'Unverified installer matrix');
  const coverage=mobileRuntimeCoverage(receipt);
  assert.equal(receipt.releases.length,coverage.length);
  for(const entry of coverage){
    const {platform,runtimeVersion}=entry;
    const matches=receipt.releases.filter(r=>r.runtimeVersion===runtimeVersion&&r.platform===platform);
    assert.equal(matches.length,1,'Missing or ambiguous runtime in signing receipt');
    const [release]=matches;
    assert.equal(release.revision,expected);
    assert.equal(release.rollback,false,'Use the separate rollback acceptance procedure');
    targets.push({platform,receipt:{...entry,certificateSha256:receipt.certificateSha256},release});
  }
}else{
  targets.push({platform:'ios',receipt:await read(ios)},{platform:'android',receipt:await read(android)});
}
const results=await Promise.allSettled([desktop(),...targets.map(t=>mobile(t.receipt,t.platform,t.release))]);
for(const [index,result] of results.entries()){
  if(result.status==='rejected'){
    console.error(index?targets[index-1].platform+' '+targets[index-1].receipt.runtimeVersion:'Desktop',result.reason.message);
    process.exitCode=1;
  }
}
assert.equal(await revision(),expected,'Production changed during the probe');
