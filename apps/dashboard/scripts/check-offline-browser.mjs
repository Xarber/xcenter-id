// SPDX-License-Identifier: AGPL-3.0-only
// Run with an installed Chrome. Only synthetic accounts and a temporary profile.
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ts from 'typescript';
import {fileURLToPath} from 'node:url';

// Run with a separate connection so the ordinary Blob/large-file path is
// also exercised on the very same browser profile.
async function binaryExercise(mode='simulate'){
  const storage=await import('/offline-music.web#temporary');
  const {setServiceUnavailable}=await import('/web-account');
  const owner=crypto.randomUUID(),folder=crypto.randomUUID(),ids=Array.from({length:3},()=>crypto.randomUUID());
  const content=new TextEncoder().encode('private image data');
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',content)),
    n=>n.toString(16).padStart(2,'0')).join('');
  const get=op=>new Promise((resolve,reject)=>{op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error);});
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const put=IDBObjectStore.prototype.put,transport=window.fetch,expires=Date.now()+60000;
  storage.selectOfflineVaultOwner(owner,expires);
  let probes=0,broken=false,large=false,bodies=0;
  window.fetch=async url=>{
    const id=ids.find(x=>url.includes(x));
    if(!id)throw Error('wrong item');
    if(url.endsWith('offlineDescriptor=2'))return Response.json({owner,id,folder,sha256,leaseExpiresAt:expires,
      size:large?8*1024*1024+1:content.length,name:broken?'Failed.jpg':'Example.jpg',previewKind:null});
    if(url.endsWith('thumbnail=1'))return Response.json({});
    bodies++;
    return new Response(content);
  };
  IDBObjectStore.prototype.put=function(value,...args){
    if(this.name==='files'&&value.blocks instanceof Blob){
      probes++;
      if(mode==='simulate')throw new DOMException('Blob unavailable','UnknownError');
    }
    if(this.name==='files'&&broken)throw new DOMException('Full','QuotaExceededError');
    return put.call(this,value,...args);
  };
  const save=id=>storage.downloadOfflineTrack(owner,folder,id,new AbortController().signal,()=>{},'file');
  try{
    for(const id of ids)await save(id);
    const db=await get(indexedDB.open('xcenter-i-d-offline-music'));
    const read=key=>get(db.transaction('files').objectStore('files').get(key));
    const saved=await read(owner+'/'+ids[0]);
    check(!await read('@blob-probe'),'probe left a record');
    db.close();
    if(mode!=='persistent'){
      check(saved.blocks instanceof ArrayBuffer&&saved.blocks.byteLength===content.length+28,'missing sealed bytes');
      check(probes===1,'repeated unsupported Blob write');
      large=true;
      check(await save(ids[0]).then(()=>false,e=>/8 MB/.test(e.message))&&bodies===3,'oversized fallback requested bytes');
      large=false;
    }else check(saved.blocks instanceof Blob,'expected persistent Blob');
    broken=true;
    check(await save(ids[0]).then(()=>false,()=>true),'failed replacement resolved');
    setServiceUnavailable(true);
    const list=await storage.listOfflineTracks(owner);
    check(list.length===3&&list.every(row=>row.name==='Example.jpg'),'metadata escaped a failed replacement');
    for(const id of ids){
      const source=await storage.offlineFileSource(owner,folder,id);
      check(await source?.blob.text()==='private image data','failed offline read');
      source.dispose();
    }
  }finally{
    window.fetch=transport;
    IDBObjectStore.prototype.put=put;
    setServiceUnavailable(false);
    await storage.clearOfflineTracks(owner);
  }
}

async function exercise(){
  await binaryExercise();
  const storage=await import('/offline-music.web');
  const {api,setServiceUnavailable}=await import('/web-account');
  const {refreshDirectoryTree}=await import('/offline-file-index');
  const owner=crypto.randomUUID(),id=crypto.randomUUID(),folder=crypto.randomUUID();
  const content=new TextEncoder().encode('synthetic');
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',content)),
    n=>n.toString(16).padStart(2,'0')).join('');
  const expires=Date.now()+60000;
  storage.selectOfflineVaultOwner(owner,expires);
  const song=crypto.randomUUID();
  const object={name:'Sheet.xlsx',id,sha256,size:content.length};
  const directory={name:'Folder',id:folder,size:content.length};
  const page={indexOwner:owner,files:[],folders:[directory],breadcrumbs:[]};
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  // A fresh tab can receive a directory, the profile and a screenful of
  // portraits at once. They must use the same non-exportable storage key.
  const add=IDBObjectStore.prototype.add;
  let additions=0;
  IDBObjectStore.prototype.add=function(value,...args){
    if(this.name==='keys'){
      check(value.key instanceof CryptoKey&&!value.key.extractable,'unexpected key format');
      additions++;
    }
    return add.call(this,value,...args);
  };
  const cachePaths=Array.from({length:25},(_,n)=>owner+'/screen/avatar'+n);
  try{
    await Promise.all(cachePaths.map((path,i)=>storage.saveWebDashboardRead(owner,path,{i})));
    check(additions===1,'concurrent writes queued '+additions+' new keys');
    const saved=await Promise.all(cachePaths.map(path=>storage.readWebDashboardRead(owner,path)));
    check(saved.every((row,i)=>row?.i===i),'concurrent write lost');
  }finally{IDBObjectStore.prototype.add=add;}
  const second=crypto.randomUUID();
  const request=op=>new Promise((resolve,reject)=>{op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error);});
  const isolated=await request(indexedDB.open('xcenter-i-d-offline-music'));
  const record=(store,key)=>request(isolated.transaction(store).objectStore(store).get(key));
  const attempt=()=>storage.saveWebDashboardRead(second,second+'/screen/me',{name:'Fixture'});
  storage.selectOfflineVaultOwner(second,expires);
  // Record failures without ever copying an unprotected secret into storage.
  IDBObjectStore.prototype.add=function(value,...args){
    if(this.name==='keys')throw new DOMException('Unavailable','DataCloneError');
    return add.call(this,value,...args);
  };
  try{
    const failed=await Promise.allSettled([attempt(),attempt()]);
    check(failed.every(r=>r.status==='rejected'&&r.reason.message.includes('private offline storage')),'unavailable key reported as saved');
    check(!await record('keys',second)&&!await record('listings',second+'/screen/me'),'private data written after key failure');
  }finally{IDBObjectStore.prototype.add=add;}
  const generate=SubtleCrypto.prototype.generateKey;
  const started=Promise.withResolvers(),resume=Promise.withResolvers();
  SubtleCrypto.prototype.generateKey=async function(...args){
    started.resolve();
    await resume.promise;
    return generate.apply(this,args);
  };
  try{
    const saving=attempt();
    await started.promise;
    storage.selectOfflineVaultOwner(owner,expires);
    storage.selectOfflineVaultOwner(second,expires);
    resume.resolve();
    await saving;
    check(!await record('keys',second),'opened a key for a superseded session');
  }finally{SubtleCrypto.prototype.generateKey=generate;}
  await attempt();
  check(!!await record('keys',second),'retry did not recover');
  const encrypt=SubtleCrypto.prototype.encrypt;
  const sealing=Promise.withResolvers(),complete=Promise.withResolvers();
  SubtleCrypto.prototype.encrypt=async function(...args){
    sealing.resolve();
    await complete.promise;
    return encrypt.apply(this,args);
  };
  try{
    const saving=attempt();
    await sealing.promise;
    // Simulate deletion by another tab without bumping this tab's generation.
    const tx=isolated.transaction(['keys','listings'],'readwrite');
    tx.objectStore('keys').delete(second);
    await request(tx.objectStore('listings').delete(second+'/screen/me'));
    complete.resolve();
    check(await saving.then(()=>false,err=>err.message.includes('cleared')),'stale write resolved');
    check(!await record('listings',second+'/screen/me'),'cache resurrected after another tab cleared storage');
  }finally{SubtleCrypto.prototype.encrypt=encrypt;isolated.close();}
  storage.selectOfflineVaultOwner(owner,expires);
  const journal='pending-reminders-v1',a=storage.webUploadStore(owner),b=storage.webUploadStore(owner);
  await Promise.all([a.get(journal),b.get(journal)]);
  await a.put(journal,[{title:'first'}]);
  check(await b.put(journal,[]).then(()=>false,e=>e.message.includes('Another window')),'overwrote a concurrent reminder');
  check((await b.get(journal))?.[0]?.title==='first','reminder lost after conflict');
  await b.remove(journal);
  const transport=window.fetch;
  let calls=0;
  window.fetch=async url=>{
    calls++;
    if(url.endsWith('thumbnail=1'))return Response.json({preview:document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]});
    if(url.includes(song)){
      if(url.endsWith('offlineDescriptor=2'))return Response.json({...object,id:song,name:'Test.mp3',owner,folder,kind:'music',previewKind:'music',leaseExpiresAt:expires});
      if(url.endsWith('media=1'))return new Response(content,{headers:{'Content-Type':'audio/mpeg'}});
      if(url.endsWith('audioMetadata=1'))return Response.json({title:'Synthetic song'});
      if(url.endsWith('lyrics=1'))return Response.json({lyrics:{lines:[{text:'First line',start:null}]}});
    }
    if(url.endsWith('offlineDescriptor=2'))return Response.json({...object,owner,folder,previewKind:'spreadsheets',leaseExpiresAt:expires});
    if(url.includes('document=1'))return Response.json({sheets:Array.from({length:100},(_,i)=>'Tab '+i),sheet:Number(new URL(url,location.href).searchParams.get('page')),rows:[['example']]});
    if(url.endsWith(id))return new Response(content);
    throw Error('unexpected network request');
  };
  await refreshDirectoryTree(owner,async path=>path.includes('&folder=')?
    {...page,breadcrumbs:[directory],files:[object],folders:[]}:page,
    listing=>storage.saveWebFileIndex(owner,listing),()=>true,async()=>{});
  await storage.downloadOfflineTrack(owner,folder,id,new AbortController().signal,()=>{},'file');
  await storage.downloadOfflineTrack(owner,folder,song,new AbortController().signal,()=>{},'music');
  // A file larger than the former whole-buffer cap, then an interrupted replacement.
  const largeId=crypto.randomUUID();
  const large=new Uint8Array(33*1024*1024+57);
  large[0]=29;large[large.length-1]=91;
  const largeHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',large)),
    n=>n.toString(16).padStart(2,'0')).join('');
  const oldFetch=window.fetch;
  window.fetch=async url=>{
    if(!url.includes(largeId))return oldFetch(url);
    if(url.endsWith('offlineDescriptor=2'))return Response.json({owner,folder,id:largeId,name:'Private.bin',
      size:large.length,sha256:largeHash,leaseExpiresAt:expires,previewKind:null});
    return new Response(large);
  };
  let loaded=0;
  await storage.downloadOfflineTrack(owner,folder,largeId,new AbortController().signal,bytes=>{loaded=bytes;},'file');
  check(loaded===large.length,'multi-block progress');
  const stop=new AbortController();
  const canceled=await storage.downloadOfflineTrack(owner,folder,largeId,stop.signal,()=>stop.abort(),'file')
    .then(()=>false,e=>e.name==='AbortError');
  check(canceled,'partial replacement must fail');
  const get=op=>new Promise((resolve,reject)=>{op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error);});
  const db=await get(indexedDB.open('xcenter-i-d-offline-music'));
  const saved=await get(db.transaction('tracks').objectStore('tracks').get(owner+'/'+largeId));
  check(saved.sealed&&saved.leaseExpiresAt===0&&!saved.sha256&&!saved.name&&!saved.size,'private metadata');
  // A v1 download has a single packet and authenticates its old expiry.
  // Refresh it alongside v2 blocks. No re-download, even after expiry.
  const legacy=crypto.randomUUID();
  const originalExpiry=Date.now()-4000;
  const old={owner,folder,id:legacy,sha256,size:content.byteLength,leaseExpiresAt:originalExpiry,
    mime:'text/plain',storage:'file',name:'Saved note.txt'};
  const key=await get(db.transaction('keys').objectStore('keys').get(owner));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const additionalData=new TextEncoder().encode(JSON.stringify([owner,folder,legacy,sha256,content.length,
    originalExpiry,'text/plain','file']));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key.key,content);
  const oldTx=db.transaction(['tracks','files'],'readwrite');
  oldTx.objectStore('tracks').put(old,owner+'/'+legacy);
  oldTx.objectStore('files').put({id:legacy,iv,encrypted},owner+'/'+legacy);
  await new Promise((resolve,reject)=>{oldTx.oncomplete=resolve;oldTx.onabort=reject;});
  let renewal=expires+60000;
  storage.selectOfflineVaultOwner(owner,renewal);
  let mode='truncated';
  window.fetch=async (url,options)=>{
    check(url==='/account/files/offline-leases'&&options.method==='POST','unexpected renewal request');
    const req=JSON.parse(options.body);
    check(req.owner===owner&&req.ids.length===4,'owner or missing downloads');
    const items=req.ids.map(key=>key===legacy&&mode==='revoke'?{id:key,available:false}:
      {id:key,available:true,folder,sha256:key===largeId?largeHash:sha256,
       storage:key===song?'music':'file',size:key===largeId?large.length:content.length});
    if(mode==='truncated')items.pop();
    if(mode==='concurrent')await storage.removeOfflineTrack(owner,legacy);
    return Response.json({owner,items,leaseExpiresAt:renewal});
  };
  const refresh=()=>storage.refreshWebLeases(owner,new AbortController().signal,()=>true);
  check(await refresh().then(()=>false,()=>true),'truncated batch accepted');
  check((await storage.listOfflineTracks(owner)).find(t=>t.id===legacy).leaseExpiresAt===originalExpiry,
    'truncated response changed access');
  mode='normal';
  await refresh();
  renewal+=60000;
  storage.selectOfflineVaultOwner(owner,renewal);
  await refresh();
  check((await storage.listOfflineTracks(owner)).every(t=>t.leaseExpiresAt===renewal),'renewal deadline');
  check(await storage.allowedThumbnail(owner,id,sha256,folder)&&!await storage.allowedThumbnail(owner,id,sha256,null),
    'thumbnail binding');
  setServiceUnavailable(true);
  const prior=await storage.offlineFileSource(owner,folder,legacy);
  check(await prior.blob.text()==='synthetic','v1 original did not survive revalidation');
  prior.dispose();
  setServiceUnavailable(false);
  mode='concurrent';
  renewal+=60000;
  await refresh();
  check(!(await storage.listOfflineTracks(owner)).some(t=>t.id===legacy),'renewal resurrected a removed file');
  const restore=db.transaction(['tracks','files'],'readwrite');
  restore.objectStore('tracks').put(old,owner+'/'+legacy);
  restore.objectStore('files').put({id:legacy,iv,encrypted},owner+'/'+legacy);
  await new Promise((resolve,reject)=>{restore.oncomplete=resolve;restore.onabort=reject;});
  mode='revoke';
  await refresh();
  check(!(await get(db.transaction('files').objectStore('files').get(owner+'/'+legacy)))&&
    !(await get(db.transaction('tracks').objectStore('tracks').get(owner+'/'+legacy))),'revoked download retained');
  db.close();
  window.fetch=oldFetch;
  const mailId=crypto.randomUUID(),noticeId=crypto.randomUUID();
  const {identityDomain}=await import('/service-domains.ts');
  const noticeFrom='"X-Center ID Security" <security@'+identityDomain+'>';
  const badgeFlags={verified:1,admin:0};
  const custom='Travel & family';
  window.fetch=async url=>{
    if(url.startsWith('/account/inbox?'))return Response.json({
      folders:[{name:custom,total:2,unread:2}],messages:[{id:mailId,subject:'A message',received:1,folder:custom,
        size:33,flags:[],preview:'A local saved summary'},{id:noticeId,subject:'New app linked',from:noticeFrom,
        received:2,folder:custom,size:132,flags:[],badges:badgeFlags,preview:'A synthetic notice'}],total:2,nextOffset:null});
    // Both message shapes have to survive upgrades with no network available.
    if(url==='/account/inbox/'+mailId+'/view')return Response.json({from:noticeFrom,subject:'A message',
      text:'A message\r\n\r\nSent before the update.',badges:badgeFlags,attachments:[]});
    if(url==='/account/inbox/'+noticeId+'/view')return Response.json({from:noticeFrom,subject:'New app linked',
      sender:{name:'X-Center ID Security',service:'security'},badges:{verified:true,admin:false},attachments:[],
      text:'Review linked apps',formattedBody:{version:1,blocks:[
        {kind:'paragraph',runs:[{text:'X-Center ID',bold:true}]},
        {kind:'heading',runs:[{text:'New app linked'}]},
        {kind:'action',runs:[{text:'Review linked apps',href:'https://'+identityDomain+'/apps'}]},
        {kind:'paragraph',runs:[{text:'X-Center ID · Account services'}]},
      ]}});
    if(url==='/account/contacts')return Response.json({owner,items:Array.from({length:1100},(_,i)=>({
      id:i+'.vcf',title:'Contact '+i,notes:'A'.repeat(1040),
    }))});
    if(url==='/account/support')return Response.json({requests:[{id:mailId,subject:'Hello',text:'hidden',reply:'Thanks'}]});
    throw Error('unexpected network request');
  };
  await api('inbox?folder='+encodeURIComponent(custom));
  for(const id of [mailId,noticeId])await api('inbox/'+id+'/view');
  await api('support');
  await api('contacts');
  for(let n=0;n<40;n++){
    if(await storage.readWebDashboardRead(owner,owner+'/screen/support')&&
      await storage.readWebDashboardRead(owner,owner+'/screen/inbox/'+noticeId+'/view')&&
      await storage.readWebMailbox(owner,'inbox?folder=*'))break;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  window.fetch=async()=>{calls++;throw Error('offline network request');};
  const count=calls;
  setServiceUnavailable(true);
  check((await api('contacts')).items[1099].title==='Contact 1099','complete large contact book');
  const copy=await storage.offlineFileSource(owner,folder,largeId);
  check(copy.blob.size===large.length&&(await copy.blob.slice(-1).arrayBuffer()).byteLength===1&&
    new Uint8Array(await copy.blob.slice(-1).arrayBuffer())[0]===91,'intact prior download');
  copy.dispose();
  await storage.removeOfflineTrack(owner,largeId);
  const music=await storage.offlineMusicSource(owner,folder,song);
  check(music.preview.details.title==='Synthetic song'&&music.preview.lyrics.lines[0].text==='First line','saved audio');
  music.dispose();
  await storage.removeOfflineTrack(owner,song);
  check(calls===count,'unexpected offline audio request');
  check((await api('files')).folders[0].id===folder,'root');
  check((await api('files?folder='+folder)).files[0].id===id,'child');
  const source=await storage.offlineFileSource(owner,folder,id);
  check(await source.blob.text()==='synthetic','bytes');
  check(source.preview.pages[99].sheet===99&&source.preview.pages[99].sheets[99]==='Tab 99','last worksheet');
  source.dispose();
  const thumb=await storage.readWebDashboardRead(owner,owner+'/thumbnail/'+id);
  check(thumb.checksum===sha256&&thumb.jpeg.startsWith('/9j/'),'thumbnail');
  const {enqueue,flush}=await import('/pending-uploads');
  const pending=storage.webUploadStore(owner);
  const other=storage.webUploadStore(owner),edits='pending-edits-v1';
  await Promise.all([pending.get(edits),other.get(edits)]);
  await pending.put(edits,['draft']);
  let staleRejected=false;
  try{await other.put(edits,['stale']);}catch{staleRejected=true;}
  check(staleRejected&&(await other.get(edits))[0]==='draft','stale browser draft refused');
  await other.put(edits,[]);
  check(await enqueue(owner,pending,folder,[{name:'example.txt',size:9,read:async()=>btoa('synthetic')}])===1,'local enqueue');
  check(calls===count,'network while offline');
  storage.selectOfflineVaultOwner(crypto.randomUUID(),expires);
  check(!await storage.readWebFileIndex(owner,folder),'owner mismatch');
  storage.selectOfflineVaultOwner(owner,Date.now()-1);
  check(!await storage.offlineFileSource(owner,folder,id),'expired session');
  storage.selectOfflineVaultOwner(owner,expires);
  let reserved=0,sent=false;
  async function replay(path,data,method){
    if(method==='GET')return {id,size:9,received:sent?9:0,chunkSize:524288};
    check(data.queuedOwner===owner,'wrong queue owner');
    if(path==='files/uploads'){
      reserved++;
      check(data.folder===folder,'wrong folder');
      return {id,chunkSize:524288};
    }
    if(method==='PUT'){
      check(atob(data.content)==='synthetic','queued payload');
      sent=true;
      throw Error('lost server response');
    }
    check(sent,'early commit');
    return {id};
  }
  check((await flush(owner,pending,replay)).failed===1,'interrupted upload');
  check((await flush(owner,storage.webUploadStore(owner),replay)).completed===1&&reserved===1,'resumed upload');
  await storage.forgetProtectedWebFolder(owner,folder);
  check(!await storage.readWebFileIndex(owner,folder),'purge index');
  check(!await storage.offlineFileSource(owner,folder,id),'purge content');
  check(!await storage.readWebDashboardRead(owner,owner+'/thumbnail/'+id),'purge thumbnail');
  const {prepareVault,protectedCollection}=await import('/client.mjs');
  const {deviceStore}=await import('/device-store.mjs');
  const issuer='https://identity.example.test';
  const {local}=await prepareVault(issuer,async key=>key);
  const device=await deviceStore();
  await device.enroll(owner,local);
  const original=await protectedCollection(local,'private');
  const sealed=await original.write('example',1,new Uint8Array([37]));
  device.close();
  const reopened=await deviceStore();
  const restored=await reopened.load(issuer,owner,local.id);
  check(!restored.storage.extractable&&!restored.signing.privateKey.extractable,'key flags');
  check((await (await protectedCollection(restored,'private')).read('example',sealed))[0]===37,'reopen');
  check(!await reopened.load(issuer,'another',local.id),'device owner');
  let rejected=false;
  try{await reopened.enroll(owner,local);}catch{rejected=true;}
  check(rejected,'duplicate device');
  await reopened.forget(issuer,owner,local.id);
  check(!await reopened.load(issuer,owner,local.id),'device removal');
  reopened.close();
  window.fetch=transport;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2;
  const avatar=canvas.toDataURL('image/jpeg');
  const account={id:owner,profile:{username:'synthetic',hasPicture:true,avatar}};
  await storage.saveWebDashboardRead(owner,owner+'/screen/me',{account,sessionExpiresAt:expires});
  await storage.saveWebDashboardRead(owner,owner+'/screen/activity',{events:[{kind:'fixture'}]});
  await navigator.serviceWorker.register('/service-worker.js');
  await navigator.serviceWorker.ready;
  location.replace('/files');
}

async function coldStart(){
  const {api,setServiceUnavailable}=await import('/assets/web-account');
  if(!navigator.serviceWorker.controller)throw Error('Missing worker on navigation');
  setServiceUnavailable(true);
  const session=await api('me');
  const messages=await api('inbox?folder=Travel+%26+family&filter=unread&q=Local');
  if(messages.total!==1||messages.messages[0].subject!=='A message')throw Error('Saved custom mailbox search missing');
  const {mailPerson,mailContent,mailLink,plainMail}=await import('/assets/mail-reader.ts');
  const legacy=await api('inbox/'+messages.messages[0].id+'/view');
  const oldPerson=mailPerson(legacy);
  if(oldPerson.admin!==false||!oldPerson.verified||!oldPerson.service||oldPerson.name!=='X-Center ID Security'||
    mailContent(legacy,true).blocks.length||plainMail(legacy,true)!=='Sent before the update.')throw Error('Older message display changed');
  const [notice]=(await api('inbox?folder=*&q=synthetic')).messages;
  if(!notice||notice.badges?.verified!==true||notice.badges?.admin!==false)throw Error('Saved sender badges missing');
  const opened=await api('inbox/'+notice.id+'/view');
  const {blocks,notice:card}=mailContent(opened,mailPerson(opened).service);
  if(card?.title!=='New app linked'||blocks.length!==1||blocks[0].kind!=='action'||!mailLink(blocks[0].runs[0].href)?.local)
    throw Error('Saved formatted message missing');
  const reply=(await api('support')).requests[0];
  if(reply.reply!=='Thanks'||'text' in reply)throw Error('Unsafe or missing support history');
  const picture=new Image();
  picture.src=session.account.profile.avatar;
  await picture.decode();
  if(picture.width!==2||(await api('activity')).events[0].kind!=='fixture')throw Error('Cold data missing');
  for(const [path,payload] of [['files/secure/reset',{}],['profile',{}],['admin/accounts'],['protected-vault']]){
    let denied=false;
    try{await api(path,payload);}catch{denied=true;}
    if(!denied)throw Error('Unexpected offline access');
  }
  window.fetch=async path=>{
    if(path!=='/account/me')throw Error('Unexpected probe');
    return Response.json({...session,account:{...session.account,name:'Refreshed'}});
  };
  if((await api('me',undefined,'GET',undefined,true)).account.name!=='Refreshed')throw Error('Probe failed');
}

const hashes=['sha2.js','_md.js','_u64.js','utils.js'];
const allowed=[...hashes,'listing-pages','offline-leases','offline-download','offline-download.ts','offline-blob.web','offline-mail-index','offline-mail-index.ts','mail-reader.ts','service-domains.ts','offline-copy-refresh','account-locale.ts','account-alerts.ts','public-artwork.ts','pending-uploads','offline-music.web','web-account','offline-file-index','offline-dashboard-data','saved-preview'];
const shell=await mkdtemp(join(tmpdir(),'xid-worker-'));
await mkdir(join(shell,'assets'));
for(const name of allowed){
  if(hashes.includes(name)){
    await writeFile(join(shell,'assets',name),await readFile(new URL('../node_modules/@noble/hashes/'+name,import.meta.url)));
  }else{
    const source=await readFile(new URL('../src/'+name.replace(/\.ts$/,'')+'.ts',import.meta.url),'utf8');
    const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
    await writeFile(join(shell,'assets',name),js.replaceAll('@noble/hashes/sha2.js','./sha2.js'));
  }
}
const fixture='<html><head><meta charset="utf-8"></head><body><script type="module">'+binaryExercise+';const send=window.fetch.bind(window);const run=location.pathname==="/files"?('+coldStart+'):('+exercise+');run().then(()=>{if(location.pathname==="/files")return send("/ok")},error=>send("/error",{method:"POST",body:String(error.stack||error)}))</script></body></html>';
await writeFile(join(shell,'index.html'),fixture);
execFileSync(process.execPath,[fileURLToPath(new URL('prepare-web.mjs',import.meta.url)),shell]);
// prepare-web injects the shell ID before hashing the public home page. Serve
// those exact bytes or the real worker will reject this fixture as a mixed release.
const prepared=await readFile(join(shell,'index.html'));
const result=Promise.withResolvers();
const server=createServer(async(req,res)=>{
  const name=req.url.slice(1);
  if(name===''){
    res.setHeader('content-type','text/html');
    return res.end(prepared);
  }
  if(name==='files'){
    result.reject(Error('Navigation bypassed installed worker'));
    return res.writeHead(503).end();
  }
  // The production worker also verifies the release notes created by prepare-web.
  if(name==='assets/xid-update.json'){
    res.setHeader('content-type','application/json');
    return res.end(await readFile(join(shell,name)));
  }
  if(name==='service-worker.js'||name.startsWith('assets/')&&allowed.includes(name.slice(7))){
    res.setHeader('content-type','text/javascript');
    return res.end(await readFile(join(shell,name)));
  }
  if(name==='ok')result.resolve();
  if(name==='error'){
    let message='';
    for await(const chunk of req)message+=chunk;
    result.reject(Error(message));
  }
  if(['crypto.mjs','client.mjs','device-store.mjs'].includes(name)){
    res.setHeader('content-type','text/javascript');
    return res.end(await readFile(new URL('../../../packages/protected-storage/'+name,import.meta.url)));
  }
  if(!allowed.includes(name))return res.writeHead(204).end();
  res.setHeader('content-type','text/javascript');
  res.end(await readFile(join(shell,'assets',name)));
});
const profile=await mkdtemp(join(tmpdir(),'xid-browser-'));
server.listen(0,'127.0.0.1');
await once(server,'listening');
const browser=spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
  ['--headless','--disable-background-networking','--no-first-run',...(process.platform==='darwin'?['--use-mock-keychain']:[]),
    '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port],{stdio:'ignore'});
browser.once('error',result.reject);
const timer=setTimeout(()=>result.reject(Error('Browser timeout')),20000);
try{
  await result.promise;
  console.log('Chrome passed: temporary binary downloads, failed replacement rollback and preflight limit, legacy and block renewal, revocation and concurrent removal, worker navigation, cached avatar, custom mailbox search, Support, offline reads, mutation rejection, reconnect probe, offline index, file bytes, workbook, isolation, expiry and protection purge, outbox replay, trusted key reopen and removal.');
}finally{
  clearTimeout(timer);
  server.close();
  if(browser.pid&&browser.exitCode===null){browser.kill();await once(browser,'exit');}
  await rm(shell,{recursive:true,force:true});
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
