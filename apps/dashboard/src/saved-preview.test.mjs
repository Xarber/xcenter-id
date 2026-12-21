import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectPreview,fitsSavedPreview,maxPreviewBytes} from './saved-preview.ts';

test('downloads every sheet and slide using existing document page routes',async()=>{
  for(const kind of ['spreadsheets','presentations']){
    const value=await collectPreview(kind,'file',async query=>{
      const page=Number(new URLSearchParams(query).get('page'));
      return kind==='presentations'?{count:3,slide:page}:{sheets:['a','b','c'],sheet:page};
    });
    assert.equal(value.pages.length,3);
  }
});
test('offline preview uses raster vectors and structured metadata only',async()=>{
  assert.equal((await collectPreview('vector','file.svg',async q=>q==='vector=1&raster=1'?{mime:'image/png'}:null)).type,'vector');
  assert.equal(await collectPreview('vector','file.svg',async()=>({mime:'image/svg+xml'})),undefined);
  assert.equal((await collectPreview('apps','app',async()=>({platform:'iOS'}))).info.platform,'iOS');
  assert.equal((await collectPreview('zip','a.zip',async()=>({entries:[],total:0}))).total,0);
  assert.equal((await collectPreview('models','a.obj',async()=>({triangles:[]}))).type,'document');
});
test('never silently save a partial or oversized rendition',async()=>{
  for(const response of [{count:2,slide:0},{count:201,slide:0},{count:1,slide:0,text:'紙'.repeat(3*1024*1024)}])
    assert.equal(await collectPreview('presentations','file',async()=>response),undefined);
  assert.equal(await collectPreview('models','file',async()=>{throw new Error('unsupported');}),undefined);
  let calls=0;
  for(const file of ['a.csv','a.slides.md','a.tsv'])await collectPreview('spreadsheets',file,async()=>calls++);
  assert.equal(calls,0);
});

test('saved thumbnails retain only bounded JPEG bytes and omit location data',async()=>{
  const {collectThumbnail}=await import('./saved-preview.ts');
  for(const kind of ['photos','music','code','pdfs']){
    let url;
    assert.equal(await collectThumbnail(kind,async part=>{
      url=part;
      return {preview:'/9j/AAAA',location:'private'};
    }),'/9j/AAAA');
    assert.equal(url,kind==='photos'?'preview=1':'thumbnail=1');
  }
  for(const preview of ['<svg/>','/9j/'+'A'.repeat(262144),null]){
    assert.equal(await collectThumbnail('photos',async()=>({preview})),undefined);
  }
  assert.equal(await collectThumbnail('photos',async()=>{throw Error('offline');}),undefined);
});

test('saved audio retains bounded tags, artwork and lyrics without unrelated metadata',async()=>{
  const {offlineViewerAnswer}=await import('./offline-viewer-reads.ts');
  const lyrics={timing:'plain',source:'embedded',lines:[{text:'A test line',start:null}]};
  const preview=await collectPreview('music','demo.mp3',async query=>query==='lyrics=1'?{lyrics}:
    {artist:'Example',title:'Title',artwork:'/9j/AAAA',location:'private'});
  const copy={name:'demo.mp3',sha256:'saved',preview};
  assert.deepEqual(offlineViewerAnswer('lyrics=1',copy),{lyrics});
  assert.deepEqual(offlineViewerAnswer('audioMetadata=1',copy),
    {artist:'Example',title:'Title',artwork:'/9j/AAAA',album:undefined});
  const bad=await collectPreview('music','test.mp3',async()=>({lyrics:{lines:['x'.repeat(262145)]},artwork:'<svg/>'}));
  assert.equal(bad.lyrics,undefined);
  assert.equal(bad.details.artwork,undefined);
});


test('saved pages follow the live renderer limits, reject drifting indexes and count UTF-8 bytes',async()=>{
  const {offlineViewerAnswer}=await import('./offline-viewer-reads.ts');
  const deck=await collectPreview('presentations','deck.pptx',async query=>({
    count:200,slide:Number(new URLSearchParams(query).get('page')),paragraphs:['a'.repeat(6000)]}));
  assert.equal(offlineViewerAnswer('document=1&page=199',{preview:deck}).slide,199);
  let page=0;
  assert.equal(await collectPreview('presentations','file',async()=>({count:2+page,slide:page++})),undefined);
  page=0;
  assert.equal(await collectPreview('spreadsheets','file',async()=>({sheets:['first',String(page)],sheet:page++})),undefined);
  assert.equal(await collectPreview('spreadsheets','file',async()=>({sheets:Array(101).fill('a'),sheet:0})),undefined);
});

test('preview budget is per account and replacing one copy does not count it twice',()=>{
  const full=Array.from({length:16},(_,i)=>({id:String(i),previewBytes:maxPreviewBytes,rendered:true}));
  assert.equal(fitsSavedPreview(full,'extra',1),false);
  assert.equal(fitsSavedPreview(full,'0',maxPreviewBytes),true);
  assert.equal(fitsSavedPreview(full,'0',maxPreviewBytes+1),false);
  const old=full.slice(1).concat([{id:'legacy',rendered:true}]);
  assert.equal(fitsSavedPreview(old,'extra',maxPreviewBytes),false);
  assert.equal(fitsSavedPreview(old,'extra',1),true);
  assert.equal(fitsSavedPreview(old,'extra',NaN),false);
  assert.equal(fitsSavedPreview([{id:'bad',rendered:true,previewBytes:-1},...full.slice(1)],'new',1),false);
});
