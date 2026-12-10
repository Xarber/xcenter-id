// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createDocumentOwnership
} from './web-bundle-document.mjs';

function fixture(){
  const ownership=createDocumentOwnership({
    mainFrameId:'main-frame'
  });

  function begin(loaderId){
    return ownership.begin({
      frameId:'main-frame',
      loaderId
    });
  }

  function resource(loaderId,frameId='main-frame'){
    return ownership.resource({
      frameId,
      loaderId
    });
  }

  return {ownership,begin,resource};
}

test('resources cannot use a local document before ownership is resolved',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  assert.equal(resource('loader-one'),'ambiguous');

  assert.equal(ownership.resolve(token,'local'),true);

  assert.equal(resource('loader-one'),'local');
});

test('hosted documents retain network resource ownership',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'hosted');

  assert.equal(resource('loader-one'),'network');
});

test('successive documents at the same URL can have independent ownership',()=>{
  const {ownership,begin,resource}=fixture();

  const first=begin('loader-one');

  ownership.resolve(first,'local');

  const second=begin('loader-two');

  ownership.resolve(second,'hosted');

  assert.equal(resource('loader-one'),'ambiguous');
  assert.equal(resource('loader-two'),'network');
});

test('late completion of an earlier navigation cannot replace the new document',()=>{
  const {ownership,begin,resource}=fixture();

  const first=begin('loader-one');
  const second=begin('loader-two');

  ownership.resolve(second,'hosted');

  assert.equal(
    ownership.resolve(first,'local'),
    false
  );

  assert.equal(resource('loader-two'),'network');
  assert.equal(resource('loader-one'),'ambiguous');
});

test('late cancellation cannot invalidate a newer navigation',()=>{
  const {ownership,begin,resource}=fixture();

  const first=begin('loader-one');
  const second=begin('loader-two');

  ownership.resolve(second,'local');

  assert.equal(ownership.cancel(first),false);
  assert.equal(resource('loader-two'),'local');
});

test('cancellation invalidates the current document generation',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'local');

  assert.equal(ownership.cancel(token),true);
  assert.equal(resource('loader-one'),'ambiguous');
  assert.equal(ownership.isCurrent(token),false);
});

test('subframes cannot replace main-frame ownership',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'local');

  assert.equal(
    ownership.begin({
      frameId:'child-frame',
      loaderId:'child-loader'
    }),
    null
  );

  assert.equal(resource('loader-one'),'local');

  assert.equal(
    resource('loader-one','child-frame'),
    'network'
  );
});

test('missing loader and frame identities remain ambiguous',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'local');

  assert.equal(resource(undefined),'ambiguous');

  assert.equal(
    resource('loader-one',''),
    'ambiguous'
  );

  assert.equal(
    resource('unknown-loader'),
    'ambiguous'
  );
});

test('main-frame navigation with missing loader invalidates old ownership',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'local');

  assert.equal(begin(undefined),null);
  assert.equal(resource('loader-one'),'ambiguous');
});

test('repeated loader identity cannot reuse an old completion token',()=>{
  const {ownership,begin,resource}=fixture();

  const first=begin('loader-one');
  const second=begin('loader-one');

  assert.notEqual(first.generation,second.generation);

  assert.equal(
    ownership.resolve(first,'local'),
    false
  );

  assert.equal(
    ownership.resolve(second,'hosted'),
    true
  );

  assert.equal(resource('loader-one'),'network');
});

test('resolved ownership cannot be rewritten by a late duplicate completion',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  assert.equal(
    ownership.resolve(token,'local'),
    true
  );

  assert.equal(
    ownership.resolve(token,'hosted'),
    false
  );

  assert.equal(resource('loader-one'),'local');
});

test('frame replacement invalidates previous document ownership',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'local');

  ownership.replaceMainFrame('replacement-frame');

  assert.equal(ownership.isCurrent(token),false);

  assert.equal(resource('loader-one'),'network');

  assert.equal(
    resource('loader-one','replacement-frame'),
    'ambiguous'
  );
});

test('reset invalidates in-flight navigation completion',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.reset();

  assert.equal(
    ownership.resolve(token,'local'),
    false
  );

  assert.equal(resource('loader-one'),'ambiguous');
});

test('closed ownership cannot accept further navigation or local resources',()=>{
  const {ownership,begin,resource}=fixture();

  const token=begin('loader-one');

  ownership.resolve(token,'local');

  ownership.close();
  ownership.close();

  assert.equal(resource('loader-one'),'ambiguous');

  assert.equal(
    ownership.resolve(token,'local'),
    false
  );

  assert.throws(
    ()=>begin('loader-two'),
    /ownership is closed/
  );

  assert.equal(ownership.snapshot().closed,true);
});
