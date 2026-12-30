// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mailChange,legacyMailboxPath,mailQuery,mergeMailbox,offlineMailbox,forgetMailRows} from './offline-mail-index.ts';
import {canCacheDashboardRead,sanitizeDashboardRead} from './offline-dashboard-data.ts';

const folder='Family & friends/2026';
const path='inbox?folder='+encodeURIComponent(folder);
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const message=(i,where=folder)=>({id:id(i),folder:where,from:'Sender',to:'Reader',subject:'Subject '+i,
  preview:'A preview '+i,received:i,size:500-i,flags:i%2?['\\Seen','\\Flagged']:[],hasAttachments:i===2,
  text:'sensitive text',attachments:[{raw:'raw private message'}],extra:'extra flag'});
const page=(rows,total=rows.length)=>({
  messages:rows,total,nextOffset:null,folders:[{name:folder,total,unread:2},{name:'INBOX',total:3,unread:1},{name:'Trash',total:1,unread:1}]
});

test('one encrypted mailbox index supports custom folders, all saved pages, sorting, filters and local searches',()=>{
  let index=mergeMailbox(null,path,page([message(1),message(2)],160));
  index=mergeMailbox(index,path+'&offset=150',page([message(3)],160));
  index=mergeMailbox(index,'inbox?',page([message(10,'INBOX')]));
  index=mergeMailbox(index,'inbox?folder=Trash',page([message(11,'Trash')]));
  const keys=q=>offlineMailbox(index,q).messages.map(item=>item.received);
  assert.deepEqual(keys(path),[3,2,1]);
  assert.deepEqual(keys(path+'&filter=read'),[3,1]);
  assert.deepEqual(keys(path+'&filter=flagged&sort=oldest'),[1,3]);
  assert.deepEqual(keys(path+'&filter=attachments'),[2]);
  assert.deepEqual(keys(path+'&filter=unread'),[2]);
  assert.deepEqual(keys(path+'&sort=size'),[1,2,3]);
  assert.deepEqual(keys('inbox?folder=*&q=PrEVieW'),[10,3,2,1]);
  assert.deepEqual(keys('inbox?folder=*&q=subject+2'),[2]);
  assert.doesNotMatch(JSON.stringify(index),/sensitive|raw private|extra flag/);
  assert.equal(mergeMailbox(index,path+'&q=private',page([message(55)])),index);
});

test('the offline index removes deleted, moved and superseded rows and prunes missing folders',()=>{
  let index=mergeMailbox(null,path,page([message(1),message(2)]));
  index=mergeMailbox(index,'inbox?',page([message(2,'INBOX')],2));
  assert.equal(offlineMailbox(index,path).total,1);
  index=forgetMailRows(index,['inbox/'+id(2)+'/view']);
  assert.equal(offlineMailbox(index,'inbox?').total,0);
  assert.equal(index.folders[1].unread,0);
  index=mergeMailbox(index,path,page([]));
  assert.equal(index.messages.length,0);
  index=mergeMailbox(index,path,page([message(3)]));
  index=mergeMailbox(index,'inbox?',{messages:[],folders:[],total:0});
  assert.equal(offlineMailbox(index,path),null);
  assert.equal(index.messages.length,0);
});

test('storage is bounded, data keys never include custom folder or search text, unsupported queries fail closed',()=>{
  const rows=Array.from({length:1050},(_,i)=>({...message(i),subject:'x'.repeat(1500)}));
  const index=mergeMailbox(null,path,page(rows));
  assert.ok(JSON.stringify(index).length<1024*1024&&index.messages.length<=1000);
  assert.equal(offlineMailbox(index,path).nextOffset,50);
  assert.equal(offlineMailbox(index,path+'&offset=50').messages.length,50);
  assert.ok(legacyMailboxPath('inbox?folder=INBOX&offset=0'));
  assert.ok(!legacyMailboxPath(path)&&!legacyMailboxPath(path+'&q=secret'));
  assert.ok(canCacheDashboardRead(path)&&!canCacheDashboardRead(path+'&q=sensitive'));
  for(const name of ['inbox?folder=x&folder=y','inbox?offset=1001','inbox?filter=none','inbox?token=123',
    'inbox?folder=a%00','inbox?sort=size&q=one&q=two','inbox?offset=-50','inbox?folder=x//x','inbox?folder='+('x'.repeat(121))])
    assert.equal(mailQuery(name),undefined);
});

test('support history stores only visible signed-in user fields, never privileged inboxes or outgoing bodies',()=>{
  const request={id:id(12),subject:'Example',text:'body',reply:'Example reply',email:'private',token:'secret'};
  assert.equal(canCacheDashboardRead('support'),true);
  assert.equal(canCacheDashboardRead('admin/support'),false);
  assert.equal(canCacheDashboardRead('support/'+id(12)),false);
  assert.deepEqual(sanitizeDashboardRead('support',{requests:[request,null]}),
    {requests:[{id:id(12),subject:'Example',reply:'Example reply'}]});
});
test('only fully confirmed mutations update cached folders and flags, without double counting',()=>{
  let index=mergeMailbox(null,path,page([message(1),message(2)]));
  const read=mailChange('inbox/'+id(2),{action:'read',enabled:true},1);
  index=read(read(index));
  assert.equal(offlineMailbox(index,path+'&filter=read').total,2);
  assert.equal(index.folders[0].unread,1);
  assert.equal(mailChange('inbox',{action:'move',folder:'Trash',ids:[id(1),id(2)]},1),undefined);
  index=mailChange('inbox',{action:'move',folder:'Trash',ids:[id(1)]},1)(index);
  assert.deepEqual(offlineMailbox(index,'inbox?folder=*').messages.map(row=>row.id),[id(2)]);
  assert.equal(offlineMailbox(index,'inbox?folder=Trash').total,1);
  assert.equal(index.folders[2].total,2);
  assert.equal(mailChange('profile',{action:'read',enabled:true},1),undefined);
});

test('long external sender lines and multilingual previews respect the encoded budget',()=>{
  const text='📷🌍'.repeat(150);
  const items=Array.from({length:1000},(_,i)=>({...message(i),subject:text,from:text,preview:text,to:text}));
  let index=null;
  for(let offset=0;offset<1000;offset+=50){
    index=mergeMailbox(index,path+'&offset='+offset,page(items.slice(offset,offset+50),1000));
  }
  assert.ok(Buffer.byteLength(JSON.stringify(index))<1024*1024);
  assert.ok(index.messages.length>=50&&index.messages.length<1000);
  assert.equal(offlineMailbox(index,path+'&q='+encodeURIComponent('📷')).messages[0].id,id(999));
});

test('older numeric sender badges are preserved as booleans in a saved mailbox',()=>{
  const index=mergeMailbox(null,path,page([{...message(11),badges:{verified:1,admin:0}}]));
  assert.deepEqual(offlineMailbox(index,path).messages[0].badges,{verified:true,admin:false});
});
