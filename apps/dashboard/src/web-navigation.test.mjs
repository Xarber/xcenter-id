import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dashboardRoute,sameNestedRoute,routeKey} from './web-navigation.ts';
const origin='https://id.example.test',url=path=>new URL(path,origin);
test('only ordinary same-origin authenticated dashboard routes can reuse the shell',()=>{
  for(const path of ['/','/apps','/permissions/xid-test','/files?folder=example','/mail/12345678-1234-1234-1234-123456789012','/changelog/1.2.0','/profile/username','/admin/users/xarber'])assert.equal(dashboardRoute(url(path),origin),true,path);
  for(const path of ['/signin','/signup','/files#finder-approval=example','/friends#invite=code','/profile?continue=/signup','/dashboard?addAccount=1','/account/files/test','/native-session','/device','https://other.example.test/apps','https://user@id.example.test/apps'])assert.equal(dashboardRoute(url(path),origin),false,path);
  assert.equal(routeKey(url('/files?app=test')),'/files?app=test');
});
test('folder and mailbox history stays with the section rather than recreating it',()=>{
  assert.equal(sameNestedRoute(url('/files'),url('/files?folder=example')),true);
  assert.equal(sameNestedRoute(url('/mail'),url('/mail/record')),true);
  assert.equal(sameNestedRoute(url('/files'),url('/profile')),false);
  assert.equal(sameNestedRoute(url('/mail-clients'),url('/mail')),false);
});

test('canceling an additional account returns only to the original dashboard or validated continuation',async()=>{
  const {addAccountHref,cancelAddAccount}=await import('./web-navigation.ts');
  const origin='https://id.example.test';
  const href=addAccountHref(origin+'/settings',origin);
  assert.equal(new URL(href,origin).searchParams.get('returnTo'),'/settings');
  assert.equal(cancelAddAccount(null,'/settings',origin),'/settings');
  assert.equal(cancelAddAccount('/native-session?challenge=fixture&state=fixture','/settings',origin),'/native-session?challenge=fixture&state=fixture');
  for(const value of ['//attacker.test/settings','/signin','/dashboard?addAccount=1','https://attacker.test/settings','/dashboard#token'])assert.equal(cancelAddAccount(null,value,origin),'/dashboard');
});

test('cached navigation accepts reader pages and rejects management and authorization flows',async()=>{
  const {cachedDashboardRoute}=await import('./web-navigation.ts');
  const origin='https://identity.example.test';
  const allowed=path=>cachedDashboardRoute(new URL(path,origin),origin);
  for(const path of ['/','/mail','/permissions/app','/settings','/changelog','/storage','/calendar','/contacts','/files?folder=00000000-0000-4000-8000-000000000001'])
    assert.ok(allowed(path),path);
  for(const path of ['/admin','/developer','/support','/files?request=x','/profile#token=secret','/files?folder=abc','/files?app=app','/mail?continue=/signin','/device'])
    assert.equal(allowed(path),false,path);
});
