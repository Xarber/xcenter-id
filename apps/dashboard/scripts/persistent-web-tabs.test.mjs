import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WebTabMemory,
  restorableWebRoute,
  webTabFor
} from '../src/web-navigation.ts';

const origin='https://id.xcenter.it';

const url=path=>new URL(path,origin);

const folder='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const message='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const files='/files?folder='+folder;
const mail='/mail/'+message;

function fixture(){
  const memory=new WebTabMemory();
  memory.setScope('account-a');
  return memory;
}

test('independent file and mailbox routes are restored',()=>{
  const memory=fixture();

  memory.remember(url(files),origin,files);
  memory.remember(url(mail),origin,null);

  assert.equal(
    memory.target('files',url('/apps'),origin),
    files
  );

  assert.equal(
    memory.target('mail',url('/devices'),origin),
    mail
  );

  assert.equal(
    memory.target('dashboard',url('/devices'),origin),
    '/dashboard'
  );
});

test('same-tab selection does not reset nested navigation',()=>{
  const memory=fixture();

  assert.equal(
    memory.target('files',url(files),origin),
    files
  );

  assert.equal(
    memory.target('mail',url(mail),origin),
    mail
  );
});

test('permissions and backup routes belong to Apps',()=>{
  const memory=fixture();

  assert.equal(
    webTabFor(url('/permissions/example')),
    'apps'
  );

  memory.remember(
    url('/apps/example/backups'),origin,null
  );

  assert.equal(
    memory.target('apps',url('/devices'),origin),
    '/apps/example/backups'
  );
});

test('unverified or protected folder descriptors are not retained',()=>{
  const memory=fixture();

  memory.remember(url(files),origin,null);

  assert.equal(
    memory.target('files',url('/mail'),origin),
    '/files'
  );

  memory.remember(
    url(files+'&new=secure'),origin,files
  );

  assert.equal(
    memory.target('files',url('/mail'),origin),
    '/files'
  );
});

test('app containers and secure creation routes restore root only',()=>{
  for(const path of [
    '/files?app=fixture',
    '/files?new=secure'
  ]){
    assert.equal(
      restorableWebRoute(url(path),origin,null),
      '/files'
    );
  }
});

test('security-sensitive and transient routes are not retained',()=>{
  for(const path of [
    '/admin',
    '/admin/users/example',
    '/developer/storage/'+folder,
    '/security'
  ]){
    assert.equal(
      restorableWebRoute(url(path),origin,null),
      '/dashboard'
    );
  }
});

test('foreign origins and authentication continuations are rejected',()=>{
  assert.equal(
    restorableWebRoute(
      new URL('https://example.com/files'),
      origin,null
    ),
    null
  );

  for(const path of [
    '/files?continue=%2Faccount',
    '/dashboard?addAccount=1',
    '/dashboard?request=fixture',
    '/files#private',
    '/signin'
  ]){
    assert.equal(
      restorableWebRoute(url(path),origin,null),
      null
    );
  }
});

test('account switch and sign-out discard every saved route',()=>{
  const memory=fixture();

  memory.remember(url(files),origin,files);
  memory.remember(url(mail),origin,null);

  memory.setScope('account-b');

  assert.equal(
    memory.target('files',url('/apps'),origin),
    '/files'
  );

  assert.equal(
    memory.target('mail',url('/apps'),origin),
    '/mail'
  );

  memory.remember(url(mail),origin,null);
  memory.setScope(null);
  memory.remember(url(mail),origin,null);
  memory.setScope('account-a');

  assert.equal(
    memory.target('mail',url('/apps'),origin),
    '/mail'
  );
});
