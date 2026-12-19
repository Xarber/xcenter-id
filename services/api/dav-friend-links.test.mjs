import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDavFriendLinks,parseAddressBook} from './dav-friend-links.mjs';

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
