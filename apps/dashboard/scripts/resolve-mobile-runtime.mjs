import assert from 'node:assert/strict';

import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';

const [platform,destination]=process.argv.slice(2);

assert.ok(['ios','android'].includes(platform));
assert.ok(destination);
assert.ok(!process.env.EXPO_UPDATES_FINGERPRINT_OVERRIDE,
  'Release builds must compute the Expo fingerprint from source');

const root=resolve(import.meta.dirname,'..');

const require=createRequire(import.meta.url);

const fingerprintConfig=require(
  join(root,'fingerprint.config.cjs')
);

const result=JSON.parse(
  execFileSync(
    'npx',
    [
      '--no-install','expo-updates',
      'runtimeversion:resolve',
      '--platform',platform,
      '--workflow','managed'
    ],
    {
      cwd:root,
      encoding:'utf8',
      maxBuffer:16*1024*1024
    }
  )
);

assert.match(
  result.runtimeVersion,/^[a-f0-9]{40,64}$/
);

assert.ok(
  Array.isArray(result.fingerprintSources)
);

const nativeInputs=[];
assert.equal(result.workflow,'managed');
for(const name of ['xid-file-drop','xid-protection']){
  const moduleSource=result.fingerprintSources.find(
    source=>source.type==='dir'&&source.filePath==='modules/'+name+'/'+platform
  );
  assert.ok(moduleSource?.hash,'Missing platform-specific X-Center native module '+name);
  nativeInputs.push({path:moduleSource.filePath,hash:moduleSource.hash});
}

for(const required of fingerprintConfig.extraSources){
  const found=result.fingerprintSources.find(
    source=>
      source.filePath===required.filePath&&
      typeof source.hash==='string'
  );

  assert.ok(
    found,
    'Missing native fingerprint source: '+
      required.filePath
  );

  nativeInputs.push({
    path:found.filePath,
    hash:found.hash
  });
}

const revision=execFileSync(
  'git',['rev-parse','HEAD'],
  {cwd:root,encoding:'utf8'}
).trim();

assert.match(revision,/^[a-f0-9]{40}$/);

if(process.env.GITHUB_ACTIONS==='true'){
  assert.equal(
    revision,process.env.GITHUB_SHA
  );
}

const receipt={
  format:1,
  platform,
  revision,
  runtimeVersion:result.runtimeVersion,
  workflow:result.workflow,
  requireManagedRuntime:true,
  nativeInputs,
  certificateSha256:createHash('sha256')
    .update(
      await readFile(join(
        root,'certs/mobile-update-certificate.pem'
      ))
    )
    .digest('hex'),
  publicationAuthorized:false
};

await writeFile(
  destination,
  JSON.stringify(receipt,null,2)+'\n',
  {flag:'wx'}
);

console.log(receipt);
