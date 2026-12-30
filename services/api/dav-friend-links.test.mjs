import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DirectoryBusy} from './directory-dashboard.mjs';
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

test('hosted choices resolve links on either side of the legacy limit and revalidate privacy before saving',async t=>{
  const links=openDavFriendLinks(':memory:',Buffer.alloc(32,7));
  t.after(()=>links.close());
  const book='32345678-1234-4234-8234-123456789011';
  const relationship='22345678-1234-4234-8234-123456789011';
  const resource='/account/friends/'+relationship+'/contact-link/'+book;
  const index='/account/friends/contact-links';
  const account={owner:'one',id:book,kind:'carddav',enabled:true,endpoint:'https://example.test/dav/contacts/default/'};
  const entries=Array.from({length:2000},(_,i)=>({uid:'u'+i,tag:'"t'+i+'"',name:i+'.vcf',label:'Person '+i,ambiguous:i===20}));
  let owner='one',active=true,live=true,canWrite=true,calls=0,after;
  const routes=createDavFriendRoutes({
    accounts:{current:()=>({owner}),username:()=>'garden',allowsMutation:()=>canWrite},
    friends:{list:()=>active?[{id:relationship,owner:'friend'}]:[],linked:()=>active?relationship:null},
    collections:{hosted:true,list:()=>[account],get:()=>account},links,
    contactChoices:async id=>{
      assert.equal(id,'one');
      calls++;
      after?.();
      return {entries,valid:()=>live};
    },
    transport:async()=>assert.fail('Private links must not fetch the complete DAV book.'),
  });
  async function call(path,view,payload){
    const req=Readable.from(payload?[Buffer.from(JSON.stringify(payload))]:[]);
    Object.assign(req,{method:payload?'PUT':'GET',headers:{'x-authnjs-request':'account-consent'}});
    let result;
    await routes(req,{writeHead(status,headers){return {end(body){result={status,headers,body:JSON.parse(body)};}};}},path,view);
    return result;
  }
  const first=await call(index,'contacts');
  assert.equal(calls,0);
  assert.deepEqual(first.body,{collection:book,links:[],friends:[{id:relationship,username:'garden'}],matchByTag:true});
  assert.equal(first.headers['Cache-Control'],'no-store');
  assert.deepEqual((await call(index)).body,{collection:book,links:[]});
  const old=await call(resource);
  assert.equal(old.body.contacts.length,500);
  assert.equal(old.body.truncated,true);
  const picker=await call(resource,'picker');
  assert.equal(picker.body.contacts.length,2000);
  assert.deepEqual(picker.body.contacts.at(-1),{name:'1999.vcf',label:'Person 1999',uid:'u1999',ambiguous:false});
  const select={name:'1999.vcf',tag:'"t1999"',onlyIfAvailable:true};
  const link=payload=>call(resource,undefined,payload).then(answer=>answer.status);
  assert.equal(await link({...select,onlyIfAvailable:false}),422);
  assert.equal(await link({...select,tag:'stale'}),409);
  assert.equal(await link({name:'20.vcf',uid:'u20'}),409);
  assert.equal(await link(select),200);
  assert.deepEqual((await call(index,'contacts')).body.links,[{id:relationship,uid:'u1999',name:'1999.vcf'}]);
  assert.deepEqual((await call(index)).body.links,[{id:relationship,uid:'u1999'}]);
  assert.equal(await link({name:'1.vcf',tag:'"t1"',onlyIfAvailable:true}),409);
  assert.equal(await link({name:'1732.vcf',uid:'u1732'}),200);
  after=()=>{throw new DirectoryBusy();};
  for(const path of [index,resource]){
    const failed=await call(path,'contacts');
    assert.equal(failed.status,429);
    assert.equal(failed.headers['Retry-After'],'2');
  }
  assert.equal(await link(select),429);
  after=undefined;
  assert.equal((await call(index,'contacts')).body.links[0].name,'1732.vcf');
  live=false;
  assert.equal((await call(index,'contacts')).status,409);
  assert.equal(await link({name:'1.vcf',uid:'u1'}),409);
  live=true;
  after=()=>{canWrite=false;};
  assert.equal(await link({name:'1.vcf',uid:'u1'}),403);
  after=()=>{active=false;};
  assert.equal((await call(resource,'picker')).status,409);
  active=true;
  after=()=>{owner='two';};
  assert.equal((await call(index,'contacts')).status,409);
  assert.equal(links.read('one','friend',relationship).uid,'u1732');
});
