import assert from 'node:assert/strict';
import test from 'node:test';
import {ordinaryOfflineDirectory} from './offline-file-index.ts';

test('ordinary directory snapshots include undownloaded items and exclude private entries',()=>{
  const listing=ordinaryOfflineDirectory(null,{
    breadcrumbs:[],
    folders:[{id:'one',name:'Photos',size:10},{id:'two',name:'Hidden',size:25,hidden:true},
      {id:'three',name:'Secure',size:25,secure:true}],
    files:[{id:'four',name:'Example.pdf',size:10,sha256:'digest'}]
  });
  assert.deepEqual(listing.folders.map(folder=>folder.id),['one']);
  assert.deepEqual(listing.files.map(file=>file.id),['four']);
  assert.equal(listing.files[0].sha256,'digest');
});

test('directory snapshots reject a protected ancestor and mismatched navigation',()=>{
  const folder={id:'folder',name:'Folder',size:0};
  const contents={files:[],folders:[]};
  assert.equal(ordinaryOfflineDirectory('other',{...contents,breadcrumbs:[folder]}),null);
  assert.equal(ordinaryOfflineDirectory('folder',{...contents,breadcrumbs:[{...folder,secure:true}]}),null);
  assert.equal(ordinaryOfflineDirectory('folder',{...contents,breadcrumbs:[{...folder,hidden:true}]}),null);
  assert.equal(ordinaryOfflineDirectory('folder',{...contents,breadcrumbs:[folder]}).name,'Folder');
});

test('protecting a cached tree drops nested indices and local downloads only in that tree',async()=>{
  const {forgetProtectedTree}=await import('./offline-file-index.ts');
  const removed=[];
  await forgetProtectedTree('first',async id=>({folders:id==='first'?[{id:'inner'}]:[]}),
    async id=>removed.push(id),[{id:'song',folder:'inner'},{id:'other',folder:'outside'}],
    async id=>removed.push(id));
  assert.deepEqual(removed,['first','inner','song']);
});

test('a folder hidden remotely and files moved out of a listing lose their cached copies',async()=>{
  const {reconcileDirectory}=await import('./offline-file-index.ts');
  const removed=[];
  const prior={folder:null,folders:[{id:'hidden'},{id:'visible'}],files:[{id:'moved'}]};
  const next={folder:null,folders:[{id:'visible'}],files:[{id:'available'}]};
  await reconcileDirectory(prior,next,async id=>removed.push(id),async id=>removed.push(id),[
    {id:'moved',folder:null},{id:'available',folder:null},{id:'elsewhere',folder:'visible'}]);
  assert.deepEqual(removed,['hidden','moved']);
});

test('root storage snapshots retain usage without granting cached app controls',async()=>{
  const {offlineFilesPage}=await import('./offline-file-index.ts');
  const page=offlineFilesPage(ordinaryOfflineDirectory(null,{breadcrumbs:[],folders:[],files:[],
    used:10,limit:100,total:2,categories:{apps:10},appContainers:[
      {client:'test',name:'Example',bytes:10,showInFiles:true,canBrowse:true,canManage:true}]}));
  assert.equal(page.used,10);
  assert.equal(page.limit,100);
  assert.equal(page.appContainers[0].bytes,10);
  assert.equal(page.appContainers[0].canBrowse,undefined);
  assert.equal(page.appContainers[0].canManage,undefined);
});

import {refreshDirectoryTree} from './offline-file-index.ts';
test('background indexing follows ordinary folders once, excludes locked trees and stops on account change',async()=>{
  const entry={id:'a',name:'Album',size:1};
  const page={indexOwner:'owner',files:[],folders:[entry,{...entry,id:'secret',secure:true}],breadcrumbs:[]};
  const calls=[],saved=[];
  await refreshDirectoryTree('owner',async path=>{
    calls.push(path);
    return path.includes('&folder=')?{...page,breadcrumbs:[entry]}:page;
  },async data=>saved.push(data.folder),()=>true,async()=>{});
  assert.deepEqual(calls,['files?view=offline-index','files?view=offline-index&folder=a']);
  assert.deepEqual(saved,[null,'a']);
  for(const other of [true,false]){
    let live=true;
    await refreshDirectoryTree('owner',async()=>{
      live=other;
      return {...page,indexOwner:other?'another':'owner'};
    },async()=>assert.fail('stale data'),()=>live,async()=>{});
  }
});

import {purgeDirectoryIndex} from './offline-file-index.ts';
test('locking a folder invalidates a stale background response and follows pending storage writes',async()=>{
  const listing={indexOwner:'owner',files:[],folders:[],breadcrumbs:[]};
  const events=[];
  await refreshDirectoryTree('owner',async()=>{
    await purgeDirectoryIndex(async()=>events.push('lock'));
    return listing;
  },async()=>events.push('stale'),()=>true,async()=>{});
  let purge;
  await refreshDirectoryTree('owner',async()=>listing,async()=>{
    purge=purgeDirectoryIndex(async()=>events.push('erase'));
    await Promise.resolve();
    events.push('commit');
  },()=>true,async()=>{});
  await purge;
  assert.deepEqual(events,['lock','commit','erase']);
});
