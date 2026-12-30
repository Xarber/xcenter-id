import test from 'node:test';
import assert from 'node:assert/strict';
import {canCacheDashboardRead,sanitizeDashboardRead} from './offline-dashboard-data.ts';

test('allow saved message views but exclude raw messages, attachments, search and credentials',()=>{
  const path='inbox/00000000-0000-4000-8000-000000000001';
  assert.ok(canCacheDashboardRead(path+'/view'));
  for(const key of [path,path+'/attachments/0',path+'/view?html=true','inbox?q=private','inbox/../view','files/secure/reset','protected-vault','login/options'])
    assert.equal(canCacheDashboardRead(key),false);
});
test('offline profile retains the inline avatar without unrelated response properties',()=>{
  const profile={avatar:'data:image/jpeg;base64,AA=='};
  const sessionExpiresAt=12345678;
  const snapshot=sanitizeDashboardRead('me',{account:{profile,picture:'raw'},sessionExpiresAt,token:'private'});
  assert.deepEqual(snapshot,{account:{profile},sessionExpiresAt});
  assert.equal(sanitizeDashboardRead('me',{account:{profile},sessionExpiresAt,locked:true}),null);
});

import {deletedMessageViews,retiredMessageViews} from './offline-dashboard-data.ts';
test('only permanent inbox deletion invalidates the corresponding message views',()=>{
  const id='00000000-0000-4000-8000-000000000001';
  const data={ids:[id,id,'../me',null]};
  assert.deepEqual(deletedMessageViews('inbox','DELETE',data),['inbox/'+id+'/view']);
  assert.deepEqual(deletedMessageViews('inbox','PATCH',data),[]);
  assert.deepEqual(deletedMessageViews('apps','DELETE',data),[]);
});
test('a server-confirmed missing message expires the local copy, but outages retain it',()=>{
  const path='inbox/00000000-0000-4000-8000-000000000001/view';
  assert.deepEqual(deletedMessageViews(path,'GET',undefined,404),[path]);
  assert.deepEqual(deletedMessageViews(path,'GET',undefined,503),[]);
  assert.deepEqual(deletedMessageViews('me','GET',undefined,404),[]);
});

test('only a confirmed replacement retires the prior draft reader copy',()=>{
  const id='00000000-0000-4000-8000-000000000001',next='00000000-0000-4000-8000-000000000002';
  const path='inbox/'+id,old=[path+'/view'];
  const update={action:'update',id,owner:'self',operation:'same-edit'};
  const receipt={owner:'self',operation:'same-edit',id:next};
  const expire=(request,reply,code=201)=>retiredMessageViews('inbox/draft-sync','POST',request,code,reply,'self');
  assert.deepEqual(expire(update,receipt),old);
  for(const reply of [null,{},{...receipt,id},{...receipt,id:'../me'},{...receipt,owner:'other'},{...receipt,operation:'lost'}])
    assert.deepEqual(expire(update,reply),[]);
  for(const request of [undefined,{...update,id:'../me'},{...update,action:'create'},{...update,operation:''},{...update,owner:'other'}])
    assert.deepEqual(expire(request,receipt),[]);
  for(const status of [202,403,412,500])assert.deepEqual(expire(update,receipt,status),[]);
  assert.deepEqual(retiredMessageViews('inbox/drafts','POST',{id},201,{id:next},'self'),old);
  assert.deepEqual(retiredMessageViews('inbox/drafts','POST',{id},409,{},'self'),[]);
  assert.deepEqual(retiredMessageViews('mail/send','POST',{draftId:id},200,{ok:true,sentCopy:true},'self'),old);
  assert.deepEqual(retiredMessageViews('mail/send','POST',{draftId:id},200,{ok:true,sentCopy:false},'self'),[]);
  assert.deepEqual(retiredMessageViews('mail/send','POST',{draftId:id},503,{ok:true,sentCopy:true},'self'),[]);
  assert.deepEqual(retiredMessageViews(path+'/view','GET',undefined,404,null,'self'),old);
  assert.deepEqual(retiredMessageViews(path,'DELETE',undefined,200,{ok:true},'self'),old);
  assert.deepEqual(retiredMessageViews(path,'DELETE',undefined,403,{ok:true},'self'),[]);
  assert.deepEqual(retiredMessageViews('inbox','DELETE',{ids:[id]},200,{deleted:1},'self'),old);
  assert.deepEqual(retiredMessageViews('inbox','DELETE',{ids:[id]},200,{deleted:0},'self'),[]);
  assert.deepEqual(retiredMessageViews('inbox','PATCH',{ids:[id]},200,{updated:1},'self'),[]);
});

import {mailboxCache,messageCacheQueue} from './offline-dashboard-data.ts';
test('marking a message read during a slow inbox write keeps the opened body and drops stale lists',async()=>{
  const mail=mailboxCache(),order=[];
  let release;
  const busy=new Promise(resolve=>{release=resolve;});
  const view=mail.beginRead('inbox/00000000-0000-4000-8000-000000000001/view');
  const listing=mail.beginRead('inbox?folder=INBOX');
  const initial=listing(async()=>{await busy;order.push('inbox');});
  await Promise.resolve();
  const body=view(async()=>{order.push('body');});
  const patch=mail.change(async()=>{order.push('read');});
  release();
  await Promise.all([initial,body,patch]);
  await listing(async()=>{order.push('stale');});
  assert.ok(order.includes('body'));
  assert.deepEqual(order.filter(event=>event!=='body'),['inbox','read']);
  assert.equal(mail.beginRead('profile'),undefined);
});

test('a permanently removed message cannot return from a late inbox or body response',async()=>{
  const mail=mailboxCache(),events=[];
  const path='inbox/00000000-0000-4000-8000-000000000001/view';
  const view=mail.beginRead(path),list=mail.beginRead('inbox?folder=INBOX');
  let release;
  const busy=new Promise(resolve=>{release=resolve;});
  const writing=view(async()=>{await busy;events.push('body');});
  await Promise.resolve();
  const gone=mail.remove(async()=>{events.push('removed body');},async()=>{events.push('removed row');});
  release();
  await Promise.all([writing,gone]);
  await Promise.all([view(async()=>events.push('late body')),list(async()=>events.push('late row'))]);
  assert.deepEqual(events.filter(event=>event!=='removed row'),['body','removed body']);
  assert.ok(events.includes('removed row'));
  await mail.beginRead(path)(async()=>events.push('fresh'));
  assert.equal(events.at(-1),'fresh');
});
test('mail removal waits for in-flight writes and prevents a late response restoring a deleted message',async()=>{
  const cache=messageCacheQueue(),events=[];
  const old=cache.revision();
  let finish;
  const gate=new Promise(resolve=>{finish=resolve;});
  void cache.save(old,async()=>{await gate;events.push('saved');});
  await Promise.resolve();
  const removed=cache.remove(async()=>{events.push('removed');});
  finish();
  await removed;
  await cache.save(old,async()=>events.push('stale'));
  await cache.save(cache.revision(),async()=>{throw new Error('disk full');});
  await cache.save(cache.revision(),async()=>events.push('new'));
  assert.deepEqual(events,['saved','removed','new']);
});

test('offline dashboard includes snapshot lists but excludes restore actions and shared tracking locations',()=>{
  assert.equal(canCacheDashboardRead('app-backups/xid-123'),true);
  assert.equal(canCacheDashboardRead('app-backups/xid-123/restore'),false);
  assert.equal(canCacheDashboardRead('tracked-items?id=1'),false);
  const own={client:'abc',actor:'abc',photo:'testPhoto',data:{battery:75},alerts:{pending:true}};
  const saved=sanitizeDashboardRead('tracked-items',{items:[own,{...own,from:'friend'},{data:{location:'private'}}],apps:[],events:[{pending:true}]});
  assert.equal(saved.items.length,1);
  assert.equal(saved.items[0].data.battery,75);
  assert.equal(saved.items[0].photo,'testPhoto');
  assert.equal(saved.items[0].alerts,undefined);
  assert.deepEqual(saved.events,[]);
});

test('the offline container preference snapshot contains only the two display flags',()=>{
  const path='file-container-preferences';
  const display={showAll:true,developerRecords:false};
  assert.ok(canCacheDashboardRead(path));
  assert.deepEqual(sanitizeDashboardRead(path,{...display,session:'private'}),display);
  assert.equal(sanitizeDashboardRead(path,{showAll:true}),null);
  assert.equal(canCacheDashboardRead('file-containers/records'),false);
});

test('permission pages cache display fields for the selected app without tickets or live settings state',()=>{
  for(const path of ['connected-apps/xid-Test/permissions','app-data-permissions?client=xid-Test']){
    assert.ok(canCacheDashboardRead(path));
    assert.deepEqual(sanitizeDashboardRead(path,{permissions:[{enabled:true,token:'private',alerts:{}}],secret:'ignored'}),{permissions:[{enabled:true}]});
    assert.equal(sanitizeDashboardRead(path,{error:'Unauthorized'}),null);
    assert.equal(canCacheDashboardRead(path+'&account=anyone'),false);
  }
});

import {notificationPath,notificationState} from './account-alerts.ts';
test('notification settings retain only owner and switches and reject mixed sessions',()=>{
  const flags={friends:true,apps:false};
  const data={owner:'owner',preferences:{...flags,extra:'private'},pushKey:'delivery',events:[{kind:'apps',pending:1}],items:[{location:'private'}]};
  const saved=sanitizeDashboardRead(notificationPath,data);
  assert.deepEqual(saved,{owner:'owner',preferences:flags});
  assert.equal(canCacheDashboardRead(notificationPath+'&id=extra'),false);
  assert.equal(canCacheDashboardRead(notificationPath),true);
  assert.equal(notificationState(data,'other',true),null);
  assert.equal(notificationState(saved,'other',false),null);
  assert.deepEqual(notificationState(saved,'owner',false),{...flags,pushKey:''});
  assert.deepEqual(notificationState(data,'owner',true),{...flags,pushKey:'delivery'});
  assert.equal(sanitizeDashboardRead(notificationPath,{owner:'owner',preferences:{friends:true}}),null);
  assert.equal(sanitizeDashboardRead(notificationPath,{preferences:flags}),null);
  const old={items:[],events:[{kind:'apps',pending:1}]};
  assert.deepEqual(notificationState(old,'owner',true),{friends:false,apps:true,pushKey:''});
  assert.equal(notificationState(old,'owner',false),null);
  assert.equal(sanitizeDashboardRead(notificationPath,old),null);
});
