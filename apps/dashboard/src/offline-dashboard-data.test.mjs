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

import {deletedMessageViews} from './offline-dashboard-data.ts';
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
