// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {editDirectoryBody} from './directory-edit.mjs';
import {calendarSummary} from './calendar-summary.mjs';
import {contactSummary,contactPhoto,makePortrait} from './directory-attributes.mjs';
const unfold=body=>body.replace(/\r?\n[ \t]/g,'');
const card=(...lines)=>['BEGIN:VCARD','VERSION:3.0','UID:example','FN:Ada Example',...lines,'END:VCARD',''].join('\r\n');
const event={title:'Review',start:'20271224T090000Z',end:'20271224T100000Z'};
const create=details=>editDirectoryBody('calendar',{...event,...details});
const read=doc=>contactSummary(unfold(doc));

test('grouped Apple fields keep custom labels, repeated methods, escaped components and native extensions',()=>{
  const apple=card('N:Example;Ada;Dee;Dr.;Sr.','ORG:Lab\\; Test;Research;EU','TITLE:Scientist','NICKNAME:Ace','BDAY:19960229',
    'item1.TEL;TYPE=CELL;TYPE=VOICE:tel:+39001','item1.X-ABLabel:_$!<Mobile>!$_','item2.EMAIL;TYPE=HOME:one@example.test','item2.X-ABLabel:Lab',
    'item3.EMAIL:other@example.test','item3.X-ABLabel:Office','TEL;TYPE=WORK:200','item4.ADR;TYPE=HOME:PO;4;Route\\; 3;Rome;Lazio;00010;Italy',
    'item4.X-ABLabel:Summer','item4.X-ABADR:it','item5.X-ABRELATEDNAMES:Sam','item5.X-ABLabel:Sister','item6.X-ABDATE:2012-02-29',
    'item6.X-ABLabel:Anniversary','X-APPLE-CUSTOM-ID:a','URL:https://example.test/hello');
  const current=read(apple);
  assert.equal(current.email,'one@example.test');
  assert.equal(current.phone,'+39001');
  assert.equal(current.phoneLabel,'Mobile');
  assert.equal(current.emailLabel,'Lab');
  assert.equal(current.additionalMethods,2);
  assert.equal(current.firstName,'Ada');
  assert.equal(current.department,'Research');
  assert.equal(current.birthday,'1996-02-29');
  const [email,phone,address,relative,date,url]=current.attributes;
  assert.equal(address.street,'Route; 3');
  assert.equal(relative.label,'Sister');
  assert.equal(date.value,'2012-02-29');
  assert.equal(url.kind,'url');
  const changed=editDirectoryBody('contacts',{emailLabel:'Research, personal',phone:'+39002',firstName:'Adele',department:'Optics',
    attributeChanges:[{id:email.id,kind:'email',remove:true},{id:phone.id,kind:'phone',label:'Studio'},
      {id:address.id,kind:'address',city:'Milan'},{kind:'custom',label:'Door 🔑, #',value:'Blue; left, #2'}]},apple);
  assert.match(changed,/item1.TEL;TYPE=CELL;TYPE=VOICE:tel:\+39002/);
  assert.match(changed,/item2.X-ABLabel:Research\\, personal/);
  assert.match(changed,/ORG:Lab\\; Test;Optics;EU/);
  assert.match(changed,/N:Example;Adele;Dee;Dr.;Sr./);
  assert.doesNotMatch(changed,/item3\./);
  assert.match(changed,/item4.X-ABADR:it/);
  assert.match(changed,/X-APPLE-CUSTOM-ID:a/);
  const updated=read(changed);
  assert.equal(updated.additionalMethods,1);
  assert.equal(updated.attributes[0].label,'Studio');
  assert.equal(updated.attributes[1].city,'Milan');
  assert.equal(updated.attributes[1].street,address.street);
  assert.equal(updated.attributes.at(-1).label,'Door 🔑, #');
  assert.equal(updated.attributes.at(-1).value,'Blue; left, #2');
  const single=editDirectoryBody('contacts',{phone:'',email:''},changed);
  assert.doesNotMatch(single,/^item[12]\./m);
  assert.equal(read(single).phone,'200');
});

test('a given name does not become a duplicate surname, and quoted parameters survive edits',()=>{
  const created=editDirectoryBody('contacts',{title:'Zoe',firstName:'Zoe'});
  assert.match(created,/\r\nN:;Zoe;;;\r\n/);
  assert.equal(read(created).lastName,undefined);
  const source=create({location:'North'}).replace('LOCATION:North','LOCATION;ALTREP="https://example.test/room":North');
  const updated=editDirectoryBody('calendar',{location:'South'},source);
  assert.ok(updated.includes('LOCATION;ALTREP="https://example.test/room":South'));
  assert.equal(calendarSummary(unfold(updated)).location,'South');
});

test('Apple address label edits preserve the country and removal clears its own companions only',()=>{
  const apple=card('item1.ADR;TYPE=HOME:;;42 Test Street;Bath;;;UK','item1.X-ABADR:gb','item1.X-ABLabel:Summer','item2.X-ABADR:it');
  const {id}=read(apple).attributes[0];
  const update=change=>editDirectoryBody('contacts',{attributeChanges:[{id,kind:'address',...change}]},apple);
  const next=update({label:'Winter'});
  assert.equal(read(next).attributes[0].label,'Winter');
  assert.match(next,/item1.X-ABADR:gb/);
  const removed=update({remove:true});
  assert.doesNotMatch(removed,/item1\./);
  assert.match(removed,/item2.X-ABADR:it/);
});

test('new details use standard fields, distinct groups and an opaque extension for user attributes',()=>{
  const created=editDirectoryBody('contacts',{title:'Zoe',phone:'44',phoneLabel:'In town',email:'join@example.test',emailLabel:'Signup',
    nickname:'Z',jobTitle:'Creator',birthday:'2000-02-29',company:'Studio',department:'Design',
    attributeChanges:[{kind:'email',value:'more@example.test',label:'Extra'},{kind:'related',value:'Mo',label:'Sibling'},
      {kind:'address',street:'42 Test Street',city:'Bath',label:'Vacation'},{kind:'date',value:'2010-01-03',label:'Met'},
      {kind:'custom',label:'Member code',value:'007'}]});
  const result=read(created);
  assert.equal(result.additionalMethods,1);
  assert.equal(result.phoneLabel,'In town');
  assert.equal(result.emailLabel,'Signup');
  assert.equal(result.birthday,'2000-02-29');
  assert.equal(result.jobTitle,'Creator');
  assert.equal(result.nickname,'Z');
  assert.equal(result.attributes[2].street,'42 Test Street');
  assert.equal(result.attributes[4].label,'Member code');
  const long=card(...Array.from({length:42},(_,i)=>'TEL:'+i));
  assert.equal(read(long).attributes.length,32);
  assert.equal(read(long).additionalMethods,41);
  assert.ok(read(long).moreAttributes);
  assert.equal(read(editDirectoryBody('contacts',{jobTitle:'Engineer'},long)).additionalMethods,41);
});

test('display reminders, category list and custom event fields survive updates alongside private alarm content',()=>{
  const body=create({availability:'TRANSPARENT',categories:'One, Two',status:'TENTATIVE',privacy:'CONFIDENTIAL',priority:'1',
    url:'https://example.test/meet?a=hello&b=yes',reminderMinutes:15,attributeChanges:[{kind:'custom',label:'Gate',value:'south'}]});
  const alarm='BEGIN:VALARM\r\nACTION:EMAIL\r\nTRIGGER:-PT15M\r\nATTENDEE:mailto:example@example.test\r\nDESCRIPTION:private\r\nEND:VALARM';
  const original=body.replace('END:VEVENT',alarm+'\r\nX-APPLE-TRAVEL-DURATION:PT10M\r\nEND:VEVENT');
  const data=calendarSummary(unfold(original));
  assert.equal(data.priority,'1');
  assert.equal(data.status,'TENTATIVE');
  assert.equal(data.privacy,'CONFIDENTIAL');
  assert.equal(data.reminderMinutes,15);
  assert.equal(data.attributes[0].label,'Gate');
  assert.doesNotMatch(JSON.stringify(data),/private|ATTENDEE|example@/);
  const next=editDirectoryBody('calendar',{availability:'OPAQUE',reminderMinutes:0,
    attributeChanges:[{id:data.attributes[0].id,kind:'custom',value:'north'}]},original);
  assert.equal(calendarSummary(unfold(next)).attributes[0].value,'north');
  assert.equal(calendarSummary(next).reminderMinutes,0);
  assert.ok(next.includes(alarm));
  const clear=editDirectoryBody('calendar',{reminderMinutes:null,priority:'',status:'',url:''},next);
  assert.ok(clear.includes(alarm));
  assert.ok(clear.includes('X-APPLE-TRAVEL-DURATION:PT10M'));
  assert.doesNotMatch(clear,/ACTION:DISPLAY|^URL:|^STATUS:|^PRIORITY:/m);
  assert.equal(calendarSummary(clear).reminderMinutes,undefined);
});

test('extended edits cannot insert properties, modify arbitrary lines, load links or introduce invalid alerts',()=>{
  const source=card('TEL:123','item1.EMAIL:one@example.test','TEL:234','PHOTO:https://example.test/portrait');
  const {id}=read(source).attributes[0];
  for(const input of [{phoneLabel:'x\r\nEMAIL:x'},{emailLabel:'\0'},{nickname:'a\nb'},{birthday:'2026-02-29'},{jobTitle:1},
    {attributeChanges:[{kind:'custom',label:'UID',value:'\r\nBAD:yes'}]},{attributeChanges:[{kind:'UID',id:1,value:'changed'}]},
    {attributeChanges:[{kind:'phone',id,remove:true},{kind:'phone',id,remove:true}]},
    {attributeChanges:[{kind:'url',value:'javascript:abc'}]},{attributeChanges:[{kind:'address',street:'a\nb'}]},
    {attributeChanges:[{kind:'custom',value:'test'}]}])assert.throws(()=>editDirectoryBody('contacts',input,source));
  assert.equal(contactPhoto(source),undefined);
  assert.equal(read(source).hasPhoto,undefined);
  for(const input of [{status:'CANCELLED'},{priority:'-1'},{availability:'x'},{privacy:'unknown'},{reminderMinutes:1.5},{reminderMinutes:40321},
    {url:'https://user:pass@example.test'},{attributeChanges:[{kind:'email',value:'hi'}]}])assert.throws(()=>create(input));
});

test('portraits are bounded, re-encoded and folded for both vCard 3 and 4',async()=>{
  const original=await sharp({create:{width:80,height:70,channels:3,background:'red'}}).withMetadata({orientation:3}).png().toBuffer();
  const base64=await makePortrait(original.toString('base64'));
  for(const version of ['3.0','4.0']){
    const source=card('X-KEEP:yes').replace('3.0',version);
    const result=editDirectoryBody('contacts',{birthday:'2000-02-29'},source,base64);
    assert.ok(result.includes(version==='3.0'?'PHOTO;ENCODING=b;TYPE=JPEG:':'PHOTO:data:image/jpeg;base64,'));
    assert.equal(contactPhoto(result),base64);
    assert.equal(read(result).hasPhoto,true);
    assert.doesNotMatch(JSON.stringify(read(result)),/\/9j\//);
    const small=await makePortrait(contactPhoto(result),true);
    const metadata=await sharp(Buffer.from(small,'base64')).metadata();
    assert.deepEqual([metadata.width,metadata.height,metadata.format,metadata.exif],[128,128,'jpeg',undefined]);
    assert.ok(result.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
    const other=editDirectoryBody('contacts',{nickname:'S'},result);
    assert.equal(contactPhoto(other),base64);
    const removed=editDirectoryBody('contacts',{},other,null);
    assert.doesNotMatch(removed,/PHOTO/);
    assert.match(removed,/X-KEEP:yes/);
  }
  for(const invalid of ['https://example.test/a','/9j/bad','/9j/'+'a'.repeat(150001),'eA=='])await assert.rejects(makePortrait(invalid));
});

test('Apple birthdays with omitted years do not show a fabricated year or change on an unrelated edit',()=>{
  const original=card('BDAY;X-APPLE-OMIT-YEAR=1604:1604-02-29');
  assert.equal(read(original).birthday,'--0229');
  assert.ok(editDirectoryBody('contacts',{title:'Renamed'},original).includes('BDAY;X-APPLE-OMIT-YEAR=1604:1604-02-29'));
});
