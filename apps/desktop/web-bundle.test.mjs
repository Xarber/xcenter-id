// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateKeyPairSync,
  sign
} from 'node:crypto';

import {
  bundleLimits,
  compareBundleVersions,
  validBundlePath,
  sha256,
  validateBundleManifest,
  verifyBundleManifest,
  verifyBundleAsset
} from './web-bundle.mjs';

// Ephemeral test keys only. No production key is
// generated, written to disk or printed.
const keys=generateKeyPairSync('ed25519');

const html=Buffer.from(
  '<html><body>Dashboard</body></html>'
);

const js=Buffer.from('console.log("dashboard")');

function entry(path,bytes){
  return {
    path,
    size:bytes.length,
    sha256:sha256(bytes)
  };
}

function fixture(){
  return {
    format:2,
    version:'1.9.13',
    sequence:1,
    revision:'a'.repeat(40),
    compatibility:{
      desktopProtocol:1,
      apiProtocol:1
    },
    files:[
      entry('index.html',html),
      entry('_expo/static/js/web/main.js',js)
    ]
  };
}

function signed(value,key=keys.privateKey){
  const manifestBytes=Buffer.from(JSON.stringify(value));

  return {
    manifestBytes,
    signature:sign(null,manifestBytes,key),
    publicKey:keys.publicKey
  };
}

test('valid signed dashboard manifest',()=>{
  const manifest=verifyBundleManifest(signed(fixture()));

  assert.equal(manifest.version,'1.9.13');
  assert.equal(manifest.files.length,2);
  assert.ok(Object.isFrozen(manifest));
  assert.ok(Object.isFrozen(manifest.files));
  assert.ok(Object.isFrozen(manifest.files[0]));
});

test('modified manifest bytes invalidate signature',()=>{
  const input=signed(fixture());

  input.manifestBytes=Buffer.from(
    input.manifestBytes.toString().replace(
      '1.9.13','1.9.14'
    )
  );

  assert.throws(
    ()=>verifyBundleManifest(input),
    /signature verification failed/
  );
});

test('untrusted signing key is rejected',()=>{
  const other=generateKeyPairSync('ed25519');

  assert.throws(
    ()=>verifyBundleManifest(
      signed(fixture(),other.privateKey)
    ),
    /signature verification failed/
  );
});

test('invalid detached signature is rejected',()=>{
  const input=signed(fixture());
  input.signature=Buffer.alloc(64);

  assert.throws(
    ()=>verifyBundleManifest(input),
    /signature verification failed/
  );
});

test('non Ed25519 public key is rejected',()=>{
  const other=generateKeyPairSync('ec',{
    namedCurve:'prime256v1'
  });

  const input=signed(fixture());
  input.publicKey=other.publicKey;

  assert.throws(
    ()=>verifyBundleManifest(input),
    /unsupported signing key/
  );
});

test('oversized manifest is rejected before parsing',()=>{
  const input=signed(fixture());

  input.manifestBytes=Buffer.alloc(
    bundleLimits.manifestBytes+1
  );

  assert.throws(
    ()=>verifyBundleManifest(input),
    /invalid manifest length/
  );
});

test('asset integrity and exact length are required',()=>{
  const manifest=verifyBundleManifest(signed(fixture()));
  const asset=manifest.files[1];

  assert.equal(verifyBundleAsset(asset,js),true);

  const corrupt=Buffer.from(js);
  corrupt[0]^=1;

  assert.throws(
    ()=>verifyBundleAsset(asset,corrupt),
    /integrity verification failed/
  );

  assert.throws(
    ()=>verifyBundleAsset(asset,js.subarray(1)),
    /integrity verification failed/
  );
});

test('reject traversal URLs and platform-specific paths',()=>{
  for(const path of [
    '../index.html',
    '/index.html',
    'assets/../index.html',
    'assets/./index.html',
    'assets//index.html',
    'assets/%2e%2e/file',
    'assets/..\\file',
    'assets/file?query',
    'assets/file#fragment',
    'https://id.xcenter.it/index.html',
    'C:/index.html',
    'assets/CON.txt',
    'assets/NUL',
    'assets/trailing.',
    'account/profile',
    'private/config.json'
  ]){
    assert.equal(validBundlePath(path),false,path);

    const manifest=fixture();
    manifest.files.push(entry(path,js));

    assert.throws(
      ()=>validateBundleManifest(manifest),
      /unsafe asset path/
    );
  }
});

test('accept existing dashboard static path families',()=>{
  for(const path of [
    'index.html',
    'offline.html',
    'manifest.webmanifest',
    'service-worker.js',
    'revision.txt',
    'authnjs-512.png',
    'authnjs-icon.svg',
    'assets/node_modules/@expo/font.ttf',
    '_expo/static/js/web/main-a123.js'
  ]){
    assert.equal(validBundlePath(path),true,path);
  }
});

test('reject case-insensitive duplicate assets',()=>{
  const manifest=fixture();

  manifest.files.push(
    entry('assets/FILE.js',js),
    entry('assets/file.js',js)
  );

  assert.throws(
    ()=>validateBundleManifest(manifest),
    /duplicate or conflicting asset path/
  );
});

test('reject conflicting files and directories',()=>{
  for(const paths of [
    ['assets/a','assets/a/b'],
    ['assets/a/b','assets/a']
  ]){
    const manifest=fixture();

    for(const path of paths)
      manifest.files.push(entry(path,js));

    assert.throws(
      ()=>validateBundleManifest(manifest),
      /conflicting/
    );
  }
});

test('dashboard entry point cannot be omitted',()=>{
  const manifest=fixture();
  manifest.files.shift();

  assert.throws(
    ()=>validateBundleManifest(manifest),
    /missing dashboard entry point/
  );
});

test('reject malformed digest and revision',()=>{
  const manifest=fixture();
  manifest.files[0].sha256='invalid';

  assert.throws(
    ()=>validateBundleManifest(manifest),
    /invalid asset digest/
  );

  const second=fixture();
  second.revision='a'.repeat(7);

  assert.throws(
    ()=>validateBundleManifest(second),
    /invalid source revision/
  );
});

test('reject oversized individual assets',()=>{
  const manifest=fixture();
  manifest.files[0].size=bundleLimits.fileBytes+1;

  assert.throws(
    ()=>validateBundleManifest(manifest),
    /invalid asset size/
  );
});

test('reject oversized cumulative bundles',()=>{
  const manifest=fixture();

  for(let i=0;i<9;i++){
    manifest.files.push({
      path:`assets/large-${i}.bin`,
      size:bundleLimits.fileBytes,
      sha256:'a'.repeat(64)
    });
  }

  assert.throws(
    ()=>validateBundleManifest(manifest),
    /bundle exceeds size limit/
  );
});

test('reject unknown manifest and asset properties',()=>{
  const manifest=fixture();
  manifest.downloadURL='https://example.com';

  assert.throws(
    ()=>validateBundleManifest(manifest),
    /unsupported manifest format/
  );

  const second=fixture();
  second.files[0].url='https://example.com';

  assert.throws(
    ()=>validateBundleManifest(second),
    /unsafe asset path/
  );
});

test('compare release versions numerically',()=>{
  assert.equal(compareBundleVersions('1.10.0','1.9.99'),1);
  assert.equal(compareBundleVersions('2.0.0','1.99.99'),1);
  assert.equal(compareBundleVersions('1.9.12','1.9.13'),-1);
  assert.equal(compareBundleVersions('1.9.13','1.9.13'),0);
});

test('reject ambiguous or unsupported release versions',()=>{
  for(const version of [
    '01.9.12',
    'v1.9.12',
    '1.9',
    '1.9.12-beta',
    '1.9.12+metadata',
    '1.9.-1',
    '1.9.9999999999'
  ]){
    assert.throws(
      ()=>compareBundleVersions(version,'1.9.12'),
      /unsupported version/
    );
  }
});


test('allow exact Expo metadata without allowing arbitrary root JSON',()=>{
  assert.equal(validBundlePath('metadata.json'),true);
  assert.equal(validBundlePath('config.json'),false);
  assert.equal(validBundlePath('package.json'),false);
  assert.equal(validBundlePath('credentials.json'),false);
  assert.equal(validBundlePath('Metadata.json'),false);
});

test('signed release sequence is mandatory and bounded',()=>{
  for(const sequence of [
    undefined,null,0,-1,1.5,'2',
    2147483648,Number.MAX_SAFE_INTEGER
  ]){
    assert.throws(
      ()=>validateBundleManifest({
        ...fixture(),sequence
      }),
      /invalid release sequence/
    );
  }

  assert.equal(
    validateBundleManifest({
      ...fixture(),sequence:2147483647
    }).sequence,
    2147483647
  );

  assert.throws(
    ()=>validateBundleManifest({
      ...fixture(),format:1
    }),
    /unsupported manifest format/
  );
});

test('release sequence changes invalidate the signature',()=>{
  const input=signed(fixture());

  input.manifestBytes=Buffer.from(
    input.manifestBytes.toString().replace(
      '"sequence":1','"sequence":2'
    )
  );

  assert.throws(
    ()=>verifyBundleManifest(input),
    /signature verification failed/
  );
});
