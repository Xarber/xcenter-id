// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {bookmark,resumeFile,displayedRevision,editReplay} from './preview-continuity.ts';

const f={id:'entry',name:'private-name',size:24,sha256:'c'.repeat(64),favorite:true};
const crumbs=[{id:'one'},{id:'two',kind:'notes'}];
const page={files:[f],breadcrumbs:crumbs};
const current=bookmark('owner',['one','two'],f,'notes',false,true);

test('only the confirmed edit in this connection unblocks preview recovery',async()=>{
  const pass=editReplay();
  const pending=pass.applied(f.id);
  pass.settle([f.id]);
  assert.equal(await pending,true);
  assert.equal(await pass.applied('other'),false);
  assert.equal(await editReplay().applied(f.id,1),false);
  const failed=editReplay();
  failed.settle([]);
  failed.settle([f.id]);
  assert.equal(await failed.applied(f.id),false);
});

test('a later confirmed text read advances the open item without replacing its name or ID',()=>{
  const read={id:f.id,sha256:'4'.repeat(64),size:17,name:'another name'};
  assert.deepEqual(displayedRevision(f,read),{...f,size:17,sha256:read.sha256});
  for(const delta of [{id:'moved'},{sha256:''},{size:-1},{size:NaN}]){
    assert.equal(displayedRevision(f,{...read,...delta}),f);
  }
  assert.equal(displayedRevision(f,undefined),f);
});

test('only an exact local save can follow a changed listing on reconnect',()=>{
  const updated={...f,size:33,sha256:'7'.repeat(64)};
  const latest={...page,files:[updated]};
  const revision={id:f.id,base:f.sha256,size:updated.size,sha256:updated.sha256};
  const mark=bookmark('owner',['one','two'],f,'notes',false,true,{...revision,text:'private'});
  assert.equal('text' in mark.queued,false);
  assert.equal(resumeFile(mark,'owner',page),f);
  assert.equal(resumeFile(mark,'owner',latest),updated);
  assert.equal(resumeFile(mark,'owner',latest,()=>true),undefined);
  assert.equal(resumeFile(mark,'other',latest),undefined);
  for(const delta of [{base:'x'},{id:'other'},{sha256:'0'.repeat(64)},{size:34}]){
    const wrong=bookmark('owner',['one','two'],f,'notes',false,true,{...revision,...delta});
    assert.equal(resumeFile(wrong,'owner',latest),undefined);
  }
  for(const delta of [{favorite:false},{id:'other'},{size:32},{sha256:'1'.repeat(64)}])
    assert.equal(resumeFile(mark,'owner',{...page,files:[{...updated,...delta}]}),undefined);
  assert.equal(resumeFile(mark,'owner',{...latest,breadcrumbs:[crumbs[0],{...crumbs[1],secure:true}]}),undefined);
});

test('reconnect uses current metadata and only the active ordinary path and digest',()=>{
  assert.equal('name' in current,false);
  const latest={...f,name:'renamed'};
  assert.equal(resumeFile(current,'owner',{...page,files:[latest]}),latest);
  assert.equal(resumeFile(current,'owner',page,item=>item===f),f);
  assert.equal(resumeFile(current,'other',page),undefined);
  assert.equal(resumeFile(current,'owner',page,()=>false),undefined);
  for(const file of [{...f,id:'other'},{...f,size:10},{...f,sha256:'e'.repeat(64)},{...f,favorite:false}]){
    assert.equal(resumeFile(current,'owner',{...page,files:[file]}),undefined);
  }
  for(const breadcrumbs of [[],[crumbs[1]],[{id:'moved'},crumbs[1]],[{id:'one',secure:true},crumbs[1]],
    [crumbs[0],{...crumbs[1],hidden:true}],[crumbs[0],{...crumbs[1],kind:'code'}]]){
    assert.equal(resumeFile(current,'owner',{...page,breadcrumbs}),undefined);
  }
});
test('a standalone preview stays standalone, empty and unverified entries cannot reopen',()=>{
  const file={...f,libraryKind:'photos'};
  const anchor=bookmark('owner',[],file,'photos',true);
  assert.equal(resumeFile(anchor,'owner',{breadcrumbs:[],files:[file]}),file);
  assert.equal(resumeFile(anchor,'owner',{breadcrumbs:[],files:[{...file,libraryKind:'pdfs'}]}),undefined);
  assert.equal(resumeFile({...anchor,path:['one']},'owner',{breadcrumbs:[{id:'one',kind:'photos'}],files:[file]}),undefined);
  assert.equal(bookmark('owner',[],file,'library',true),undefined);
  for(const row of [undefined,{...f,sha256:''},{...f,size:NaN},{...f,sha256:'bad'}])assert.equal(bookmark('owner',[],row,'code',true),undefined);
});
