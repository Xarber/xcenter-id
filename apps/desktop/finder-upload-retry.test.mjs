import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createFinderAccounts,
  sessionName
} from './finder-accounts.mjs';

const cookie='a'.repeat(43);

const transfer='11111111-1111-4111-8111-111111111111';

const upload='/account/files/uploads';
const chunkPath=upload+'/'+transfer;

const mount='test-finder-mount';

const chunk={
  position:0,
  content:Buffer.from('test').toString('base64')
};

const reply=(status,body={},headers={})=>
  new Response(
    JSON.stringify(body),
    {
      status,
      headers:{
        'Content-Type':'application/json',
        ...headers
      }
    }
  );

function fixture(handler,{
  onSleep,
  initialTime=Date.now()
}={}){
  let active=true;
  let now=initialTime;

  const requests=[];
  const waits=[];

  const session={
    cookies:{
      async get(){
        return active?[{
          name:sessionName,
          value:cookie,
          domain:'id.xcenter.it',
          secure:true,
          httpOnly:true,
          path:'/'
        }]:[];
      }
    }
  };

  const accounts=createFinderAccounts(
    session,
    async(url,options)=>{
      const record={
        url,
        method:options.method,
        body:options.body
      };

      requests.push(record);

      return handler(
        requests.length,
        record,
        options
      );
    },
    {
      async sleep(ms,_value,{signal}={}){
        signal?.throwIfAborted();

        waits.push(ms);
        now+=ms;

        await onSleep?.(ms,waits.length);

        signal?.throwIfAborted();
      },

      clock:()=>now
    }
  );

  return {
    request:accounts.requestFor(cookie),
    requests,
    waits,
    signOut:()=>{active=false;}
  };
}

test('Finder upload initialization retries explicit 429',async()=>{
  const f=fixture(n=>n===1
    ?reply(429)
    :reply(201,{id:transfer}));

  const result=await f.request(upload,{
    method:'POST',
    mount,
    body:{name:'example.bin',size:4}
  });

  assert.equal(result.status,201);
  assert.equal(f.requests.length,2);
  assert.deepEqual(f.waits,[350]);

  assert.equal(
    f.requests[0].body,
    f.requests[1].body
  );
});

test('Finder commit retries explicit throttling',async()=>{
  const f=fixture(n=>n===1
    ?reply(429)
    :reply(200,{id:transfer}));

  const result=await f.request(chunkPath,{
    method:'POST',
    mount,
    body:{}
  });

  assert.deepEqual(
    await result.json(),
    {id:transfer}
  );

  assert.equal(f.requests.length,2);
});

test('exact chunk survives a lost network acknowledgement',async()=>{
  const f=fixture(n=>{
    if(n===1)
      throw new TypeError('Connection interrupted');

    return reply(200,{received:4});
  });

  const result=await f.request(chunkPath,{
    method:'PUT',
    body:chunk,
    mount
  });

  assert.deepEqual(
    await result.json(),
    {received:4}
  );

  assert.equal(f.requests.length,2);
  assert.deepEqual(
    f.requests[0],
    f.requests[1]
  );
});

test('batch payload is unchanged across retries',async()=>{
  const body={
    chunks:[
      chunk,
      {...chunk,position:524288}
    ]
  };

  const f=fixture(n=>n===1
    ?reply(503)
    :reply(200,{received:524292}));

  await f.request(chunkPath,{
    method:'PUT',
    mount,
    body
  });

  assert.equal(f.requests.length,2);

  assert.equal(
    f.requests[0].body,
    JSON.stringify(body)
  );

  assert.deepEqual(
    f.requests[0],
    f.requests[1]
  );
});

test('Retry-After is respected',async()=>{
  const f=fixture(n=>n===1
    ?reply(429,{}, {'Retry-After':'2'})
    :reply(200,{received:4}));

  await f.request(chunkPath,{
    method:'PUT',
    mount,
    body:chunk
  });

  assert.deepEqual(f.waits,[2000]);
});

test('Retry-After HTTP date is respected',async()=>{
  const now=Date.parse(
    '2026-12-10T20:00:00Z'
  );

  const f=fixture(n=>n===1
    ?reply(429,{},{
      'Retry-After':new Date(now+3000).toUTCString()
    })
    :reply(200,{received:4}),{
      initialTime:now
    });

  await f.request(chunkPath,{
    method:'PUT',
    mount,
    body:chunk
  });

  assert.deepEqual(f.waits,[3000]);
});

test('excessive Retry-After is not shortened',async()=>{
  const f=fixture(()=>reply(
    429,{error:'Busy'},
    {'Retry-After':'60'}
  ));

  await assert.rejects(
    f.request(chunkPath,{
      method:'PUT',
      mount,
      body:chunk
    }),
    error=>error.status===429
  );

  assert.equal(f.requests.length,1);
  assert.deepEqual(f.waits,[]);
});

test('persistent throttling has a bounded attempt count',async()=>{
  const f=fixture(()=>reply(429));

  await assert.rejects(
    f.request(chunkPath,{
      method:'PUT',
      mount,
      body:chunk
    }),
    error=>error.status===429
  );

  assert.equal(f.requests.length,4);

  assert.deepEqual(
    f.waits,
    [350,700,1400]
  );
});

test('authorization failures are not retried',async()=>{
  for(const status of [
    401,403,404,409,412,413,422,423,507
  ]){
    const f=fixture(()=>reply(status));

    await assert.rejects(
      f.request(chunkPath,{
        method:'PUT',
        mount,
        body:chunk
      }),
      error=>error.status===status
    );

    assert.equal(f.requests.length,1);
    assert.deepEqual(f.waits,[]);
  }
});

test('account sign-out prevents a delayed retry',async()=>{
  let f;

  f=fixture(()=>reply(429),{
    onSleep:()=>f.signOut()
  });

  await assert.rejects(
    f.request(chunkPath,{
      method:'PUT',
      mount,
      body:chunk
    }),
    error=>error.status===401
  );

  assert.equal(f.requests.length,1);
});

test('caller cancellation prevents a delayed retry',async()=>{
  const controller=new AbortController();

  const f=fixture(()=>reply(429),{
    onSleep:()=>controller.abort()
  });

  await assert.rejects(
    f.request(chunkPath,{
      method:'PUT',
      mount,
      body:chunk,
      signal:controller.signal
    }),
    error=>error.name==='AbortError'
  );

  assert.equal(f.requests.length,1);
});

test('ambiguous commit or initialization is never blindly replayed',async()=>{
  for(const path of [upload,chunkPath]){
    const f=fixture(()=>{
      throw new TypeError('Connection interrupted');
    });

    await assert.rejects(
      f.request(path,{
        method:'POST',
        mount,
        body:{}
      }),
      TypeError
    );

    assert.equal(f.requests.length,1);
  }
});

test('ambiguous replacement commit remains a failure',async()=>{
  const f=fixture(()=>reply(504));

  await assert.rejects(
    f.request(chunkPath,{
      method:'POST',
      mount,
      body:{
        replace:transfer,
        revision:'original'
      }
    }),
    error=>error.status===504
  );

  assert.equal(f.requests.length,1);
});

test('other mutation routes do not gain retry privileges',async()=>{
  for(const request of [
    {
      path:'/account/files/'+transfer,
      method:'PUT',
      mount
    },
    {
      path:chunkPath,
      method:'DELETE',
      mount
    },
    {
      path:upload,
      method:'POST'
    }
  ]){
    const f=fixture(()=>reply(429));

    await assert.rejects(
      f.request(request.path,{
        method:request.method,
        mount:request.mount,
        body:{}
      }),
      error=>error.status===429
    );

    assert.equal(f.requests.length,1);
  }
});

test('existing read and ping retries are preserved',async()=>{
  for(const options of [
    {
      path:'/account/files',
      method:'GET'
    },
    {
      path:'/account/files/finder',
      method:'POST',
      body:{action:'ping'}
    }
  ]){
    const f=fixture(n=>n===1
      ?reply(429)
      :reply(200));

    await f.request(options.path,{
      method:options.method,
      body:options.body
    });

    assert.equal(f.requests.length,2);
  }
});

test('queries cannot broaden upload replay scope',async()=>{
  const f=fixture(()=>reply(503));

  await assert.rejects(
    f.request(chunkPath+'?unexpected=1',{
      method:'PUT',
      mount,
      body:chunk
    }),
    error=>error.status===503
  );

  assert.equal(f.requests.length,1);
});

test('malformed transfer identifiers never gain retry privileges',async()=>{
  for(const id of [
    'a'.repeat(36),
    '-'.repeat(36),
    '11111111-1111-4111-8111-11111111111',
    '11111111-1111-4111-8111-1111111111111',
    '11111111-1111-4111-8111-11111111111g',
    '1111111-11111-4111-8111-111111111111',
    transfer+'/extra',
    transfer+'/',
    transfer+'%2Fextra'
  ]){
    for(const method of ['PUT','POST']){
      const f=fixture(()=>reply(429));

      await assert.rejects(
        f.request(upload+'/'+id,{
          method,
          mount,
          body:chunk
        }),
        error=>error.status===429
      );

      assert.equal(
        f.requests.length,1,
        'Unexpected retry for '+id
      );

      assert.deepEqual(f.waits,[]);
    }
  }
});

test('different canonical UUIDs retain upload retry support',async()=>{
  for(const id of [
    transfer,
    '01234567-89ab-4cde-8f01-23456789abcd',
    'abcdef01-2345-4678-9abc-def012345678'
  ]){
    const f=fixture(n=>n===1
      ?reply(429)
      :reply(200,{received:4}));

    const response=await f.request(
      upload+'/'+id,{
        method:'PUT',
        mount,
        body:chunk
      }
    );

    assert.equal(response.status,200);
    assert.equal(f.requests.length,2);
    assert.deepEqual(f.waits,[350]);

    assert.deepEqual(
      f.requests[0],
      f.requests[1]
    );
  }
});
