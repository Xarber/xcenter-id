import {test} from 'node:test';
import assert from 'node:assert/strict';
import {primaryTabFor,nativeRoute,primaryTabIds,pushFileScreen} from './native-navigation.ts';

test('sidebar routes select Home or Apps without changing the displayed section',()=>{
  for(const page of primaryTabIds)assert.equal(primaryTabFor(page),page);
  for(const page of ['profile','security','storage','friends','settings','admin','developer','support','device-signin','mail-clients']){
    assert.equal(primaryTabFor(page),'dashboard');
    assert.equal(nativeRoute(page).page,page);
  }
  assert.equal(primaryTabFor('permissions'),'apps');
});
test('app permission target travels with the section rather than the old component',()=>{
  assert.deepEqual(nativeRoute('permissions','xid-example'),{page:'permissions',permissionClient:'xid-example'});
  assert.deepEqual(nativeRoute('permissions'),{page:'permissions',permissionClient:''});
  assert.deepEqual(nativeRoute('dashboard','xid-example'),{page:'dashboard',permissionClient:''});
  assert.deepEqual(nativeRoute('apps','xid-example'),{page:'apps',permissionClient:'',backupClient:'xid-example'});
});

test('folders push onto history and opening an ancestor pops to its existing screen',()=>{
  const root={key:'files'},a={key:'folder:a'},b={key:'folder:b'};
  const nested=pushFileScreen(pushFileScreen([root],a),b);
  assert.deepEqual(nested,[root,a,b]);
  assert.deepEqual(pushFileScreen(nested,a),[root,a]);
  assert.deepEqual(pushFileScreen(nested,root),[root]);
});
