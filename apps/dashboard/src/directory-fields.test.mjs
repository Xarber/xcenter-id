// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {additionalMethods,detailPatch,completeFields,contactAction,localBirthday,searchDetails} from './directory-fields.ts';
import {changedPortrait,canCacheDashboardRead,sanitizeDashboardRead} from './offline-dashboard-data.ts';
import {nativeRouteKey,sidebarNativeRoutes,pushNativeRoute,dismissNativeRoute} from './native-navigation.ts';
import {sameNestedRoute} from './web-navigation.ts';

const original={title:'Card',phone:'44',email:'one@example.test',hasPhoto:true,attributes:[
  {kind:'phone',label:'Studio',value:'1234',id:10},
  {kind:'email',label:'School',value:'two@example.test',id:3},
  {kind:'address',label:'Family',street:'42 Test Street',city:'Rome',value:'',id:4},
  {kind:'custom',label:'Badge',value:'Two',id:7},
]};
test('the list counts hidden phone and email values only, and the full set remains searchable',()=>{
  assert.equal(additionalMethods(original),2);
  assert.equal(additionalMethods({...original,additionalMethods:100}),100);
  assert.equal(additionalMethods({}),0);
  for(const field of ['Badge','two@example.test','Studio','1234','Rome'])assert.ok(searchDetails(original).includes(field));
});
test('only changed details go on the wire, including an explicit photo or field removal',()=>{
  assert.deepEqual(detailPatch({...original,title:'New name'},original),{});
  const [phone,email,address,custom]=original.attributes;
  const updated={...original,photo:null,attributes:[phone,{...email,label:'School and work'},{...address,city:'Berlin'},{kind:'related',label:'Father',value:'Tom'}]};
  assert.deepEqual(detailPatch(updated,original),{photo:null,attributeChanges:[
    {kind:'custom',id:custom.id,remove:true},{kind:'email',id:email.id,label:'School and work'},
    {kind:'address',id:address.id,city:'Berlin'},{kind:'related',label:'Father',value:'Tom'}]});
  assert.deepEqual(detailPatch({reminderMinutes:0,privacy:'PRIVATE'}),{reminderMinutes:0,privacy:'PRIVATE'});
  assert.deepEqual(detailPatch({reminderMinutes:null},{reminderMinutes:0}),{reminderMinutes:null});
  assert.ok(completeFields(updated,original));
  assert.ok(!completeFields({emailLabel:'Personal'}));
  assert.ok(!completeFields({phoneLabel:'Office'}));
  assert.ok(completeFields({phone:'',phoneLabel:'Office'},original));
  assert.ok(!completeFields({attributes:[{kind:'custom',value:'Private',label:''}]}));
  assert.ok(!completeFields({url:'javascript:bad'}));
  assert.ok(completeFields({url:'https://example.test/'}));
  assert.deepEqual(detailPatch({attributes:[{kind:'email',label:'',value:''}]}),{});
  assert.equal(localBirthday('1998-12-30').getDate(),30);
  assert.equal(localBirthday('--0229'),undefined);
});
test('actions only open explicitly selected supported links',()=>{
  assert.equal(contactAction('email','user@example.test',true),'mailto:user@example.test');
  assert.equal(contactAction('phone','+1 (234) 567',false),'tel:+1234567');
  assert.equal(contactAction('phone','+1 (234) 567',true),'');
  assert.equal(contactAction('url','https://example.test',true),'https://example.test/');
  for(const url of ['javascript:something','file:///file','https://a:b@example.test'])assert.equal(contactAction('url',url,true),'');
  assert.equal(contactAction('email','user@example.test?bcc=test@example.test',true),'');
});
test('cache accepts only versioned JPEG portraits and retires them after replacement or deletion',()=>{
  const path='contacts/photo/card.vcf',valid={tag:'"'+('5'.repeat(64))+'"',photo:'/9j/YWJj'};
  assert.ok(canCacheDashboardRead(path));
  assert.deepEqual(sanitizeDashboardRead(path,{...valid,original:'private'}),valid);
  for(const photo of ['https://example.test',null,'/9j/'+'a'.repeat(45000)])assert.equal(sanitizeDashboardRead(path,{...valid,photo}),null);
  for(const id of ['../me','a?script','a#private','group/other.vcf'])assert.equal(canCacheDashboardRead('contacts/photo/'+id),false);
  assert.deepEqual(changedPortrait('contacts','POST',{id:'card.vcf',action:'delete'}),[path]);
  assert.deepEqual(changedPortrait('contacts','POST',{id:'card.vcf',action:'update',photo:null}),[path]);
  assert.deepEqual(changedPortrait('contacts','POST',{id:'card.vcf',action:'update',nickname:'Another'}),[]);
});
test('contact card and editor own separate native stack entries and browser back preserves the list',()=>{
  const base=sidebarNativeRoutes('contacts','dashboard');
  const card={...base[1],detail:{kind:'contact',id:'example.vcf'}};
  const editor={...card,detail:{kind:'contact-edit',id:'example.vcf'}};
  const preview=pushNativeRoute(base,card);
  const stack=pushNativeRoute(preview,editor);
  assert.equal(stack.length,4);
  assert.deepEqual(dismissNativeRoute(stack,nativeRouteKey(editor)),preview);
  assert.deepEqual(dismissNativeRoute(stack,nativeRouteKey(editor),2),base);
  const url=path=>new URL('https://example.test/'+path);
  assert.equal(sameNestedRoute(url('contacts'),url('contacts')),true);
  assert.equal(sameNestedRoute(url('contacts'),url('calendar')),false);
});
