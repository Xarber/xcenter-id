import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createFinderTimingLog} from './finder-timing.mjs';
import {finderHandler} from './finder.mjs';

test('Finder timing records contain only anonymous allowed fields',async t=>{
  const directory=await mkdtemp(
    join(tmpdir(),'xid-finder-timing-')
  );

  t.after(()=>rm(
    directory,{recursive:true,force:true}
  ));

  const trace=createFinderTimingLog(directory);

  trace({
    id:'abcdef123456-1',
    method:'PUT',
    stage:'finished',
    elapsedMs:300002,
    queueMs:299990,
    lookupMs:5,
    receiveMs:3,
    upstreamMs:4,
    status:204,
    framing:'chunked',

    name:'private-note.md',
    path:'/private/folder',
    authorization:'secret-credential',
    cookie:'private-cookie',
    content:'private-file-content',
    accountId:'private-account'
  });

  trace({
    id:'invalid-private-identifier',
    method:'PUT',
    stage:'finished'
  });

  const file=join(directory,'finder-timing.log');
  const content=await readFile(file,'utf8');

  const records=content.trim().split('\n').map(JSON.parse);

  assert.equal(records.length,1);

  assert.equal(records[0].method,'PUT');
  assert.equal(records[0].queueMs,299990);
  assert.equal(records[0].status,204);

  assert.ok(!content.includes('private'));
  assert.ok(!content.includes('secret'));

  // Windows exposes synthetic POSIX mode bits.
  // Keep the strict privacy assertion on Unix systems.
  const info=await stat(file);

  assert.ok(info.isFile());

  if(process.platform!=='win32'){
    assert.equal(
      info.mode&0o777,
      0o600
    );
  }
});

test('Finder timing instrumentation records actual HTTP request lifecycle',async t=>{
  const events=[];

  const handler=finderHandler({
    password:'fixture-only',
    list:async()=>({
      folders:[],
      files:[]
    }),
    download:async()=>new Response(null,{status:404}),
    trace:event=>events.push(event)
  });

  const server=createServer((req,res)=>{
    void handler(req,res);
  }).listen(0,'127.0.0.1');

  await once(server,'listening');

  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  });

  const base='http://127.0.0.1:'+server.address().port;

  const authorization='Basic '+Buffer.from(
    'xcenter:fixture-only'
  ).toString('base64');

  const denied=await fetch(base+'/',{
    method:'OPTIONS'
  });

  assert.equal(denied.status,401);
  assert.equal(events.length,0);

  const allowed=await fetch(base+'/',{
    method:'OPTIONS',
    headers:{authorization}
  });

  assert.equal(allowed.status,200);

  assert.deepEqual(
    events.map(event=>event.stage),
    ['arrival','authenticated','finished']
  );

  assert.equal(
    new Set(events.map(event=>event.id)).size,
    1
  );

  const listing=await fetch(base+'/',{
    method:'PROPFIND',
    headers:{
      authorization,
      depth:'0'
    }
  });

  assert.equal(listing.status,207);

  await listing.text();

  const readEvents=events.filter(
    event=>event.method==='PROPFIND'
  );

  assert.deepEqual(
    readEvents.map(event=>event.stage),
    [
      'arrival',
      'authenticated',
      'lookup-complete',
      'finished'
    ]
  );

  assert.equal(readEvents.at(-1).status,207);
  assert.equal(typeof readEvents.at(-1).lookupMs,'number');
});
