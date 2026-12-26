import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {
  acceptDeviceHandoff,createDeviceSigningKey,createDeviceStorageKey,createHandoffKey,
  createVault,recoverVault,deriveVaultScope,decryptObject,encryptObject,signApproval,signDeviceClaim,signDeviceRevocation,signObjectWrite,wrapDeviceHandoff,
} from '../../packages/protected-storage/crypto.mjs';
import {openProtectedVault} from './protected-vault.mjs';

test('pilot stores opaque ciphertext and gates app data and web approval on current authorization',async t=>{
  let now=1000,appAllowed=false;
  const issuer='https://identity.example.test',owner='fixture-account';
  const service=openProtectedVault({database:':memory:',issuer,now:()=>now,
    canProtectAppData:(account,app)=>appAllowed&&account===owner&&app==='fixture-app'});
  t.after(()=>service.close());
  const id=randomBytes(32).toString('base64url');
  const first=await createDeviceSigningKey(), wrong=await createDeviceSigningKey();
  const storage=await createDeviceStorageKey(), browser=await createDeviceStorageKey();
  const recoveryScope=[issuer,id,'device-root'];
  const vault=await createVault(recoveryScope,storage);
  assert.equal(service.create(owner,id,vault.recoveryEnvelope,first.publicKey),true);
  assert.equal(service.create(owner,id,vault.recoveryEnvelope,wrong.publicKey),false);
  assert.equal(service.info('other'),null);
  const scope=[issuer,id,'fixture-app'];
  const appVault=await deriveVaultScope(storage,vault.deviceEnvelope,recoveryScope,scope[2]);
  const revisionScope=[...scope,'fixture-object','1'];
  const plain=new TextEncoder().encode('synthetic private record');
  const envelope=await encryptObject(appVault.key,plain,revisionScope);
  const signature=await signObjectWrite(first.privateKey,revisionScope,envelope);
  const object={namespace:'fixture-app',id:'fixture-object',revision:1,envelope,signature,device:first.publicKey};
  assert.equal(service.putObject(owner,object),false);
  appAllowed=true;
  assert.equal(service.putObject(owner,{...object,device:wrong.publicKey}),false);
  assert.equal(service.putObject(owner,object),true);
  assert.equal(service.putObject(owner,object),false);
  const copy=service.object(owner,object.namespace,object.id);
  assert.equal(copy.revision,1);
  assert.deepEqual(copy.envelope,envelope);
  assert.match(copy.sha256,/^[a-f0-9]{64}$/);
  assert.equal(service.object('other',object.namespace,object.id),null);
  const receiver=await createHandoffKey();
  const session='browser-session';
  const request=service.requestWeb(owner,'fixture-app',session,receiver.publicKey);
  const packet=await wrapDeviceHandoff({deviceKey:storage,deviceEnvelope:appVault.deviceEnvelope,recipient:receiver.publicKey,scope,requestId:request.id});
  const approval={scope,requestId:request.id,target:request.target,mode:'web',expiry:request.expires,packet};
  const approveSignature=await signApproval(first.privateKey,approval);
  assert.equal(service.approve(owner,wrong.publicKey,approval,approveSignature),false);
  assert.equal(service.approve(owner,first.publicKey,{...approval,target:(await createHandoffKey()).publicKey},approveSignature),false);
  assert.equal(service.approve(owner,first.publicKey,approval,approveSignature),true);
  assert.equal(service.approve(owner,first.publicKey,approval,approveSignature),false);
  assert.equal(service.claim(owner,request.id,'wrong-session'),null);
  appAllowed=false;
  assert.equal(service.object(owner,object.namespace,object.id),null);
  assert.equal(service.claim(owner,request.id,session),null);
  appAllowed=true;
  const granted=service.claim(owner,request.id,session);
  assert.equal(service.claim(owner,request.id,session),null);
  const accepted=await acceptDeviceHandoff({deviceKey:browser,recipient:receiver,packet:granted.packet,scope,requestId:request.id});
  assert.deepEqual(await decryptObject(accepted.key,copy.envelope,revisionScope),plain);
  const recovered=await recoverVault(vault.recoveryKey,service.info(owner).recovery,recoveryScope,browser);
  const recoveredApp=await deriveVaultScope(browser,recovered.deviceEnvelope,recoveryScope,scope[2]);
  assert.deepEqual(await decryptObject(recoveredApp.key,copy.envelope,revisionScope),plain);
  const unrelated=await deriveVaultScope(browser,recovered.deviceEnvelope,recoveryScope,'other-app');
  await assert.rejects(decryptObject(unrelated.key,copy.envelope,revisionScope));

  const newDevice=await createDeviceSigningKey();
  assert.equal(service.requestWeb(owner,'device-root',session,receiver.publicKey),null);
  assert.equal(service.requestDevice(owner,session,receiver.publicKey,first.publicKey),null);
  const enrollment=service.requestDevice(owner,session,receiver.publicKey,newDevice.publicKey);
  assert.ok(service.pending(owner,first.publicKey).find(row=>row.id===enrollment.id));
  assert.deepEqual(service.pending(owner,wrong.publicKey),[]);
  const enrollmentPacket=await wrapDeviceHandoff({deviceKey:storage,deviceEnvelope:vault.deviceEnvelope,
    recipient:receiver.publicKey,scope:enrollment.scope,deviceScope:recoveryScope,requestId:enrollment.id});
  const enrollmentApproval={scope:enrollment.scope,requestId:enrollment.id,target:enrollment.target,mode:'device',
    expiry:enrollment.expires,packet:enrollmentPacket};
  assert.equal(service.approve(owner,first.publicKey,enrollmentApproval,await signApproval(first.privateKey,enrollmentApproval)),true);
  assert.equal(service.claim(owner,enrollment.id,session),null);
  const claim=await signDeviceClaim(newDevice.privateKey,enrollment.scope,enrollment.id,enrollment.target);
  const received=service.claim(owner,enrollment.id,session,{signature:claim});
  assert.ok(received);
  const enrolled=await acceptDeviceHandoff({deviceKey:browser,recipient:receiver,packet:received.packet,
    scope:enrollment.scope,deviceScope:recoveryScope,requestId:enrollment.id});
  const recoveryObject=[...recoveryScope,'example','1'];
  const protectedFile=await encryptObject(vault.key,plain,recoveryObject);
  assert.deepEqual(await decryptObject(enrolled.key,protectedFile,recoveryObject),plain);
  assert.equal(service.claim(owner,enrollment.id,session,{signature:claim}),null);
  const revoke=service.prepareRevocation(owner,first.publicKey,newDevice.publicKey);
  assert.equal(service.prepareRevocation(owner,first.publicKey,first.publicKey),null);
  const signatureRevoke=await signDeviceRevocation(first.privateKey,revoke);
  assert.equal(service.revokeDevice(owner,{nonce:revoke.nonce,device:wrong.publicKey,signature:signatureRevoke}),false);
  assert.equal(service.revokeDevice(owner,{nonce:revoke.nonce,device:first.publicKey,signature:signatureRevoke}),true);
  assert.equal(service.revokeDevice(owner,{nonce:revoke.nonce,device:first.publicKey,signature:signatureRevoke}),false);
  assert.deepEqual(service.devices(owner).map(device=>device.signer),[first.publicKey]);
  assert.deepEqual(service.pending(owner,newDevice.publicKey),[]);
  const expired=service.requestWeb(owner,'private',session,receiver.publicKey);
  now=expired.expires;
  assert.equal(service.claim(owner,expired.id,session),null);
  service.removeOwner(owner);
  assert.equal(service.info(owner),null);
});

test('pilot HTTP routes require an authenticated account, mutation intent and recent confirmation',async t=>{
  const {createServer}=await import('node:http');
  const {once}=await import('node:events');
  const {protectedVaultRoute}=await import('./protected-vault-route.mjs');
  const issuer='https://identity.example.test';
  const service=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>false});
  const route=protectedVaultRoute({vault:service,accounts:{
    current:req=>req.headers.authorization==='fixture'?{owner:'test-owner',hash:'test-session'}:null,
    username:owner=>owner==='test-owner'?'owner.test':undefined,
    allowsMutation:req=>req.headers.origin===issuer,recentlyConfirmed:req=>req.headers['x-fixture-step-up']==='1',
  }});
  const server=createServer((req,res)=>void route(req,res,new URL(req.url,issuer))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));service.close();});
  const base='http://127.0.0.1:'+server.address().port+'/account/protected-vault';
  const cookie={authorization:'fixture'};
  const mutation={...cookie,origin:issuer,'content-type':'application/json','x-authnjs-request':'account-consent'};
  const id=randomBytes(32).toString('base64url');
  const device=await createDeviceSigningKey();
  const sealed=await createVault([issuer,id,'device-root']);
  const init=JSON.stringify({id,recovery:sealed.recoveryEnvelope,device:device.publicKey});
  const start=headers=>fetch(base+'/initialize',{method:'POST',headers,body:init});
  assert.equal((await fetch(base)).status,401);
  assert.equal((await start({...mutation,origin:'https://another.example.test'})).status,403);
  assert.equal((await start(mutation)).status,403);
  assert.equal((await start({...mutation,'x-fixture-step-up':'1'})).status,201);
  assert.equal((await start({...mutation,'x-fixture-step-up':'1'})).status,409);
  const response=await fetch(base,{headers:cookie});
  assert.deepEqual(await response.json(),{vault:{id,recovery:sealed.recoveryEnvelope}});
  const {account}=await (await fetch(base+'/binding',{headers:cookie})).json();
  const review=(headers,body={})=>fetch(base+'/review-state',{method:'POST',headers:{...mutation,...headers},body:JSON.stringify(body)});
  const bound={'x-xid-vault-account':account,'x-fixture-step-up':'1'};
  assert.equal((await review({'x-xid-vault-account':account})).status,403);
  assert.equal((await review({'x-fixture-step-up':'1'})).status,400);
  assert.equal((await review({...bound,'x-xid-vault-account':'other'})).status,409);
  assert.equal((await review(bound,{owner:'test-owner'})).status,400);
  assert.equal((await review(bound,{device:'wrong'})).status,409);
  const target=await createHandoffKey();
  const read=service.requestWeb('test-owner','private','web',target.publicKey);
  const first=await (await review(bound)).json();
  assert.equal(first.username,'owner.test');
  assert.equal(first.account,account);
  assert.equal(first.vault.id,id);
  assert.deepEqual(first.requests,[]);
  assert.deepEqual(first.devices.map(entry=>entry.signer),[device.publicKey]);
  const decision=await review(bound,{device:device.publicKey});
  assert.equal(decision.headers.get('cache-control'),'no-store');
  assert.deepEqual((await decision.json()).requests,[{...read,mode:'web'}]);
  assert.equal(response.headers.get('cache-control'),'no-store');
});

import {prepareVault,protectedCollection,temporaryReader} from '../../packages/protected-storage/client.mjs';
test('protected client verifies recovery before registration and limits temporary reads to the approved collection',async t=>{
  const issuer='https://identity.example.test',owner='synthetic';
  const service=openProtectedVault({database:':memory:',issuer,canProtectAppData:(_,app)=>app==='app-one'});
  t.after(()=>service.close());
  await assert.rejects(prepareVault(issuer,()=> 'wrong'));
  let saved;
  const {registration,local}=await prepareVault(issuer,key=>(saved=key));
  const {id,recovery,device}=registration;
  assert.equal(JSON.stringify(registration).includes(saved),false);
  assert.equal(local.storage.extractable,false);
  assert.equal(local.signing.privateKey.extractable,false);
  assert.ok(service.create(owner,id,recovery,device));
  const app=await protectedCollection(structuredClone(local),'app-one');
  const plain=new TextEncoder().encode('private fixture');
  const write=await app.write('first',1,plain);
  assert.ok(service.putObject(owner,write));
  const record=service.object(owner,'app-one','first');
  assert.deepEqual(await app.read('first',record),plain);
  await assert.rejects(app.read('other',record));
  await assert.rejects(app.read('first',{...record,revision:2}));
  assert.throws(()=>app.read('first',record,2));
  await assert.rejects(protectedCollection(local,'device-root'));
  const other=await protectedCollection(local,'app-two');
  await assert.rejects(other.read('first',record));
  assert.equal(service.putObject(owner,await other.write('first',1,plain)),false);
  const reader=await temporaryReader(issuer,id,'app-one',device);
  const request=service.requestWeb(owner,'app-one','test',reader.target);
  const pending=service.pending(owner,device)[0];
  await assert.rejects(other.approve(pending));
  const approval=await app.approve(pending);
  assert.ok(service.approve(owner,device,approval.approval,approval.signature));
  const grant=service.claim(owner,request.id,'test');
  await assert.rejects(reader.accept('altered',grant));
  await assert.rejects(reader.accept(request.id,{...grant,expiry:grant.expiry-1}));
  await reader.accept(request.id,grant);
  await assert.rejects(reader.accept(request.id,grant));
  assert.deepEqual(await reader.read('first',record),plain);
  reader.close();
  await assert.rejects(reader.read('first',record));
  const storage=await createDeviceStorageKey();
  const recovered=await recoverVault(saved,recovery,[issuer,id,'device-root'],storage);
  const restored=await protectedCollection({issuer,id,storage,deviceEnvelope:recovered.deviceEnvelope},'app-one');
  assert.deepEqual(await restored.read('first',record),plain);
});

test('trusted device pairing requires matching fingerprints and a single authenticated handoff',async t=>{
  const {prepareVault,newDevice,approveDevice,protectedCollection}=await import('../../packages/protected-storage/client.mjs');
  const issuer='https://identity.example.test',owner='sandbox',session='secondary';
  const service=openProtectedVault({database:':memory:',issuer});
  t.after(()=>service.close());
  const {registration,local}=await prepareVault(issuer,async key=>key);
  const {device,id,recovery}=registration;
  assert.ok(service.create(owner,id,recovery,device));
  const next=await newDevice(issuer,id,device);
  const {target,device:signer}=next.registration;
  const pending=service.requestDevice(owner,session,target,signer);
  await assert.rejects(next.prepare({...pending,target:device}));
  const fingerprint=await next.prepare(pending);
  const [request]=service.pending(owner,device);
  await assert.rejects(approveDevice(local,request,'incorrect'));
  await assert.rejects(approveDevice(local,{...request,target:signer},fingerprint));
  const grant=await approveDevice(local,request,fingerprint);
  assert.ok(service.approve(owner,device,grant.approval,grant.signature));
  const proof=await next.claim();
  assert.equal(service.claim(owner,proof.id,'other',proof),null);
  const accepted=service.claim(owner,proof.id,session,proof);
  await assert.rejects(next.accept({...accepted,device:signer}));
  const paired=await next.accept(accepted);
  await assert.rejects(next.accept(accepted));
  const original=await protectedCollection(local,'private');
  const replica=await protectedCollection(paired,'private');
  const plain=new TextEncoder().encode('device test');
  assert.ok(service.putObject(owner,await replica.write('fixture',1,plain)));
  assert.deepEqual(await original.read('fixture',service.object(owner,'private','fixture')),plain);
  assert.equal(paired.storage.extractable,false);
  assert.equal(paired.signing.privateKey.extractable,false);
});

test('independent recovery is read only and cannot be reused after closing',async()=>{
  const {prepareVault,protectedCollection,recoveryReader}=await import('../../packages/protected-storage/client.mjs');
  const issuer='https://identity.example.test';
  let code;
  const {registration,local}=await prepareVault(issuer,async value=>code=value);
  const collection=await protectedCollection(local,'private');
  const original=new TextEncoder().encode('recovery');
  const record=await collection.write('file',1,original);
  const read=await recoveryReader(issuer,registration,code,'private');
  assert.equal(read.write,undefined);
  assert.deepEqual(await read.read('file',record),original);
  await assert.rejects(read.read('file',record,2));
  read.close();
  await assert.rejects(read.read('file',record));
  await assert.rejects(recoveryReader(issuer,registration,'wrong','private'));
});

test('protected copies resume after interruption and restore only complete authenticated snapshots',async t=>{
  const {prepareVault,protectedCollection,recoveryReader}=await import('../../packages/protected-storage/client.mjs');
  const {copySnapshot,restoreSnapshot}=await import('../../packages/protected-storage/migration.mjs');
  const issuer='https://identity.example.test',owner='synthetic';
  const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>false});
  t.after(()=>vault.close());
  let code;
  const {registration:r,local}=await prepareVault(issuer,async value=>code=value);
  assert.ok(vault.create(owner,r.id,r.recovery,r.device));
  const writer=await protectedCollection(local,'private');
  const reader=await recoveryReader(issuer,r,code,'private');
  const id=crypto.randomUUID(),bytes=randomBytes(220000),source=new Blob([bytes]);
  let writes=0,broken=false;
  const transport={
    get(key){
      const row=vault.object(owner,'private',key);
      if(broken&&key.endsWith('_1'))return vault.object(owner,'private','copy_'+id+'_0');
      return row;
    },
    put(row){return ++writes!==2&&vault.putObject(owner,row);}
  };
  const options={id,source,writer,reader,transport};
  await assert.rejects(copySnapshot(options));
  assert.equal(transport.get('copy_'+id),null);
  await copySnapshot(options);
  await copySnapshot(options);
  assert.equal(writes,5);
  await assert.rejects(copySnapshot({...options,source:new Blob([randomBytes(bytes.length)])}));
  const parts=[];
  let committed=0,aborted=0;
  const destination={write:data=>parts.push(Buffer.from(data)),commit:()=>committed++,abort(){parts.length=0;aborted++;}};
  const restore={id,reader,transport,destination,maxBytes:bytes.length};
  await assert.rejects(restoreSnapshot({...restore,maxBytes:100}));
  broken=true;
  await assert.rejects(restoreSnapshot(restore));
  assert.equal(aborted,2);
  assert.equal(committed,0);
  broken=false;
  await restoreSnapshot(restore);
  assert.deepEqual(Buffer.concat(parts),bytes);
  assert.equal(committed,1);
  const {migrateSnapshots}=await import('../../packages/protected-storage/migration.mjs');
  const receipts=[];
  const batch={sources:[{id,source},{id:crypto.randomUUID(),source:new Blob([])}],writer,reader:writer,
    recovery:reader,transport,checkpoint:row=>receipts.push(row)};
  await assert.rejects(migrateSnapshots({...batch,sources:[batch.sources[0],batch.sources[0]]}));
  await assert.rejects(migrateSnapshots({...batch,recovery:{read:async()=>{throw Error('Recovery unavailable');}}}));
  await assert.rejects(migrateSnapshots({...batch,signal:AbortSignal.abort()}));
  assert.equal(receipts.length,0);
  await migrateSnapshots(batch);
  assert.deepEqual(receipts,batch.sources.map(({id,source})=>({id,size:source.size})));
  reader.close();
});

test('HTTP vault rotation requires fresh proof and replaces every key and ciphertext together',async t=>{
  const {createServer}=await import('node:http');
  const {once}=await import('node:events');
  const {protectedVaultRoute}=await import('./protected-vault-route.mjs');
  const {rotateVault}=await import('../../packages/protected-storage/rotation.mjs');
  const issuer='https://identity.example.test',owner='synthetic';
  let allowed=true;
  const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>allowed});
  const route=protectedVaultRoute({vault,accounts:{
    current:()=>({owner,hash:'synthetic'}),allowsMutation:req=>req.headers.origin===issuer,
    recentlyConfirmed:req=>req.headers.confirmed==='true'
  }});
  const server=createServer((req,res)=>void route(req,res,new URL(req.url,issuer))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));vault.close();});
  const {registration,local}=await prepareVault(issuer,k=>k);
  const {device,id,recovery}=registration;
  assert.ok(vault.create(owner,id,recovery,device));
  const app=await protectedCollection(local,'app');
  const plain=new TextEncoder().encode('private fixture');
  assert.ok(vault.putObject(owner,await app.write('first',1,plain)));
  const other=await protectedCollection(local,'private');
  assert.ok(vault.putObject(owner,await other.write('second',1,plain)));
  const {protectedTransport}=await import('../../packages/protected-storage/transport.mjs');
  const remote=protectedTransport(issuer,(url,options)=>{
    assert.equal(new URL(url).origin,issuer);
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    assert.ok(!options.body?.includes('private fixture'));
    return fetch('http://127.0.0.1:'+server.address().port+new URL(url).pathname,{
      ...options,headers:{...options.headers,origin:issuer}});
  });
  assert.throws(()=>protectedTransport('http://identity.example.test'));
  assert.throws(()=>remote.collection('../other'));
  assert.equal((await remote.info()).id,id);
  const scope=remote.collection('app');
  assert.equal(await scope.get('absent'),null);
  const signed=await app.write('third',1,plain);
  assert.ok(await scope.put({...signed,plaintext:'private fixture'}));
  await assert.rejects(scope.put(signed),{status:409});
  await assert.rejects(remote.collection('private').put(signed),/Wrong protected/);
  const {copySnapshot,restoreSnapshot}=await import('../../packages/protected-storage/migration.mjs');
  const copyId=crypto.randomUUID(),original=randomBytes(112000);
  await copySnapshot({id:copyId,source:new Blob([original]),writer:app,reader:app,transport:scope});
  const previous=await scope.get('first');
  const request=async(action,input,status=200,confirmed=true)=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/account/protected-vault/'+action,{
      method:'POST',headers:{origin:issuer,confirmed:String(confirmed),'content-type':'application/json','x-authnjs-request':'account-consent'},
      body:JSON.stringify(input)});
    assert.equal(response.status,status);
    return response.json();
  };
  await request('rotation-source',{device,id},403,false);
  allowed=false;
  await request('rotation-source',{device,id},409);
  allowed=true;
  let replay;
  const options={account:owner,local,confirmRecovery:k=>k,store:{enroll:async(_,next)=>structuredClone(next)}};
  await assert.rejects(rotateVault({...options,send:async(action,input)=>{
    if(action==='rotation-source')return request(action,input);
    assert.ok(vault.putObject(owner,await app.write('first',2,plain)));
    return request(action,input,409);
  }}),/active vault/);
  const saved=await rotateVault({...options,send:async(action,input)=>{
    if(action==='rotation-source')return request(action,input);
    replay=input;
    await request(action,input,403,false);
    await request(action,{...input,objects:input.objects.slice(1)},409);
    await request(action,{...input,signature:'invalid'},409);
    assert.equal(vault.info(owner).id,id);
    assert.equal(vault.object(owner,'private','second').revision,1);
    return request(action,input);
  }});
  await request('rotate',replay,409);
  assert.deepEqual(vault.devices(owner).map(d=>d.signer),[saved.signing.publicKey]);
  assert.equal(vault.info(owner).id,saved.id);
  const parts=[];
  let committed=false;
  await restoreSnapshot({id:copyId,reader:await protectedCollection(saved,'app'),transport:scope,
    maxBytes:original.length,destination:{
      write:part=>parts.push(Buffer.from(part)),commit:()=>{committed=true;},abort:()=>{parts.length=0;}
    }});
  assert.ok(committed);
  assert.deepEqual(Buffer.concat(parts),original);
  const changed=vault.object(owner,'app','first');
  assert.notDeepEqual(previous.envelope,changed.envelope);
  assert.equal(changed.revision,2);
  await assert.rejects(app.read('first',changed));
  assert.equal(vault.putObject(owner,await app.write('first',3,plain)),false);
  assert.deepEqual(new Uint8Array(await (await protectedCollection(saved,'app')).read('first',changed)),plain);
  assert.deepEqual(new Uint8Array(await (await protectedCollection(saved,'private')).read('second',vault.object(owner,'private','second'))),plain);
  const {rotateVaultInPages}=await import('../../packages/protected-storage/rotation.mjs');
  const pages=protectedTransport(issuer,(url,options)=>{
    assert.ok(!options.body?.includes('private fixture'));
    return fetch('http://127.0.0.1:'+server.address().port+new URL(url).pathname,{
      ...options,headers:{...options.headers,origin:issuer,confirmed:'true'}});
  });
  let code;
  const next=await rotateVaultInPages({...options,local:saved,confirmRecovery:k=>code=k,send:async(action,input)=>{
    await request(action,input,403,false);
    return pages.rotation(action,{...input,plaintext:'private fixture'});
  }});
  assert.equal((await pages.info()).id,next.id);
  const {recoverWriter}=await import('../../packages/protected-storage/client.mjs');
  let binding;
  const restore={issuer,account:owner,code,info:await pages.info(),confirmReplacement:()=>true,
    store:{enroll:async(_,local)=>binding=structuredClone(local),load:async()=>structuredClone(binding)},
    send:async(action,input)=>{
      await request(action,input,403,false);
      return pages.recovery(action,{...input,plaintext:'private fixture'});
    }};
  await assert.rejects(recoverWriter({...restore,send:(action,input)=>{
    if(action==='recover-device')throw Error('Interrupted');
    return restore.send(action,input);
  }}),/Interrupted/);
  assert.deepEqual((await pages.devices()).map(d=>d.signer),[next.signing.publicKey]);
  await assert.rejects(recoverWriter({...restore,resume:true,send:async(action,input)=>{
    const value=await restore.send(action,input);
    if(action==='recover-device')throw Error('Lost acknowledgement');
    return value;
  }}),/Lost acknowledgement/);
  assert.deepEqual((await pages.devices()).map(d=>d.signer),[binding.signing.publicKey]);
  assert.deepEqual(new Uint8Array(await (await protectedCollection(binding,'app')).read('first',await scope.get('first'))),plain);
  assert.deepEqual(new Uint8Array(await (await protectedCollection(next,'app')).read('first',await scope.get('first'))),plain);
});

test('multi-page rotation keeps old keys and bytes usable through failures and commits only a complete snapshot',async t=>{
  const {rotateVaultInPages}=await import('../../packages/protected-storage/rotation.mjs');
  const issuer='https://identity.example.test',owner='page-test';
  let now=1000,allowed=true;
  const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>allowed,now:()=>now});
  t.after(()=>vault.close());
  const {registration,local}=await prepareVault(issuer,k=>k);
  const {device,id,recovery}=registration;
  assert.ok(vault.create(owner,id,recovery,device));
  const app=await protectedCollection(local,'app');
  const original=randomBytes(95000);
  for(let n=0;n<18;n++)assert.ok(vault.putObject(owner,await app.write('part'+n,1,original)));
  assert.equal(vault.rotationSource(owner,{id,device}),null);
  const bytes=vault.usage(owner);
  const old=vault.object(owner,'app','part0');
  const send=(action,input)=>{
    assert.equal(vault.staged(owner,'session',action,{...input,signature:'wrong'}),null);
    if(action!=='rotation-begin')assert.equal(vault.staged(owner,'other',action,input),null);
    const result=vault.staged(owner,'session',action,input);
    if(!result)throw Error('Rejected');
    return result;
  };
  const options={account:owner,local,confirmRecovery:k=>k,store:{enroll:async(_,next)=>structuredClone(next)},send};
  const stop=new AbortController();
  await assert.rejects(rotateVaultInPages({...options,signal:stop.signal,onProgress:()=>stop.abort()}),{name:'AbortError'});
  assert.deepEqual(vault.object(owner,'app','part0'),old);
  await assert.rejects(rotateVaultInPages({...options,onProgress:()=>{now+=1800001;}}),/Rejected/);
  await assert.rejects(rotateVaultInPages({...options,onProgress:(n,total)=>{if(n===total)allowed=false;}}),/Rejected/);
  allowed=true;
  await assert.rejects(rotateVaultInPages({...options,send:async(action,input)=>{
    if(action==='rotation-commit')assert.ok(vault.putObject(owner,await app.write('part0',2,original)));
    return send(action,input);
  }}),/Rejected/);
  assert.equal(vault.info(owner).id,id);
  const progress=[];
  const next=await rotateVaultInPages({...options,onProgress:n=>progress.push(n)});
  assert.deepEqual(progress,[8,16,18]);
  assert.equal(vault.usage(owner),bytes);
  const reader=await protectedCollection(next,'app');
  for(let n=0;n<18;n++){
    const name='part'+n;
    const record=vault.object(owner,'app',name);
    assert.deepEqual(Buffer.from(await reader.read(name,record)),original);
    await assert.rejects(app.read(name,record));
  }
});

test('recovery requires both proofs, fresh enrollment and explicit replacement, then retires previous writers',async t=>{
  const {recoverWriter}=await import('../../packages/protected-storage/client.mjs');
  const issuer='https://identity.example.test',owner='synthetic';
  let code,delay=0;
  const vault=openProtectedVault({database:':memory:',issuer,canProtectAppData:()=>true,now:()=>Date.now()+delay});
  t.after(()=>vault.close());
  const {registration:r,local}=await prepareVault(issuer,k=>code=k);
  assert.equal(vault.create(owner,r.id,r.recovery,r.device,{...r.authority,signer:'broken'}),false);
  for(const size of [16,82,84,95,513]){
    const wrapped={...r.authority.wrapped,data:randomBytes(size).toString('base64url')};
    assert.equal(vault.create(owner,r.id,r.recovery,r.device,{...r.authority,wrapped}),false);
  }
  assert.ok(vault.create(owner,r.id,r.recovery,r.device,r.authority));
  const writer=await protectedCollection(local,'private'),plain=randomBytes(10);
  assert.ok(vault.putObject(owner,await writer.write('doc',1,plain)));
  const info=vault.info(owner);
  let replay,requests=0;
  const options={issuer,account:owner,info,code,store:{enroll:async(_,next)=>structuredClone(next)},
    confirmReplacement:()=>true,send:async(action,input)=>{
      requests++;
      assert.ok(!JSON.stringify(input).includes(code));
      if(action==='prepare-recovery')return vault.prepareRecovery(owner,'session',input);
      assert.equal(action,'recover-device');
      assert.equal(vault.recoverDevice(owner,'other',input),false);
      assert.equal(vault.recoverDevice(owner,'session',{...input,proof:input.signature}),false);
      assert.equal(vault.recoverDevice(owner,'session',{...input,signature:input.proof}),false);
      delay=301000;
      assert.equal(vault.recoverDevice(owner,'session',input),false);
      delay=0;
      replay=input;
      assert.ok(vault.recoverDevice(owner,'session',input));
      return {id:input.id,device:input.device};
    }};
  await assert.rejects(recoverWriter({...options,code:randomBytes(32).toString('base64url')}));
  await assert.rejects(recoverWriter({...options,info:{...info,authority:null}}));
  await assert.rejects(recoverWriter({...options,confirmReplacement:()=>false}));
  assert.equal(requests,0);
  await assert.rejects(recoverWriter({...options,store:{enroll:async()=>null}}));
  assert.equal(requests,1);
  assert.ok(vault.putObject(owner,await writer.write('doc',2,plain)));
  const recovered=await recoverWriter(options);
  assert.equal(vault.recoverDevice(owner,'session',replay),false);
  const next=await protectedCollection(recovered,'private');
  assert.deepEqual(Buffer.from(await next.read('doc',vault.object(owner,'private','doc'))),plain);
  assert.equal(vault.putObject(owner,await writer.write('doc',3,plain)),false);
  assert.ok(vault.putObject(owner,await next.write('doc',3,plain)));
});
