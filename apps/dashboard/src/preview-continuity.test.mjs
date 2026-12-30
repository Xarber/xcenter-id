// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {bookmark,resumeFile} from './preview-continuity.ts';

const f={id:'entry',name:'private-name',size:24,sha256:'c'.repeat(64),favorite:true};
const crumbs=[{id:'one'},{id:'two',kind:'notes'}];
const page={files:[f],breadcrumbs:crumbs};
const current=bookmark('owner',['one','two'],f,'notes',false,true);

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
