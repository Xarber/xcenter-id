// SPDX-License-Identifier: AGPL-3.0-only
import {EventEmitter} from 'node:events';
import {randomBytes} from 'node:crypto';
import {readFile,readdir,writeFile,mkdir,unlink,rename,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {nativeFinderIcon} from '../finder-icons.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createFinderIntegration} from '../finder.mjs';

const run=promisify(execFile);
// The production reconciler retires stale WebDAV mounts. Never let this
// local exercise interact with accounts that do not belong to the fixture.
assert.doesNotMatch((await run('/sbin/mount',[])).stdout,/^http:\/\/127\.0\.0\.1:\d+\/X-Center-ID(?:\/| on )/m,
  'Run this exercise without another X-Center ID mount.');
const suffix=randomBytes(8).toString('hex');
const alpha='xid-a-'+suffix,beta='xid-b-'+suffix;
const tokenA='A'.repeat(43),tokenB='B'.repeat(43);
const profile=(username,picture=false)=>({id:username,profile:{username,hasPicture:picture}});
const cookie=(name,value)=>({name,value,domain:'id.xcenter.it',path:'/',secure:true,httpOnly:true});
const cookies=new EventEmitter();
let saved=[cookie('__Host-authnjs',tokenA),cookie('__Host-authnjs-switcher',tokenB)];
cookies.get=async()=>saved;
const png=await readFile(new URL('../../dashboard/public/authnjs-512.png',import.meta.url));
const volumePng=await readFile(new URL('./volume-icon.png',import.meta.url));
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const client='xid-app';
const recordData=new Map([['posts/one',{data:{hello:'world'},revision:1}]]);
const results=[];
let openLocation;
let activeMounts=0;
const send=async(address,options)=>{
  const url=new URL(address),path=url.pathname,identity=options.headers.Cookie.split('=')[1];
  const owner=identity===tokenA?alpha:identity===tokenB?beta:null;
  const response=value=>Response.json(value);
  const role=owner===alpha;
  const method=options.method??'GET',input=options.body?JSON.parse(options.body):{};
  if(!owner)return new Response('',{status:401});
  if(path==='/account/me')return response({account:profile(owner,role)});
  if(path==='/account/avatar'||path.startsWith('/public/app-icons/'))return new Response(png);
  if(path==='/account/files/finder')return response({token:'fixture-'+owner,ok:true});
  if(path==='/account/files'&&!url.search)return response({folders:[
    {id:'cccccccc-cccc-4ccc-accc-cccccccccccc',name:'Vault',secure:true,method:'pin'},
    ...(role?[{id:'dddddddd-dddd-4ddd-addd-dddddddddddd',name:'Revealed',secure:true,hidden:true,method:'pin'}]:[])
  ],files:[{id,name:'Owner.txt',size:owner.length}],
    appContainers:[{name:'Fixture App',client,showInFiles:true,canBrowse:true,canManage:role,icon:'/public/app-icons/fixture?v=123'}]});
  if(path==='/account/files'&&url.searchParams.has('folder'))return new Response(JSON.stringify({error:'Locked'}),{status:423});
  if(path==='/account/files/'+id)return new Response(owner);
  if(path==='/account/app-files/'+client)return response({files:[],nextCursor:null});
  if(path.startsWith('/account/file-containers/'+client)){
    if(!role)return new Response('',{status:404});
    const relative=path.slice(('/account/file-containers/'+client).length).replace(/^\//,'');
    if(!relative)return response({collections:[...new Set([...recordData.keys()].map(key=>key.split('/')[0]))].map(collection=>({collection,bytes:1024}))});
    if(!relative.includes('/'))return response({records:[...recordData].filter(([key])=>key.startsWith(relative+'/')).map(([key,row])=>({id:key.split('/')[1],revision:row.revision,contentBytes:Buffer.byteLength(JSON.stringify(row.data)),sha256:'synthetic'})),nextCursor:null});
    const existing=recordData.get(relative);
    if(method==='PUT'){
      if((existing?.revision??0)!==input.revision)return response({error:'stale'});
      recordData.set(relative,{data:input.data,revision:(existing?.revision??0)+1});return response({ok:true});
    }
    if(method==='DELETE'){assert.equal(input.revision,existing?.revision);recordData.delete(relative);return response({ok:true});}
    if(existing)return response(existing);
    return new Response('',{status:404});
  }
  return new Response('',{status:404});
};
const integration=createFinderIntegration({cookies},async path=>{openLocation=path;return '';},{
  send,showApproval:async()=>{},onError:error=>results.push(error.message),onMounts:count=>{activeMounts=count;}
});
const volumeA='/Volumes/'+alpha,volumeB='/Volumes/'+beta;
let closed=false;
try{
  await integration.start();await integration.openFiles();
  assert.equal(openLocation,volumeA);assert.equal(activeMounts,2);
  assert.equal(await readFile(join(volumeA,'Owner.txt'),'utf8'),alpha);
  assert.equal(await readFile(join(volumeB,'Owner.txt'),'utf8'),beta);
  assert.deepEqual((await readdir(join(volumeA,'Fixture App'))).filter(n=>!n.startsWith('.')&&n!=='Icon\r'),['posts']);
  assert.deepEqual((await readdir(join(volumeB,'Fixture App'))).filter(n=>!n.startsWith('.')&&n!=='Icon\r'),[]);
  const expected=await mkdtemp(join(tmpdir(),'xid-branded-proof-'));
  try{
    await nativeFinderIcon({destination:expected,kind:'folder',icon:png.toString('base64')});
    const script=`import AppKit
    import CryptoKit
    for path in CommandLine.arguments.dropFirst(){
      var rect=NSRect(x:0,y:0,width:128,height:128)
      guard let cg=NSWorkspace.shared.icon(forFile:path).cgImage(forProposedRect:&rect,context:nil,hints:nil),
      let bytes=NSBitmapImageRep(cgImage:cg).representation(using:.png,properties:[:]) else {exit(1)}
      print(SHA256.hash(data:bytes))
    }`;
    const {stdout}=await run('/usr/bin/swift',['-e',script,expected,join(volumeA,'Fixture App'),join(volumeB,'Fixture App')]);
    const [local,a,b]=stdout.trim().split('\n');
    assert.equal(a,local,'The actual mounted folder must render the registered icon');
    assert.equal(b,local,'Both account volumes must render the registered icon');
    const lockLocal=join(expected,'lock'),hiddenLocal=join(expected,'hidden'),volLocal=join(expected,'vol');
    await mkdir(lockLocal);await mkdir(hiddenLocal);await mkdir(volLocal);
    await nativeFinderIcon({destination:lockLocal,kind:'folder',fallback:'secure'});
    await nativeFinderIcon({destination:hiddenLocal,kind:'folder',fallback:'hidden'});
    await nativeFinderIcon({destination:volLocal,kind:'folder',icon:volumePng.toString('base64')});
    const {stdout:secureIcons}=await run('/usr/bin/swift',['-e',script,lockLocal,join(volumeA,'Vault'),hiddenLocal,join(volumeA,'Revealed'),volLocal,volumeA,volumeB]);
    const [localLock,mountedLock,localHidden,mountedHidden,localVol,mountedVolA,mountedVolB]=secureIcons.trim().split('\n');
    assert.equal(localLock,mountedLock);assert.equal(localHidden,mountedHidden);assert.notEqual(localLock,localHidden);
    assert.notEqual(localVol,local,'Rounded glass volume icon must differ from uncropped authnjs-512.png');
    assert.equal(mountedVolA,localVol,'First mounted volume must render the rounded glass X-Center ID volume icon');
    assert.equal(mountedVolB,localVol,'Second mounted volume must render the rounded glass X-Center ID volume icon');
    assert.ok(!(await readdir(volumeB)).includes('Revealed'));
    console.log('Verified actual Finder volume, app, secure and revealed-hidden folder icons on isolated account volumes.');
  }finally{await rm(expected,{recursive:true,force:true});}
  const record=join(volumeA,'Fixture App','posts','one.json');
  assert.deepEqual(JSON.parse(await readFile(record,'utf8')),{hello:'world'});
  await writeFile(record,JSON.stringify({hello:'updated'}));
  assert.deepEqual(recordData.get('posts/one').data,{hello:'updated'});
  const temporary=join(volumeA,'Fixture App','posts','.record.tmp');
  await writeFile(temporary,JSON.stringify({hello:'atomic replacement'}));
  await rename(temporary,record);
  assert.deepEqual(recordData.get('posts/one'),{data:{hello:'atomic replacement'},revision:3});
  const collection=join(volumeA,'Fixture App','new_records');
  await mkdir(collection);const added=join(collection,'new.json');
  await writeFile(added,JSON.stringify({new:true}));
  assert.deepEqual(recordData.get('new_records/new').data,{new:true});
  await unlink(added);assert.equal(recordData.has('new_records/new'),false);
  assert.ok(!(await readdir(volumeA)).includes('Account files'));
  // Account selection reorders cookies, but both mounts stay authorized.
  saved=[cookie('__Host-authnjs',tokenB),cookie('__Host-authnjs-switcher',tokenA)];
  cookies.emit('changed',null,saved[0]);await delay(750);
  assert.equal(activeMounts,2);
  await integration.openFiles();
  assert.equal(openLocation,volumeB);
  assert.equal(await readFile(join(volumeA,'Owner.txt'),'utf8'),alpha);
  assert.equal(await readFile(join(volumeB,'Owner.txt'),'utf8'),beta);
  saved=[cookie('__Host-authnjs',tokenB)];
  cookies.emit('changed',null,saved[0]);
  for(let attempt=0;attempt<64&&activeMounts!==1;attempt++)await delay(250);
  assert.equal(activeMounts,1);
  for(let attempt=0;attempt<64&&(await run('/sbin/mount',[])).stdout.includes(' on '+volumeA+' (webdav,');attempt++)await delay(250);
  assert.ok(!(await run('/sbin/mount',[])).stdout.includes(' on '+volumeA+' (webdav,'));
  assert.equal(await readFile(join(volumeB,'Owner.txt'),'utf8'),beta);
  // Turning Finder access off must unmount all accounts and remain off
  // even if the browser session cookies change.
  await integration.setEnabled(false);
  assert.equal(activeMounts,0);
  assert.ok(!(await run('/sbin/mount',[])).stdout.includes(' on '+volumeB+' (webdav,'));
  cookies.emit('changed',null,saved[0]);await delay(750);
  assert.equal(activeMounts,0);
  await integration.setEnabled(true);
  assert.equal(activeMounts,1);
  assert.equal(await readFile(join(volumeB,'Owner.txt'),'utf8'),beta);
  assert.deepEqual(results,[]);
  await integration.disconnect();closed=true;
  assert.equal(activeMounts,0);
  console.log('Verified two real named macOS volumes, independent account access, developer JSON read/write, direct active account opening, switch and sign-out.');
}finally{
  if(!closed)await integration.disconnect().catch(()=>{});
}
