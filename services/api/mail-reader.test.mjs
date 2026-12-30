// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {simpleParser} from 'mailparser';
import {localAccountMessage} from './account-mail.mjs';
import {identityDomain,mailboxHost,maskedHost} from './service-domains.mjs';
import {mailPresentation,formattedMail} from './mail-reader.mjs';

const security='security@'+identityDomain;
const sample=(from,headers=1)=>({from:{value:from},headerLines:Array.from({length:headers},()=>({key:'from'}))});

test('the real linked-app notice has an authenticated sender and a safe button with a text alternative',async()=>{
  const url='https://'+identityDomain+'/apps';
  const parsed=await simpleParser(await localAccountMessage({
    subject:'New app linked',from:'X-Center ID Security <'+security+'>',to:'reader@example.test',
    paragraphs:['Sample & Co. was linked.','Review your linked apps.'],action:{label:'Review linked apps',url},
  }),{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
  const result=mailPresentation(parsed,{verified:1,admin:0},{});
  assert.deepEqual(result.sender,{name:'X-Center ID Security',service:'security'});
  assert.deepEqual(result.badges,{verified:true,admin:false});
  assert.equal(result.formattedBody.version,1);
  const blocks=result.formattedBody.blocks;
  assert.deepEqual(blocks.map(b=>b.kind),['paragraph','heading','paragraph','paragraph','action','paragraph']);
  assert.equal(blocks[0].runs[0].text,'X-Center ID');
  assert.equal(blocks[1].runs[0].text,parsed.subject);
  assert.equal(blocks.at(-1).runs[0].text,'X-Center ID · Account services');
  assert.equal(blocks.find(b=>b.kind==='action').runs[0].href,url);
  assert.match(JSON.stringify(blocks),/Sample & Co\. was linked/);
  assert.ok(parsed.text.includes(url));
});

test('only delivery trust can show a service badge or attempt a public primary address photo',()=>{
  const authors=[{name:'Security',address:security}];
  const queries=[];
  const accounts={publicProfileAvatar(user){queries.push(user);return user==='sample'?'/9j/AAAA':null;}};
  for(const [parsed,trust] of [
    [sample(authors),{verified:'1'}],[sample(authors),null],[sample(authors,2),{verified:true}],
    [sample([...authors,...authors]),{verified:true}],[sample([{address:'someone@external.test'}]),{admin:1}],
    [sample([{address:'masked@'+maskedHost}]),{admin:1}],
  ])assert.equal(mailPresentation(parsed,trust,accounts).sender.service,undefined);
  assert.deepEqual(queries,[]);
  const support=sample([{address:'support@'+identityDomain,name:'Support'}]);
  assert.equal(mailPresentation(support,{admin:true},accounts).sender.service,'support');
  const profile=sample([{address:'sample@'+mailboxHost,name:'Sample'}]);
  assert.equal(mailPresentation(profile,{verified:0},accounts).sender.picture,undefined);
  assert.equal(mailPresentation(profile,{verified:true},accounts).sender.picture,'data:image/jpeg;base64,/9j/AAAA');
  assert.equal(mailPresentation(sample([{address:'private@'+mailboxHost}]),{admin:1},accounts).sender.picture,undefined);
  assert.deepEqual(queries,['sample','private']);
});

test('formatting retains reading order, code, paragraphs and HTTPS link labels',()=>{
  const html='<h2>News</h2><p>Hi <b>friend</b>!<br><u>Thanks</u> <i>again</i>.</p>'+
    '<ul><li>One</li><li>Two</li></ul><blockquote>Reply</blockquote><pre>  a\n  b</pre><hr>'+
    '<p><a href="https://example.test/one?a=1&amp;b=2">Details</a> <del>old</del> <code>new</code></p>';
  const {blocks}=formattedMail(html);
  assert.deepEqual(blocks.map(b=>b.kind),['heading','paragraph','bullet','bullet','quote','pre','rule','paragraph']);
  assert.equal(blocks[1].runs.map(r=>r.text).join(''),'Hi friend!\nThanks again.');
  assert.deepEqual(blocks[1].runs.filter(r=>r.bold||r.underline||r.italic).map(r=>r.text),['friend','Thanks','again']);
  assert.equal(blocks[5].runs[0].text,'  a\n  b');
  assert.equal(blocks.at(-1).runs[0].href,'https://example.test/one?a=1&b=2');
  assert.ok(blocks.at(-1).runs.some(r=>r.strike)&&blocks.at(-1).runs.some(r=>r.code));
});

test('mail cannot request network resources, activate non-web schemes or register interactive elements',()=>{
  const html='<head><title>hidden</title><style>secret</style></head>'+
    '<form><button>secret</button></form><svg>secret</svg><script>secret</script><iframe>secret</iframe>'+
    '<span style="display: none">secret</span><p hidden>secret</p><p aria-hidden="true">secret</p>'+
    '<p style="background:url(https://tracker.test)">Safe</p><img src="https://tracker.test" alt="Logo" onerror="secret">'+
    ['javascript:void(0)','http://clear.test','file:///tmp','//external.test','data:text/html,test',
      'https://trusted.test@other.test/','https://bad.test\\a','https://bad.test/&#10;','https://bad.test/\u202e','https://[bad','https://example.test/'+'a'.repeat(2048)]
      .map(href=>'<a href="'+href+'">label</a>').join('');
  const doc=formattedMail(html);
  assert.ok(doc.blocks.some(b=>b.runs.some(r=>r.text==='Safe')));
  assert.ok(doc.blocks.some(b=>b.runs.some(r=>r.text==='Logo')));
  assert.doesNotMatch(JSON.stringify(doc),/secret|tracker|href|https:|javascript|hidden|onerror/);
});

test('empty, image-only and oversized or complex documents fall back to text',()=>{
  for(const input of [undefined,false,' ','<img src="https://tracker.test/">','<div>'.repeat(49)+'X','<p>a</p>'.repeat(451),
    'Body'+'<hr>'.repeat(450),'<small>a</small>'.repeat(1601),'<br>'.repeat(9010),'a'.repeat(150001),'b'.repeat(400000),'<p>'+'文'.repeat(83000)+'</p>'])
    assert.equal(formattedMail(input),undefined);
  assert.equal(formattedMail('<p>Broken <strong>but legible').blocks[0].runs.at(-1).text,'but legible');
});
