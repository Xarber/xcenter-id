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
