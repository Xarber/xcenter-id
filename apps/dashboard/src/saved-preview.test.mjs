import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectPreview} from './saved-preview.ts';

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
  for(const response of [{count:2,slide:0},{count:65,slide:0},{count:1,slide:0,text:'a'.repeat(1048576)}])
    assert.equal(await collectPreview('presentations','file',async()=>response),undefined);
  assert.equal(await collectPreview('models','file',async()=>{throw new Error('unsupported');}),undefined);
  let calls=0;
  for(const file of ['a.csv','a.slides.md','a.tsv'])await collectPreview('spreadsheets',file,async()=>calls++);
  assert.equal(calls,0);
});
