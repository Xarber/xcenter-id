import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const [nativeReceipt,outputRoot,outputReceipt]=process.argv.slice(2);
assert.ok(outputReceipt);
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REF,'refs/heads/testing');
assert.equal(process.env.XID_MOBILE_UPDATE_ONLY,'true');

const receipt=JSON.parse(await readFile(nativeReceipt,'utf8'));
const revision=process.env.GITHUB_SHA;
assert.equal(receipt.signingRevision,revision);
assert.equal(receipt.revision,process.env.XID_NATIVE_SOURCE_REVISION);
assert.equal(receipt.revision,process.env.XID_APPROVED_INSTALLED_NATIVE_REVISION);
assert.equal(receipt.nativeInputsVerified,true);
assert.equal(receipt.productionDeploymentAuthorized,false);
assert.equal(receipt.updateOnlyReuseAuthorized,false);
assert.match(revision,/^[a-f0-9]{40}$/);
assert.notEqual(revision,receipt.revision);

const baseline={
  ios:process.env.XID_APPROVED_INSTALLED_IOS_RUNTIME,
  android:process.env.XID_APPROVED_INSTALLED_ANDROID_RUNTIME,
};
for(const platform of ['ios','android']){
  const original=receipt.platforms[platform];
  assert.match(original.runtimeVersion,/^[a-f0-9]{40,64}$/);
  assert.equal(original.runtimeVersion,baseline[platform]);
}

const exportEnv={...process.env,EXPO_OFFLINE:'1'};
for(const platform of ['ios','android']){
  const original=receipt.platforms[platform];
  const directory=join(outputRoot,`xcenter-id-mobile-export-${platform}-${revision}`);
  const root=join(directory,'mobile-export');
  await mkdir(directory,{recursive:true});
  if(platform==='ios'){
    execFileSync('npm',['run','prepare:ios-sharing'],{env:exportEnv,stdio:'inherit'});
    execFileSync('npm',['run','prepare:ios-audio'],{env:exportEnv,stdio:'inherit'});
    execFileSync('npm',['run','prepare:ios-music-feedback'],{env:exportEnv,stdio:'inherit'});
  }else{
    execFileSync('npm',['run','prepare:android-music-feedback'],{env:exportEnv,stdio:'inherit'});
  }
  execFileSync('npx',['--no-install','expo','export','--platform',platform,'--output-dir',root],{
    env:exportEnv,stdio:'inherit'
  });
  const client=execFileSync('npx',['--no-install','expo','config','--type','public','--json'],{env:exportEnv});
  await writeFile(join(root,'expo-client.json'),client,{flag:'wx'});
  const exportInput=join(directory,'export-input.json');
  const exportReceipt=join(directory,'export-receipt.json');
  await writeFile(exportInput,JSON.stringify({
    platform,revision,runtimeVersion:original.runtimeVersion,runtimeVerified:true,
    workflowRun:process.env.GITHUB_RUN_ID,workflowAttempt:process.env.GITHUB_RUN_ATTEMPT
  }),{flag:'wx'});
  execFileSync(process.execPath,['scripts/verify-mobile-export.mjs',root,exportInput,exportReceipt],{stdio:'inherit'});
  const {exportFiles,exportBytes}=JSON.parse(await readFile(exportReceipt,'utf8'));
  receipt.platforms[platform]={...original,exportFiles,exportBytes};
}
await writeFile(outputReceipt,JSON.stringify({
  ...receipt,nativeSourceRevision:receipt.revision,revision,updateOnlyReuseAuthorized:true
},null,2)+'\n',{flag:'wx'});
