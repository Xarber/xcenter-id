import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer,request} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';

import {finderHandler} from './finder.mjs';

const password='fixture-password';

const authorization='Basic '+Buffer.from(
  'xcenter:'+password
).toString('base64');

function deferred(){
  let resolve;

  const promise=new Promise(
    done=>{resolve=done;}
  );

  return {promise,resolve};
}

async function within(promise,ms=2000){
  let timer;

  try{
    return await Promise.race([
      promise,
      new Promise((_,reject)=>{
        timer=setTimeout(()=>{
          reject(new Error(
            'Operation blocked behind a stalled request.'
          ));
        },ms);
      })
    ]);
  }finally{
    clearTimeout(timer);
  }
}

async function fixture(t,library){
  let authorized=true;

  const files=new Map();
  const commits=[];
  const observed=deferred();

  const existingId=randomUUID();

  files.set('existing.txt',{
    id:existingId,
    name:'existing.txt',
    size:3,
    revision:'revision-before',
    created:Date.now()
  });

  const handler=finderHandler({
    password,

    isAuthorized:()=>authorized,

    list:async id=>{
      if(library&&!id)return {folders:[{...library}],files:[]};
      observed.resolve();

      return {
        folders:[],
        files:[...files.values()].map(
          item=>({...item})
        )
      };
    },

    download:async()=>new Response('old'),

    write:{
      async put(folder,name,entry,size,stream,signal){
        assert.ok(!signal.aborted);

        const chunks=[];

        for await(const chunk of stream){
          chunks.push(Buffer.from(chunk));
        }

        const bytes=Buffer.concat(chunks);

        assert.equal(bytes.length,size);

        commits.push({
          name,
          size,
          text:bytes.toString()
        });

        files.set(name,{
          id:entry?.id??randomUUID(),
          name,size,
          revision:randomUUID(),
          created:Date.now()
        });
        if(library&&library.kind==='library'){
          const before=library.revision;
          library.kind='music';
          library.revision='b'.repeat(64);
          return {folderKind:'music',libraryAdoption:{before,after:library.revision}};
        }
      },

      async remove(entry){
        files.delete(entry.name);
      }
    }
  });

  const replies=[];
  const server=createServer((req,res)=>{
    res.once('finish',()=>replies.push([req.method,req.url,res.statusCode]));
    return handler(req,res);
  });

  server.listen(0,'127.0.0.1');

  await once(server,'listening');

  const origin=
    'http://127.0.0.1:'+server.address().port;

  const requests=new Set();

  t.after(async()=>{
    for(const req of requests)req.destroy();

    server.closeAllConnections();

    await new Promise(
      resolve=>server.close(resolve)
    );
  });

  function begin(path,headers={}){
    let req;

    const result=new Promise((resolve,reject)=>{
      req=request(origin+path,{
        method:'PUT',
        headers:{
          authorization,
          ...headers
        },
        agent:false
      },response=>{
        response.resume();

        response.on('end',()=>resolve({
          status:response.statusCode,
          headers:response.headers
        }));

        response.on('error',reject);
      });

      req.on('error',reject);

      requests.add(req);

      req.on('close',()=>requests.delete(req));
    });

    // Avoid unhandled rejections when the test
    // deliberately disconnects a client.
    void result.catch(()=>{});

    req.flushHeaders();

    return {req,result};
  }

  async function call(path,method,headers={},body){
    const response=await fetch(origin+path,{
      method,
      headers:{
        authorization,
        ...headers
      },
      body,
      signal:AbortSignal.timeout(2000)
    });

    await response.arrayBuffer();

    return response;
  }

  return {
    begin,
    call,
    observed,
    files,
    commits,
    replies,
    setAuthorized(value){
      authorized=value;
    }
  };
}

test('a completed Finder PUT frees its slot before the next metadata write',async t=>{
  const f=await fixture(t);
  const gate=deferred(),allClosing=deferred();
  const original=fs.open;
  let closing=0;
  // Hold all four unlinked spools open as on a busy filesystem.
  const mock=t.mock.method(fs,'open',async(...args)=>{
    const handle=await original(...args);
    if(args[1]==='wx+'&&String(args[0]).includes('xid-finder-upload-')){
      const close=handle.close.bind(handle);
      handle.close=async()=>{
        if(++closing===4)allClosing.resolve();
        await gate.promise;
        await close();
      };
    }
    return handle;
  });
  syncBuiltinESMExports();
  const uploads=Promise.all(Array.from({length:4},(_,i)=>f.call('/part'+i,'PUT',{},'payload')));
  let early;
  try{
    await within(allClosing.promise);
    // Admission must stay bounded, and unrelated reads must still work.
    assert.equal((await f.call('/existing.txt','HEAD')).status,200);
    early=f.replies.filter(([method])=>method==='PUT');
    assert.equal((await f.call('/busy','PUT',{},'extra')).status,503);
  }finally{
    gate.resolve();
    mock.mock.restore();
    syncBuiltinESMExports();
    await uploads;
  }
  assert.deepEqual(early,[],'Finder could issue its next PUT before cleanup');
  assert.deepEqual((await uploads).map(r=>r.status),[201,201,201,201]);
  assert.equal((await f.call('/._part0','PUT',{},'metadata')).status,201);
  assert.equal(f.commits.length,4);
});

for(const framing of ['length','chunked']){
  test(
    'stalled '+framing+
    ' PUT does not block unrelated LOCK or PUT',
    async t=>{
      const f=await fixture(t);

      const slow=f.begin('/slow.txt',
        framing==='length'
          ?{'Content-Length':'6'}
          :{'Transfer-Encoding':'chunked'}
      );

      slow.req.write('abc');

      await within(f.observed.promise);

      const lock=await within(
        f.call('/existing.txt','LOCK',{
          Depth:'0'
        },'')
      );

      assert.equal(lock.status,200);

      const fast=await within(
        f.call('/fast.txt','PUT',{},'fast')
      );

      assert.equal(fast.status,201);

      assert.equal(f.commits.length,1);
      assert.equal(f.commits[0].name,'fast.txt');

      slow.req.end('def');

      assert.equal(
        (await within(slow.result)).status,
        201
      );

      assert.deepEqual(
        f.commits.map(item=>item.name),
        ['fast.txt','slow.txt']
      );

      assert.equal(
        f.commits[1].text,
        'abcdef'
      );
    }
  );
}

test(
  'authorization revoked during receive prevents commit',
  async t=>{
    const f=await fixture(t);

    const slow=f.begin('/revoked.txt',{
      'Content-Length':'6'
    });

    slow.req.write('abc');

    await within(f.observed.promise);

    // Complete an unrelated mutation to establish that
    // the initial preflight has released the queue.

    const unrelated=await within(
      f.call('/existing.txt','LOCK',{Depth:'0'},'')
    );

    assert.equal(unrelated.status,200);

    f.setAuthorized(false);

    slow.req.end('def');

    assert.equal(
      (await within(slow.result)).status,
      401
    );

    assert.equal(f.commits.length,0);
    assert.ok(!f.files.has('revoked.txt'));
  }
);

test(
  'destination revision changed during receive rejects overwrite',
  async t=>{
    const f=await fixture(t);

    const slow=f.begin('/existing.txt',{
      'Content-Length':'6',
      'If-Match':'"revision-before"'
    });

    slow.req.write('abc');

    await within(f.observed.promise);

    const unrelated=await within(
      f.call('/another.txt','LOCK',{Depth:'0'},'')
    );

    assert.equal(unrelated.status,201);

    f.files.set('existing.txt',{
      ...f.files.get('existing.txt'),
      revision:'revision-after'
    });

    slow.req.end('def');

    assert.equal(
      (await within(slow.result)).status,
      412
    );

    assert.equal(f.commits.length,0);

    assert.equal(
      f.files.get('existing.txt').revision,
      'revision-after'
    );
  }
);

test(
  'lock replacement during receive prevents stale commit',
  async t=>{
    const f=await fixture(t);

    const first=await f.call(
      '/existing.txt','LOCK',{Depth:'0'},''
    );

    assert.equal(first.status,200);

    const token=first.headers.get('lock-token');

    assert.ok(token);

    const slow=f.begin('/existing.txt',{
      'Content-Length':'6',
      If:'('+token+')'
    });

    slow.req.write('abc');

    // Ensure the slow request has reached preflight.
    // Wait for a separate mutation on the same connection
    // manager before replacing its existing lock.
    await new Promise(resolve=>setTimeout(resolve,100));

    assert.equal(
      (await within(f.call(
        '/existing.txt','UNLOCK',{
          'Lock-Token':token
        }
      ))).status,
      204
    );

    const next=await within(
      f.call('/existing.txt','LOCK',{Depth:'0'},'')
    );

    assert.equal(next.status,200);

    assert.notEqual(
      next.headers.get('lock-token'),token
    );

    slow.req.end('def');

    assert.equal(
      (await within(slow.result)).status,
      423
    );

    assert.equal(f.commits.length,0);
  }
);

test(
  'disconnected upload never commits and releases admission',
  async t=>{
    const f=await fixture(t);

    const slow=f.begin('/interrupted.txt',{
      'Content-Length':'6'
    });

    slow.req.write('abc');

    await within(f.observed.promise);

    const unrelated=await within(
      f.call('/existing.txt','LOCK',{Depth:'0'},'')
    );

    assert.equal(unrelated.status,200);

    slow.req.destroy();

    await slow.result.catch(()=>{});

    assert.equal(f.commits.length,0);

    let result;

    for(let i=0;i<30;i++){
      result=await f.call(
        '/interrupted.txt','PUT',{},'complete'
      );

      if(result.status===201)break;

      assert.equal(result.status,423);

      await new Promise(
        resolve=>setTimeout(resolve,20)
      );
    }

    assert.equal(result.status,201);

    assert.deepEqual(f.commits,[
      {
        name:'interrupted.txt',
        size:8,
        text:'complete'
      }
    ]);
  }
);

test(
  'stalled upload does not block isolated Finder metadata',
  async t=>{
    const f=await fixture(t);

    const slow=f.begin('/slow.txt',{
      'Transfer-Encoding':'chunked'
    });

    slow.req.write('abc');

    await within(f.observed.promise);

    const metadata=await within(
      f.call('/._slow.txt','PUT',{},'local metadata')
    );

    assert.equal(metadata.status,201);
    assert.equal(f.commits.length,0);

    slow.req.end('def');

    assert.equal(
      (await within(slow.result)).status,
      201
    );

    assert.equal(f.commits.length,1);
    assert.equal(f.commits[0].name,'slow.txt');

    assert.ok(!f.files.has('._slow.txt'));
  }
);

for(const scenario of ['sibling','external','renamed','hidden','locked','different-kind','replaced','moved-before-commit']){
  test('concurrent first library uploads · '+scenario,async t=>{
    const folder={id:randomUUID(),name:'Files',kind:'library',revision:'a'.repeat(64)};
    const f=await fixture(t,folder);
    const slow=f.begin('/Files/second.mp3',{'Content-Length':'6'});
    slow.req.write('abc');
    await within(f.observed.promise);
    // Complete a second request to ensure preflight has finished.
    if(scenario==='external'){
      await within(f.call('/Files/other.txt','LOCK',{Depth:'0'},''));
      folder.kind='music';folder.revision='b'.repeat(64);
    }else{
      if(scenario==='moved-before-commit')folder.revision='d'.repeat(64);
      const first=await within(f.call('/Files/first.mp3','PUT',{},'one'));
      assert.equal(first.status,201);
      if(scenario==='renamed')folder.revision='c'.repeat(64);
      if(scenario==='hidden')folder.hidden=true;
      if(scenario==='locked')folder.secure=true;
      if(scenario==='different-kind')folder.kind='notes';
      if(scenario==='replaced')folder.id=randomUUID();
    }
    slow.req.end('def');
    const result=await within(slow.result);
    assert.equal(result.status,scenario==='sibling'?201:409);
    assert.equal(f.files.has('second.mp3'),scenario==='sibling');
  });
}
