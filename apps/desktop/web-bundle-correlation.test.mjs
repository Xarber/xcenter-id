// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRequestCorrelation
} from './web-bundle-correlation.mjs';

const origin='https://id.xcenter.it';

function network(overrides={}){
  return {
    requestId:'network-one',
    loaderId:'loader-one',
    frameId:'main-frame',
    type:'Script',
    request:{
      url:origin+'/assets/main.js',
      method:'GET'
    },
    ...overrides
  };
}

function fetchEvent(overrides={}){
  return {
    requestId:'fetch-one',
    networkId:'network-one',
    frameId:'main-frame',
    resourceType:'Script',
    request:{
      url:origin+'/assets/main.js',
      method:'GET'
    },
    ...overrides
  };
}

function fixture(t,options={}){
  const correlation=createRequestCorrelation(options);

  t.after(()=>correlation.close());

  return correlation;
}

test('Network metadata arriving first supplies verified loader identity',async t=>{
  const c=fixture(t);

  assert.equal(c.record(network()),true);

  const match=await c.wait(fetchEvent());

  assert.equal(match.loaderId,'loader-one');
  assert.equal(match.frameId,'main-frame');
  assert.equal(match.networkId,'network-one');
  assert.equal(match.fetchRequestId,'fetch-one');
  assert.equal(Object.isFrozen(match),true);
});

test('Fetch arriving before Network metadata waits for correlation',async t=>{
  const c=fixture(t);

  const pending=c.wait(fetchEvent());

  assert.equal(c.snapshot().pending,1);

  assert.equal(c.record(network()),true);

  const match=await pending;

  assert.equal(match.loaderId,'loader-one');
  assert.equal(c.snapshot().pending,0);
});

test('Network Fetch and interception XHR classifications correlate',async t=>{
  const c=fixture(t);

  c.record(network({type:'Fetch'}));

  const match=await c.wait(fetchEvent({
    resourceType:'XHR'
  }));

  assert.equal(match.resourceType,'XHR');
});

test('matching paths with different query values cannot correlate',async t=>{
  const c=fixture(t);

  c.record(network({
    request:{
      url:origin+'/assets/main.js?a=1',
      method:'GET'
    }
  }));

  const match=await c.wait(fetchEvent({
    request:{
      url:origin+'/assets/main.js?a=2',
      method:'GET'
    }
  }));

  assert.equal(match,null);
});

test('frame method and resource type must match',async t=>{
  for(const override of [
    {frameId:'child-frame'},
    {resourceType:'Document'},
    {
      request:{
        url:origin+'/assets/main.js',
        method:'POST'
      }
    }
  ]){
    const c=fixture(t);

    c.record(network());

    assert.equal(
      await c.wait(fetchEvent(override)),
      null
    );
  }
});

test('missing Network identity cannot fall back to URL matching',async t=>{
  const c=fixture(t);

  c.record(network());

  assert.equal(
    await c.wait(fetchEvent({
      networkId:undefined
    })),
    null
  );
});

test('redirect reuses Network identity but requires previous Fetch identity',async t=>{
  const c=fixture(t);

  c.record(network());

  const first=await c.wait(fetchEvent());

  const redirected={
    url:origin+'/assets/redirected.js',
    method:'GET'
  };

  assert.equal(
    c.record(network({
      request:redirected,
      redirectResponse:{status:302}
    })),
    true
  );

  const second=await c.wait(fetchEvent({
    requestId:'fetch-two',
    redirectedRequestId:first.fetchRequestId,
    request:redirected
  }));

  assert.equal(second.loaderId,first.loaderId);
  assert.equal(second.redirected,true);
  assert.equal(second.fetchRequestId,'fetch-two');
});

test('same-URL redirect works with reverse event order',async t=>{
  const c=fixture(t);

  c.record(network());
  await c.wait(fetchEvent());

  const pending=c.wait(fetchEvent({
    requestId:'fetch-two',
    redirectedRequestId:'fetch-one'
  }));

  c.record(network({
    redirectResponse:{status:302}
  }));

  const second=await pending;

  assert.equal(second.redirected,true);
  assert.equal(second.fetchRequestId,'fetch-two');
});

test('incorrect redirect predecessor is rejected',async t=>{
  const c=fixture(t);

  c.record(network());
  await c.wait(fetchEvent());

  c.record(network({
    redirectResponse:{status:302}
  }));

  const match=await c.wait(fetchEvent({
    requestId:'fetch-two',
    redirectedRequestId:'unrelated-fetch'
  }));

  assert.equal(match,null);
});

test('redirect cannot silently change document loader identity',async t=>{
  const c=fixture(t);

  c.record(network());
  await c.wait(fetchEvent());

  c.record(network({
    loaderId:'different-loader',
    redirectResponse:{status:302}
  }));

  const match=await c.wait(fetchEvent({
    requestId:'fetch-two',
    redirectedRequestId:'fetch-one'
  }));

  assert.equal(match,null);
});

test('duplicate unconsumed Network metadata invalidates correlation',async t=>{
  const c=fixture(t);

  assert.equal(c.record(network()),true);

  assert.equal(c.record(network()),false);

  assert.equal(
    await c.wait(fetchEvent()),
    null
  );
});

test('terminal Network event cancels a pending Fetch correlation',async t=>{
  const c=fixture(t);

  const pending=c.wait(fetchEvent());

  c.finish('network-one');

  assert.equal(await pending,null);

  assert.equal(c.record(network()),false);

  assert.equal(c.snapshot().pending,0);
});

test('timed-out requests cannot be revived by late metadata',async t=>{
  const c=fixture(t,{waitMs:10});

  assert.equal(
    await c.wait(fetchEvent()),
    null
  );

  assert.equal(c.record(network()),false);

  assert.equal(c.snapshot().pending,0);
});

test('closing correlation cancels every pending request',async t=>{
  const c=fixture(t);

  const one=c.wait(fetchEvent());

  const two=c.wait(fetchEvent({
    requestId:'fetch-two',
    networkId:'network-two'
  }));

  c.close();

  assert.deepEqual(
    await Promise.all([one,two]),
    [null,null]
  );

  assert.equal(c.snapshot().closed,true);
  assert.equal(c.snapshot().entries,0);
});

test('capacity exhaustion fails closed instead of evicting active identities',async t=>{
  const c=fixture(t,{maxEntries:1});

  const pending=c.wait(fetchEvent());

  assert.equal(
    c.record(network({
      requestId:'network-two'
    })),
    false
  );

  assert.equal(await pending,null);
  assert.equal(c.snapshot().closed,true);
});

test('duplicate Fetch identity cannot consume the next redirect hop',async t=>{
  const c=fixture(t);

  c.record(network());
  await c.wait(fetchEvent());

  c.record(network({
    redirectResponse:{status:302}
  }));

  const match=await c.wait(fetchEvent({
    redirectedRequestId:'fetch-one'
  }));

  assert.equal(match,null);
});
