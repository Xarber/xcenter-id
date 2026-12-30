// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mailPerson,mailContent,mailLink,plainMail} from './mail-reader.ts';
import {identityDomain} from './service-domains.ts';

test('legacy flags can never put a number in the message header',()=>{
  const from='"X-Center ID Security" <security@'+identityDomain+'>';
  const p=mailPerson({from,badges:{admin:0,verified:1}});
  assert.equal(p.service,true);
  assert.equal(p.admin,false);
  assert.equal(p.verified,true);
  assert.equal(p.name,'X-Center ID Security');
  assert.equal(p.address,'security@'+identityDomain);
  assert.equal(mailPerson({from,badges:{verified:'true'}}).service,false);
  assert.equal(mailPerson({from,badges:{verified:1},sender:{name:'unverified'}}).service,false);
  assert.equal(mailPerson({from:'Support <support@'+identityDomain+'>',badges:{admin:true}}).service,true);
  assert.equal(mailPerson({from:'Avery Chen <person@example.test>'}).initials,'AC');
  assert.equal(mailPerson({from:'person@example.test'}).name,'person@example.test');
  assert.equal(mailPerson({from:'"N. \\"River\\"" <p@example.test>'}).name,'N. "River"');
  assert.equal(mailPerson({from:''}).name,'');
});

test('the sender portrait can never load a remote image supplied by a message',()=>{
  const from='demo@example.test';
  const badges={verified:true};
  const jpg='data:image/jpeg;base64,/9j/AAAA';
  const image=picture=>mailPerson({from,sender:{name:'A',picture},badges}).picture;
  assert.equal(image(jpg),jpg);
  assert.equal(mailPerson({from,sender:{name:'A',picture:jpg}}).picture,undefined);
  for(const p of ['https://tracker.test','data:image/svg+xml;base64,AAAA','data:image/jpeg;base64,AAAA',jpg+'a'.repeat(270000)])
    assert.equal(image(p),undefined);
});

test('an incomplete older notice falls back to its text and action, without changing the saved message',()=>{
  const subject='New app linked';
  const block=(text,kind='paragraph')=>({kind,runs:[{text}]});
  const body=[block('X-Center ID'),block(subject,'heading'),block('A new app.')];
  const mail={subject,text:subject+'\r\n\r\nA new app.',formattedBody:{version:1,blocks:body}};
  assert.deepEqual(mailContent(mail,true).blocks,body.slice(2));
  assert.deepEqual(mailContent(mail,false).blocks,body);
  assert.equal(mail.formattedBody.blocks.length,3);
  assert.equal(plainMail(mail,true),'A new app.');
  assert.equal(plainMail(mail,false),mail.text);
  assert.equal(plainMail({...mail,text:subject},true),subject);
  for(const formattedBody of [undefined,{version:2,blocks:body},{version:1,blocks:[{kind:'action',runs:[]}]},
    {version:1,blocks:[{kind:'paragraph',runs:[{text:0}]}]},{version:1,blocks:Array(451).fill(body[0])}])
    assert.deepEqual(mailContent({subject,formattedBody},true).blocks,[]);
});

test('only the complete verified account template gets a card, keeping its action and separate footer',()=>{
  const subject='New app linked',brand='X-Center ID',footer='X-Center ID · Account services';
  const paragraph=text=>({kind:'paragraph',runs:[{text}]});
  const action={kind:'action',runs:[{href:'https://'+identityDomain+'/apps',text:'Review linked apps'}]};
  const body=[paragraph('One.'),paragraph('Two.'),action];
  const blocks=[paragraph(brand),{kind:'heading',runs:[{text:subject}]},...body,paragraph(footer)];
  const read=(rows,trusted=true)=>mailContent({subject,formattedBody:{version:1,blocks:rows}},trusted);
  assert.deepEqual(read(blocks),{blocks:body,notice:{brand,title:subject,footer}});
  assert.deepEqual(read(blocks,false),{blocks});
  for(const idx of [0,1,blocks.length-1]){
    const changed=structuredClone(blocks);
    changed[idx].runs[0].text='Different';
    assert.equal(read(changed).notice,undefined);
    const linked=structuredClone(blocks);
    linked[idx].runs[0].href='https://example.test';
    assert.equal(read(linked).notice,undefined);
    assert.ok(read(linked).blocks.includes(linked[idx]));
  }
  assert.equal(read(blocks.slice(0,-1)).notice,undefined);
  assert.equal(blocks.length,6);
});

test('the final link check rejects unsupported or misleading URLs and labels off-site links',()=>{
  const url='https://'+identityDomain+'/apps';
  assert.deepEqual(mailLink(url),{url,host:identityDomain,local:true});
  assert.equal(mailLink('https://'+identityDomain+'.example.test/path').local,false);
  for(const bad of [null,'','data:,','javascript:alert(1)','http://example.test','https://bad:actor@example.test','https://127.0.0.1\\example.test','https://[bad','https://e.test/\u202e',url+' ',url+'A'.repeat(2048)])
    assert.equal(mailLink(bad),undefined);
});
