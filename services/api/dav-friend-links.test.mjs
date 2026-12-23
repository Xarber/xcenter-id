import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createDavFriendRoutes,openDavFriendLinks,parseAddressBook} from './dav-friend-links.mjs';

test('CardDAV explicitly lists duplicates and does not infer a friend match from a name',()=>{
  const account={endpoint:'https://contacts.example.test/addressbook/',kind:'carddav'};
  function resource(href,uid){
    return '<d:response><d:href>'+href+'</d:href><d:propstat><d:prop><c:address-data>'+
      'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Same Name\r\nUID:'+uid+'\r\nEND:VCARD'+
      '</c:address-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
  }
  const bytes=Buffer.from('<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">'+
    resource('/addressbook/old.vcf','one')+resource('/addressbook/new.vcf','two')+
    resource('/addressbook/duplicate.vcf','two')+
    resource('https://unrelated.example.test/addressbook/other.vcf','three')+'</d:multistatus>');
  assert.deepEqual(parseAddressBook(account,bytes).contacts,[
    {name:'old.vcf',uid:'one',label:'Same Name',ambiguous:false},
    {name:'new.vcf',uid:'two',label:'Same Name',ambiguous:true},
    {name:'duplicate.vcf',uid:'two',label:'Same Name',ambiguous:true},
  ]);
});

test('Synchronized mappings are isolated to the account, stable friend identity and current friendship',t=>{
  const links=openDavFriendLinks(':memory:',Buffer.alloc(32,8));
  t.after(()=>links.close());
  links.write('owner','friend','first','collection','stable-card-uid','configured-source');
  assert.equal(links.read('owner','friend','first').uid,'stable-card-uid');
  assert.equal(links.read('friend','owner','first'),null);
  assert.equal(links.read('owner','friend','new-friendship'),null);
  assert.equal(links.read('owner','other-friend','first'),null);
  links.remove('owner','friend','first');
  assert.equal(links.read('owner','friend','first'),null);
});

test('A contact links to at most one friend in the same address book',t=>{
  const links=openDavFriendLinks(':memory:',Buffer.alloc(32,8));
  t.after(()=>links.close());
  links.write('owner','alice','rel-alice','book','card-1','source');
  assert.equal(links.linkedElsewhere('owner','alice','book','card-1'),null,'its own link is not a duplicate');
  assert.equal(links.linkedElsewhere('owner','bob','book','card-1'),'rel-alice');
  assert.equal(links.linkedElsewhere('owner','bob','book','card-2'),null);
  assert.equal(links.linkedElsewhere('owner','bob','other-book','card-1'),null);
  assert.equal(links.linkedElsewhere('stranger','bob','book','card-1'),null);
  links.remove('owner','alice','rel-alice');
  assert.equal(links.linkedElsewhere('owner','bob','book','card-1'),null,'unlinking frees the contact');
});

test('The link route refuses a contact that is already linked to another friend',async t=>{
  const links=openDavFriendLinks(':memory:',Buffer.alloc(32,8));
  t.after(()=>links.close());
  const book='32345678-1234-4234-8234-123456789011';
  const rel={alice:'22345678-1234-4234-8234-123456789011',bob:'22345678-1234-4234-8234-123456789012'};
  const account={id:book,kind:'carddav',enabled:true,endpoint:'https://dav.example.test/books/main/',username:'u'};
  const card=(name,uid)=>`<d:response><d:href>/books/main/${name}</d:href><d:propstat><d:prop><c:address-data>BEGIN:VCARD\nUID:${uid}\nFN:${name}\nEND:VCARD</c:address-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const body=Buffer.from(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">${card('grace.vcf','u-grace')}${card('ada.vcf','u-ada')}</d:multistatus>`);
  const routes=createDavFriendRoutes({
    accounts:{current:()=>({owner:'owner'}),allowsMutation:()=>true},
    friends:{list:()=>[{id:rel.alice,owner:'alice'},{id:rel.bob,owner:'bob'}],linked:(owner,friend)=>rel[friend]},
    collections:{list:()=>[account],get:()=>account},
    links,transport:async()=>({status:207,body}),
  });
  const call=async(friend,payload)=>{
    const req=Readable.from([Buffer.from(JSON.stringify(payload))]);
    Object.assign(req,{method:'PUT',headers:{'x-authnjs-request':'account-consent'}});
    let status,text='';
    const res={writeHead(code){status=code;return {end(value){text=value;}};}};
    await routes(req,res,`/account/friends/${rel[friend]}/contact-link/${book}`);
    return {status,body:JSON.parse(text)};
  };
  assert.equal((await call('alice',{name:'grace.vcf',uid:'u-grace'})).status,200);
  assert.equal((await call('alice',{name:'grace.vcf',uid:'u-grace'})).status,200,'relinking the same friend is allowed');
  const index=async(method='GET')=>{
    let result;
    await routes({method},{writeHead(status,headers){return {end(body){result={status,headers,body:JSON.parse(body)};}};}},'/account/friends/contact-links');
    return result;
  };
  assert.equal((await index('POST')).status,405);
  links.write('other','bob',rel.bob,book,'not-visible','private');
  links.write('owner','bob','old-relationship',book,'stale','old');
  const current=await index();
  assert.equal(current.headers['Cache-Control'],'no-store');
  assert.deepEqual(current.body,{collection:book,links:[{id:rel.alice,uid:'u-grace'}]});
  account.enabled=false;
  assert.deepEqual((await index()).body,{collection:null,links:[]});
  account.enabled=true;
  const reassignment=await call('alice',{name:'ada.vcf',uid:'u-ada',onlyIfAvailable:true});
  assert.equal(reassignment.status,409);
  assert.equal(reassignment.body.taken,true);
  assert.deepEqual((await index()).body,current.body);
  const duplicate=await call('bob',{name:'grace.vcf',uid:'u-grace'});
  assert.equal(duplicate.status,409);
  assert.equal(duplicate.body.friend,rel.alice);
  assert.equal(links.read('owner','bob',rel.bob),null);
  assert.equal((await call('bob',{name:'ada.vcf',uid:'u-ada'})).status,200,'another contact is fine');
});
