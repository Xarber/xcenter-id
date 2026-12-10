// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';

import {
  createBundleTransport,
  transportLimits
} from './web-bundle-transport.mjs';

const {publicKey}=generateKeyPairSync('ed25519');

function fixture(responses){
  const calls=[];

  const transport=createBundleTransport({
    publicKey,

    runtime:{
      desktopProtocol:1,
      apiProtocol:1
    },

    async fetchImpl(url,options){
      calls.push({
        url,
        options
      });

      const specification=responses[
        Math.min(
          calls.length-1,
          responses.length-1
        )
      ];

      const value=typeof specification==='function'
        ?specification()
        :specification;

      const {
        status=200,
        headers={},
        foreign=false,
        redirected=false,
        body
      }=value;

      const response=new Response(
        body??(
          status===200
            ?JSON.stringify({
              format:1,
              apiProtocol:1
            })
            :''
        ),
        {
          status,
          headers
        }
      );

      Object.defineProperties(response,{
        url:{
          value:foreign
            ?'https://example.com/'
            :url
        },

        redirected:{
          value:redirected
        }
      });

      return response;
    }
  });

  return {
    calls,
    transport
  };
}

test('temporary 503 can recover on next attempt',async()=>{
  const f=fixture([
    {
      status:503,
      headers:{
        'Retry-After':'0'
      }
    },
    {}
  ]);

  const result=
    await f.transport.readCompatibility();

  assert.equal(result.apiProtocol,1);
  assert.equal(f.calls.length,2);
});

test('temporary 429 can recover on next attempt',async()=>{
  const f=fixture([
    {
      status:429,
      headers:{
        'Retry-After':'0'
      }
    },
    {}
  ]);

  assert.equal(
    (await f.transport.readCompatibility())
      .apiProtocol,
    1
  );

  assert.equal(f.calls.length,2);
});

test('temporary failures cannot retry indefinitely',async()=>{
  const f=fixture([{
    status:503,
    headers:{
      'Retry-After':'0'
    }
  }]);

  await assert.rejects(
    f.transport.readCompatibility(),
    /Bundle HTTP status 503/
  );

  assert.equal(
    f.calls.length,
    transportLimits.maxAttempts
  );
});

test('excessive Retry-After preserves startup budget',async()=>{
  const f=fixture([{
    status:503,
    headers:{
      'Retry-After':'86400'
    }
  }]);

  await assert.rejects(
    f.transport.readCompatibility(),
    /Bundle HTTP status 503/
  );

  assert.equal(f.calls.length,1);
});

test('authentication and permanent errors are not retried',async()=>{
  for(const status of [
    400,
    401,
    403,
    404
  ]){
    const f=fixture([{status}]);

    await assert.rejects(
      f.transport.readCompatibility()
    );

    assert.equal(f.calls.length,1);
  }
});

test('foreign responses cannot trigger retries',async()=>{
  const f=fixture([{
    status:503,
    foreign:true
  }]);

  await assert.rejects(
    f.transport.readCompatibility(),
    /Unexpected bundle response origin/
  );

  assert.equal(f.calls.length,1);
});

test('redirected responses cannot trigger retries',async()=>{
  const f=fixture([{
    status:503,
    redirected:true
  }]);

  await assert.rejects(
    f.transport.readCompatibility(),
    /Unexpected bundle response origin/
  );

  assert.equal(f.calls.length,1);
});

test('malformed successful responses are not retried',async()=>{
  const f=fixture([{
    body:'invalid-json'
  }]);

  await assert.rejects(
    f.transport.readCompatibility(),
    /Invalid backend compatibility response/
  );

  assert.equal(f.calls.length,1);
});

test('cancellation prevents subsequent retry attempts',async()=>{
  const controller=new AbortController();

  const f=fixture([
    ()=>{
      controller.abort();

      return {
        status:503,
        headers:{
          'Retry-After':'1'
        }
      };
    },
    {}
  ]);

  await assert.rejects(
    f.transport.readCompatibility({
      signal:controller.signal
    }),
    {name:'AbortError'}
  );

  assert.equal(f.calls.length,1);
});

test('retry attempts retain fixed origin credentials and deadline',async()=>{
  const f=fixture([
    {
      status:429,
      headers:{
        'Retry-After':'0'
      }
    },
    {
      status:503,
      headers:{
        'Retry-After':'0'
      }
    },
    {}
  ]);

  await f.transport.readCompatibility();

  assert.equal(f.calls.length,3);

  const first=f.calls[0];

  for(const call of f.calls){
    assert.equal(call.url,first.url);
    assert.equal(call.options.signal,first.options.signal);
    assert.equal(call.options.method,'GET');
    assert.equal(call.options.credentials,'omit');
    assert.equal(call.options.redirect,'error');
    assert.equal(call.options.cache,'no-store');

    assert.equal(
      call.options.headers['accept-encoding'],
      'identity'
    );
  }
});
