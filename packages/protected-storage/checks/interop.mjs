// SPDX-License-Identifier: AGPL-3.0-only
// Interoperability only. The native harnesses hold disposable test keys in RAM.
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {exerciseHost} from './native-host.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {execFileSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {openProtectedVault} from '../../../services/api/protected-vault.mjs';
import {approveDevice,newDevice,pairingFingerprint,prepareVault,protectedCollection,recoveryReader,temporaryReader} from '../client.mjs';
import {createDeviceSigningKey,proveRecovery,signDeviceRevocation} from '../crypto.mjs';

const cwd=fileURLToPath(new URL('../',import.meta.url));
const {positionals:[platform],values:{simulator,emulator,signer}}=parseArgs({
  allowPositionals:true,options:{simulator:{type:'string'},emulator:{type:'string'},signer:{type:'boolean'}},
});
if(simulator!==undefined)assert.ok(simulator,'Specify the exact simulator ID.');
if(platform==='cross')assert.ok(simulator&&emulator,'Specify both --simulator and --emulator for cross-device checks.');
else assert.equal(emulator,undefined,'--emulator requires cross.');
if(signer)assert.ok(platform==='apple'&&simulator,'--signer requires an Apple simulator.');
const build=mkdtempSync(join(tmpdir(),'xid-custody-'));
let cleanupTarget;
function compile(command,args){
  const native=join(cwd,'../../apps/dashboard/modules/xid-protection');
  const files=args.map(value=>value.startsWith('apple/')?join(native,'ios/Host',value.slice(6)):
    value.startsWith('android/')?join(native,'android/src/main/java/it/xcenter/pilot',value.slice(8)):value);
  execFileSync(command,files,{cwd,timeout:120_000,stdio:['ignore','inherit','inherit']});
}

// Use a disposable emulator only. The DEX contains the fixture, never test data.
function androidEmulator(serial){
  assert.match(serial,/^emulator-[0-9]+$/);
  const sdk=process.env.ANDROID_HOME;
  assert.ok(sdk,'Set ANDROID_HOME to the installed SDK.');
  const adb=join(sdk,'platform-tools/adb'),target=['-s',serial];
  const property=name=>execFileSync(adb,[...target,'shell','getprop',name],{encoding:'utf8',timeout:10000}).trim();
  assert.equal(property('ro.kernel.qemu'),'1','Only an Android emulator can run this fixture.');
  assert.ok(Number(property('ro.build.version.sdk'))>=36,'Use an API 36 or newer emulator.');
  const jar=join(build,'classes.jar');
  compile('jar',['--create','--file',jar,'-C',build,'it']);
  compile(join(sdk,'build-tools/37.0.0/d8'),['--min-api','36','--lib',join(sdk,'platforms/android-36/android.jar'),'--output',build,jar]);
  const dir='/data/local/tmp/xid-custody-'+randomBytes(12).toString('hex');
  const dex=dir+'/check.dex';
  compile(adb,[...target,'shell','mkdir','-m','700',dir]);
  // The host scenario also writes private revision floors in its working directory.
  cleanupTarget=()=>compile(adb,[...target,'shell','rm','-r',dir]);
  compile(adb,[...target,'push',join(build,'classes.dex'),dex]);
  compile(adb,[...target,'shell','chmod','400',dex]);
  return [adb,...target,'shell','-T','cd '+dir+' && CLASSPATH='+dex+' app_process /system/bin it.xcenter.pilot.AndroidCheck'];
}

function harness(platform,simulator){
  if(platform==='apple'){
    const executable=join(build,'check');
    const args=['-swift-version','6','-warnings-as-errors','apple/VaultProtocol.swift',
      'apple/VaultCustody.swift','apple/VaultPairing.swift','apple/VaultEnrollment.swift','apple/VaultManager.swift','apple/VaultDocuments.swift','apple/VaultReview.swift','apple/VaultRevision.swift',
      'apple/VaultHost.swift','apple/VaultChannel.swift','apple/VaultText.swift',
      'checks/AppleCheck.swift','-o',executable];
    if(simulator){
      assert.match(simulator,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
      const sdk=['--sdk','iphonesimulator'];
      const path=execFileSync('xcrun',[...sdk,'--show-sdk-path'],{encoding:'utf8'}).trim();
      const arch=process.arch==='arm64'?'arm64':'x86_64';
      compile('xcrun',[...sdk,'swiftc','-sdk',path,'-module-cache-path',join(build,'swift-cache'),
        '-target',arch+'-apple-ios18.0-simulator',...(signer?['-D','XID_CHECK_APPLE_SIGNER']:[]),...args]);
      const set=process.env.XID_SIMULATOR_SET;
      return ['xcrun','simctl',...(set?['--set',set]:[]),'spawn',simulator,executable];
    }
    compile('swiftc',args);
    return [executable];
  }
  if(platform==='android'){
    compile('javac',['--release','17','-Xlint:all','-Werror','-d',build,
      'android/VaultWire.java','android/RevisionFiles.java','android/ProtectedDevice.java','android/VaultReview.java','android/VaultEnrollment.java',
      'android/VaultDocument.java','android/VaultHost.java','android/VaultChannel.java','android/VaultState.java',
      'checks/AndroidHostCheck.java','checks/AndroidCheck.java']);
    return simulator?androidEmulator(simulator):['java','-cp',build,'it.xcenter.pilot.AndroidCheck'];
  }
  throw Error('Choose apple, android or cross.');
}

// Test-only subprocess pipes carry ephemeral secrets between fixture roles.
// No secret is passed as an argument, printed or stored on disk.
async function webFixture(issuer,owner,service){
  let code;
  const {registration:r,local}=await prepareVault(issuer,async value=>code=value);
  assert.ok(service.create(owner,r.id,r.recovery,r.device,r.authority));
  const bytes=Uint8Array.from(randomBytes(128));
  const sample=await (await protectedCollection(local,'private')).write('sample',1,bytes);
  assert.ok(service.putObject(owner,sample));
  return {r,code,sample,bytes};
}

async function enrollment({scenario,issuer,owner,service,send,next,readEnvelope,transfer}){
  const session=randomBytes(32).toString('base64url');
  send(scenario,issuer,owner);
  if(scenario==='setup'){
    const code=await next(),id=await next(),device=await next(),recovery=await readEnvelope();
    const authority={signer:await next(),wrapped:await readEnvelope()};
    assert.ok(service.create(owner,id,recovery,device,authority),'Native recovery envelopes must be accepted');
    send('registered');
    const sample={device,namespace:'private',id:'sample',revision:1,envelope:await readEnvelope(),signature:await next()};
    assert.ok(service.putObject(owner,sample));
    if(transfer)return {r:{id,device,recovery,authority},code,sample,bytes:Buffer.from('initial')};
    const reader=await recoveryReader(issuer,service.info(owner),code,'private');
    assert.equal(new TextDecoder().decode(await reader.read('sample',sample)),'initial');
    reader.close();
    const replacement=await createDeviceSigningKey();
    const request=service.prepareRecovery(owner,session,{id,device:replacement.publicKey});
    const result=await proveRecovery(code,[issuer,id,'device-root'],authority,request,replacement);
    assert.ok(service.recoverDevice(owner,session,{...request,...result}));
    assert.deepEqual(service.devices(owner).map(d=>d.signer),[replacement.publicKey]);
  }else{
    const {r,code,sample,bytes}=transfer?transfer.fixture:await webFixture(issuer,owner,service);
    send(r.id,code,r.recovery.iv,r.recovery.data,r.authority.signer,r.authority.wrapped.iv,r.authority.wrapped.data);
    const device=await next();
    assert.ok(device!==r.device,'Recovery must replace the original signer');
    const request=service.prepareRecovery(owner,session,{id:r.id,device});
    assert.ok(request);
    send(request.nonce,request.expires);
    const response={...request,signature:await next(),proof:await next()};
    assert.equal(service.recoverDevice(owner,'other',response),false);
    assert.deepEqual(service.devices(owner).map(d=>d.signer),[r.device]);
    assert.ok(service.recoverDevice(owner,session,response));
    assert.equal(service.recoverDevice(owner,session,response),false);
    assert.deepEqual(service.devices(owner).map(d=>d.signer),[device]);
    send('registered',sample.envelope.iv,sample.envelope.data);
    assert.equal(await next(),createHash('sha256').update(bytes).digest('base64url'));
  }
}

const issuer='https://identity.example.test:8443';
async function exercise([executable,...args],scenario,transfer){
  const owner=transfer?.owner??randomBytes(32).toString('base64url');
  const service=transfer?.service??openProtectedVault({database:':memory:',issuer});
  const child=spawn(executable,args,{cwd:build,stdio:['pipe','pipe','inherit'],timeout:30000});
  const exited=once(child,'exit');
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const next=async()=>{
    const line=await lines.next();
    assert.ok(!line.done&&line.value,'Native test process exited early');
    return line.value;
  };
  const send=(...parts)=>child.stdin.write(parts.join('\n')+'\n');
  const readEnvelope=async()=>({version:1,iv:await next(),data:await next()});
  try{
    if(scenario==='host'){
      await exerciseHost({service,issuer,owner,next,send,platform});
      child.stdin.end();
      assert.deepEqual(await exited,[0,null]);
      console.log(platform+': trusted host round trip, membership, recovery, cancellation and lost replies passed.');
      return;
    }
    if(scenario==='setup'||scenario==='recover'){
      const fixture=await enrollment({scenario,issuer,owner,service,send,next,readEnvelope,transfer});
      child.stdin.end();
      assert.deepEqual(await exited,[0,null]);
      if(transfer)return fixture;
      console.log(platform+': '+scenario+' verified across the service and WebCrypto.');
      return;
    }
    const {registration:r,local}=await prepareVault(issuer,async code=>code);
    assert.ok(service.create(owner,r.id,r.recovery,r.device,r.authority));
    send('pair',issuer,owner,r.id,r.device);
    const target=await next(),device=await next();
    const session=randomBytes(32).toString('base64url');
    const req=service.requestDevice(owner,session,target,device);
    send(req.id,req.expires);
    const fingerprint=await next();
    assert.equal(fingerprint,await pairingFingerprint(req,r.device));
    const signature=await next();
    const accepted=await approveDevice(local,{...req,mode:'device'},fingerprint);
    assert.ok(service.approve(owner,r.device,accepted.approval,accepted.signature));
    assert.equal(service.claim(owner,req.id,'other',{signature},true),null);
    const receive=service.claim(owner,req.id,session,{signature},true);
    assert.ok(receive);
    assert.ok(!service.devices(owner).some(row=>row.signer===device));
    const proofBytes=Buffer.from(receive.signature,'base64url');
    if(scenario==='wrong-approval')proofBytes[3]^=0x40;
    send(receive.packet.sender,receive.packet.envelope.iv,receive.packet.envelope.data,
      proofBytes.toString('base64url'),scenario);
    if(scenario!=='ok'){
      assert.equal(await next(),'rejected');
      assert.ok(!service.devices(owner).some(row=>row.signer===device));
      child.stdin.end();
      assert.deepEqual(await exited,[0,null]);
      console.log(platform+': '+scenario+' rejected before enrollment.');
      return;
    }
    assert.equal(await next(),'reopened');
    assert.ok(service.claim(owner,req.id,session,{signature}));
    assert.equal(service.claim(owner,req.id,session,{signature}),null);
    const scope=await protectedCollection(local,'private');
    const bytes=Uint8Array.from(randomBytes(128));
    const sample=await scope.write('sample',1,bytes);
    assert.ok(service.putObject(owner,sample));
    send(sample.envelope.iv,sample.envelope.data);
    assert.equal(await next(),createHash('sha256').update(bytes).digest('base64url'));
    const write={device,namespace:'private',id:'sample',revision:2,
      envelope:await readEnvelope(),signature:await next()};
    assert.ok(!service.putObject(owner,{...write,id:'unrelated',revision:1}));
    assert.ok(service.putObject(owner,write));
    assert.ok(!service.putObject(owner,write));
    const updated=service.object(owner,'private','sample');
    const expected=Uint8Array.of(...bytes,42);
    assert.deepEqual(await scope.read('sample',updated,2),expected);
    send(updated.envelope.iv,updated.envelope.data);
    const reader=await temporaryReader(issuer,r.id,'private',device);
    const request=service.requestWeb(owner,'private','browser',reader.target);
    send(request.id,request.target,request.expires,await pairingFingerprint(request,device));
    const packet={sender:await next(),envelope:await readEnvelope()};
    const proof=await next();
    const grant={mode:'web',requestId:request.id,target:request.target,scope:request.scope,expiry:request.expires,packet};
    assert.ok(service.approve(owner,device,grant,proof));
    await reader.accept(request.id,service.claim(owner,request.id,'browser'));
    assert.deepEqual(await reader.read('sample',updated,2),expected);
    reader.close();
    await assert.rejects(reader.read('sample',updated,2));
    // A native writer must be able to decline a request and enroll and remove
    // another device without using a browser as its approval authority.
    const rejected=await temporaryReader(issuer,r.id,'private',device);
    const reject=service.requestWeb(owner,'private','rejected',rejected.target);
    send(reject.id,reject.target,reject.expires);
    const refusal={id:reject.id,device,signature:await next()};
    assert.ok(service.decline(owner,refusal));
    assert.equal(service.decline(owner,refusal),false);
    assert.ok(!service.pending(owner,device).some(row=>row.id===reject.id));
    rejected.close();

    const added=await newDevice(issuer,r.id,device);
    const enroll=service.requestDevice(owner,'second',added.registration.target,added.registration.device);
    const compare=await added.prepare(enroll);
    send(enroll.id,enroll.target,enroll.expires,added.registration.device,compare);
    const wrapped={sender:await next(),envelope:await readEnvelope()};
    const acceptedByNative={mode:'device',requestId:enroll.id,target:enroll.target,
      scope:enroll.scope,expiry:enroll.expires,packet:wrapped};
    const approved=await next();
    assert.ok(!service.approve(owner,device,{...acceptedByNative,mode:'web'},approved));
    assert.ok(service.approve(owner,device,acceptedByNative,approved));
    const claim=await added.claim();
    const enrolled=await added.accept(service.claim(owner,enroll.id,'second',claim,true));
    assert.ok(service.claim(owner,enroll.id,'second',claim));
    assert.deepEqual(await (await protectedCollection(enrolled,'private')).read('sample',updated,2),expected);
    const shared=await (await protectedCollection(local,'second')).write('check',1,bytes);
    assert.deepEqual(await (await protectedCollection(enrolled,'second')).read('check',shared),bytes);
    const drop=service.prepareRevocation(owner,device,added.registration.device);
    send(drop.nonce,drop.expires);
    const removal={nonce:drop.nonce,device,signature:await next()};
    assert.ok(service.revokeDevice(owner,removal));
    assert.ok(!service.revokeDevice(owner,removal));
    assert.ok(!service.devices(owner).some(row=>row.signer===added.registration.device));
    assert.ok(!service.putObject(owner,await (await protectedCollection(enrolled,'private')).write('sample',3,expected)));
    added.close();
    const revoke=service.prepareRevocation(owner,r.device,device);
    const revocation=await signDeviceRevocation(local.signing.privateKey,revoke);
    assert.ok(service.revokeDevice(owner,{nonce:revoke.nonce,device:r.device,signature:revocation}));
    assert.ok(!service.devices(owner).some(row=>row.signer===device));
    assert.equal(await next(),'forgotten');
    child.stdin.end();
    assert.deepEqual(await exited,[0,null]);
    console.log(platform+': synthetic pairing, persistence, scoped read/write, browser approval, refusal, device transfer and revocation passed.');
  }finally{
    if(child.exitCode===null&&!child.killed)child.kill();
    if(!transfer)service.close();
  }
}

// Start the replacement only after the original process has exited. It gets
// the recovery code and server envelopes, never the first device's private key.
async function transferBetween(first,second,label){
  const service=openProtectedVault({database:':memory:',issuer});
  const owner=randomBytes(32).toString('base64url');
  try{
    const fixture=await exercise(first,'setup',{service,owner});
    await exercise(second,'recover',{service,owner,fixture});
    console.log(label+': recovery, original content, session binding, replacement and replay checks passed.');
  }finally{service.close();}
}

try{
  compile(process.execPath,['native-text.mjs','--check']);
  if(platform==='cross'){
    const apple=harness('apple',simulator),android=harness('android',emulator);
    await transferBetween(apple,android,'iOS to Android');
    await transferBetween(android,apple,'Android to iOS');
  }else{
    const command=harness(platform,simulator);
    await exercise(command,'host');
    for(const scenario of ['wrong-approval','logout','ok','recover','setup'])await exercise(command,scenario);
  }
}finally{
  try{cleanupTarget?.();}finally{rmSync(build,{recursive:true,force:true});}
}
