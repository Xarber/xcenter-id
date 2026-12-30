// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bookPath,contactAssociations,contactSelection} from './contact-association.ts';
import {contactPicker} from './contact-picker.ts';

const friends=[{id:'one',username:'alice'},{id:'two',username:'bob'}];
const draft={id:'first.vcf',tag:'"current"'};
const contacts=[{name:draft.id,uid:'private-uid',label:'Sofía',ambiguous:false}];
const path=bookPath('one','hosted');
const links=[{id:'one',uid:contacts[0].uid,name:draft.id},{id:'two',uid:'second'}];

test('the hosted editor needs only its link index and the current contact revision',async()=>{
  const requests=[];
  const request=async route=>{requests.push(route);return {matchByTag:true,collection:'hosted',links,friends};};
  const current=await contactAssociations(request,draft.id,()=>true);
  assert.deepEqual(current.owner,friends[0]);
  assert.deepEqual([...current.taken],['two']);
  assert.deepEqual(await contactSelection(request,path,draft,current.byTag),
    {name:draft.id,tag:draft.tag,onlyIfAvailable:true});
  assert.deepEqual(requests,['friends/contact-links?view=contacts']);
});

test('legacy linking resolves unambiguous ids only, even without a contact revision',async()=>{
  const book={contacts:contacts.slice()};
  const request=async route=>route==='friends'?{friends}:route===path?book:{links,collection:'hosted'};
  const load=()=>contactAssociations(request,draft.id,()=>true);
  assert.deepEqual((await load()).owner,friends[0]);
  assert.deepEqual(await contactSelection(request,path,{id:draft.id},true),
    {name:draft.id,uid:contacts[0].uid,onlyIfAvailable:true});
  book.contacts=[{...contacts[0],ambiguous:true}];
  assert.equal((await load()).owner,undefined);
  assert.equal(await contactSelection(request,path,draft,false),undefined);
});

test('an editor dismissed while loading does not continue reading or publish stale names',async()=>{
  for(const stop of [1,2,3]){
    let calls=0;
    const result=await contactAssociations(async()=>[{links,collection:'hosted'},{friends},{contacts}][calls++],
      draft.id,()=>calls<stop);
    assert.equal(result,undefined);
    assert.equal(calls,stop);
  }
});

test('search includes all 2,000 hosted choices with folded accents but no internal ids',()=>{
  const list=[...Array.from({length:1999},(_,i)=>({label:'User '+i,name:String(i),uid:'secret'+i})),...contacts];
  const search=contactPicker(list,'en');
  assert.equal(search('').length,2000);
  assert.equal(search('User')[2].label,'User 2');
  assert.deepEqual(search('SOFIA'),contacts);
  assert.deepEqual(search('private-uid'),[]);
  assert.equal(list.at(-1),contacts[0]);
});
