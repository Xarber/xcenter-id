import {test} from 'node:test';
import assert from 'node:assert/strict';
import {primaryTabFor,nativeRoute,primaryTabIds,pushFileScreen,nativeRouteKey,sidebarNativeRoutes,pushNativeRoute,dismissNativeRoute} from './native-navigation.ts';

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

test('detail screens preserve their parent routes and reject late navigation from a dismissed screen',()=>{
  const root=nativeRoute('admin');
  const account={...root,detail:{kind:'admin-account',id:'alice'}};
  const application={...root,detail:{kind:'admin-app',id:'client',owner:'alice'}};
  const storage={...root,detail:{kind:'app-storage',id:'client',admin:true}};
  const stack=[root,account,application];
  const browser={...root,detail:{kind:'service-files',id:'client',admin:true}};
  const pushed=pushNativeRoute(stack,storage,nativeRouteKey(application));
  assert.deepEqual(pushed,[...stack,storage]);
  assert.equal(pushNativeRoute(pushed,browser,nativeRouteKey(account)),pushed);
  assert.deepEqual(dismissNativeRoute(pushed,nativeRouteKey(storage)),stack);
  assert.equal(dismissNativeRoute(pushed,nativeRouteKey(application)),pushed);
  assert.deepEqual(dismissNativeRoute(pushed,nativeRouteKey(storage),3),[root]);
});
test('route IDs distinguish storage collections and administrative ownership',()=>{
  const route=nativeRoute('developer');
  const folder={...route,detail:{kind:'service-collection',id:'client',collection:'first'}};
  assert.notEqual(nativeRouteKey(folder),nativeRouteKey({...folder,detail:{...folder.detail,collection:'second'}}));
  assert.notEqual(nativeRouteKey(folder),nativeRouteKey({...folder,detail:{...folder.detail,admin:true}}));
  assert.doesNotMatch(nativeRouteKey({...route,detail:{kind:'device-review',review:{review:'private-ticket'}}}),/private-ticket/);
});

test('sidebar pushes secondary pages above their real tab root',()=>{
  for(const page of ['profile','security','storage','friends','settings','admin','permissions']){
    const stack=sidebarNativeRoutes(page,primaryTabFor(page));
    assert.equal(stack.length,2);
    assert.equal(stack[0].page,page==='permissions'?'apps':'dashboard');
    assert.deepEqual(dismissNativeRoute(stack,nativeRouteKey(stack[1])),[stack[0]]);
  }
  for(const page of primaryTabIds)assert.deepEqual(sidebarNativeRoutes(page,page),[nativeRoute(page)]);
});

test('mail addresses open on the Mail stack and return to the same folder view',()=>{
  const inbox=nativeRoute('mail');
  const settings={...inbox,detail:{kind:'mail-settings'}};
  const stack=pushNativeRoute([inbox],settings,nativeRouteKey(inbox));
  assert.equal(stack.length,2);
  assert.equal(primaryTabFor(settings.page),'mail');
  assert.deepEqual(dismissNativeRoute(stack,nativeRouteKey(settings)),[inbox]);
});
