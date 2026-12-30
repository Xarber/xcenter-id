// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {EventEmitter} from 'node:events';

import {
  mkdtemp,
  mkdir,
  writeFile,
  rm
} from 'node:fs/promises';

import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

import {
  createDesktopBundleRoutes
} from './desktop-bundle-routes.mjs';

function sha256(bytes){
  return createHash('sha256')
    .update(bytes)
    .digest('hex');
}

class ControlledResponse extends EventEmitter{
  constructor(){
    super();

    this.headersSent=false;
    this.writableEnded=false;
    this.writableFinished=false;
    this.destroyed=false;
    this.statusCode=null;
    this.headers={};
  }

  writeHead(status,headers){
    assert.equal(this.destroyed,false);

    this.headersSent=true;
    this.statusCode=status;
    this.headers=headers;
  }

  end(bytes){
    assert.equal(this.destroyed,false);

    this.writableEnded=true;
    this.bytes=bytes;

    // Deliberately do not emit finish.
    // Model a response still queued for transmission.
  }

  finish(){
    this.writableFinished=true;

    this.emit('finish');
  }

  destroy(){
    this.destroyed=true;

    this.emit('close');
  }
}

async function fixture(t){
  const root=await mkdtemp(
    join(tmpdir(),'xid-download-admission-')
  );

  t.after(()=>rm(root,{
    recursive:true,
    force:true
  }));

  const bytes=Buffer.from(
    '<html>Download admission fixture</html>'
  );

  const manifest=Buffer.from(
    JSON.stringify({
      format:2,
      version:'1.9.12',
      sequence:1,
      revision:'a'.repeat(40),

      compatibility:{
        desktopProtocol:1,
        apiProtocol:1
      },

      files:[{
        path:'index.html',
        size:bytes.length,
        sha256:sha256(bytes)
      }]
    })+'\n'
  );

  const digest=sha256(manifest);

  const release=join(
    root,
    'releases',
    digest
  );

  await mkdir(
    join(release,'web'),
    {recursive:true}
  );

  await mkdir(
    join(root,'current')
  );

  await writeFile(
    join(release,'manifest.json'),
    manifest
  );

  // The backend verifies publication consistency.
  // Cryptographic signature verification is exercised
  // separately by the desktop transport tests.
  await writeFile(
    join(release,'manifest.sig'),
    Buffer.alloc(64)
  );

  await writeFile(
    join(release,'web','index.html'),
    bytes
  );

  await writeFile(
    join(root,'current','manifest.json'),
    manifest
  );

  const handler=createDesktopBundleRoutes({
    root
  });

  function request(
    path='/desktop-bundles/current/manifest.json',
    method='GET'
  ){
    const res=new ControlledResponse();

    const done=handler({
      method,
      url:path
    },res);

    return {res,done};
  }

  return {request};
}

// A fifth request now waits rather than failing immediately. Fill the
// bounded line and check that none of it has started a response. The next
// request must get an immediate overload signal without entering the queue.
async function assertSaturated(f){
  const waiting=Array.from({length:128},()=>f.request());
  const refused=f.request();
  await refused.done;
  assert.equal(refused.res.statusCode,503);
  assert.equal(refused.res.headers['Retry-After'],'1');
  for(const entry of waiting){
    assert.equal(entry.res.headersSent,false);
    entry.res.destroy();
  }
  await Promise.all(waiting.map(entry=>entry.done));
  assert.ok(waiting.every(entry=>!entry.res.headersSent));
}

test('unfinished responses retain download admission',async t=>{
  const f=await fixture(t);

  const occupied=Array.from(
    {length:4},
    ()=>f.request()
  );

  await Promise.all(
    occupied.map(value=>value.done)
  );

  for(const entry of occupied){
    assert.equal(entry.res.statusCode,200);

    assert.equal(
      entry.res.writableEnded,
      true
    );

    assert.equal(
      entry.res.writableFinished,
      false
    );
  }

  await assertSaturated(f);

  occupied[0].res.finish();

  const admitted=f.request();

  await admitted.done;

  assert.equal(admitted.res.statusCode,200);

  admitted.res.finish();

  for(const entry of occupied.slice(1))
    entry.res.finish();
});

test('finish and close cannot release admission twice',async t=>{
  const f=await fixture(t);

  const first=f.request();

  await first.done;

  first.res.finish();
  first.res.destroy();

  const occupied=Array.from(
    {length:4},
    ()=>f.request()
  );

  await Promise.all(
    occupied.map(value=>value.done)
  );

  assert.ok(
    occupied.every(
      entry=>entry.res.statusCode===200
    )
  );

  await assertSaturated(f);

  for(const entry of occupied)
    entry.res.finish();
});

test('early client disconnect does not release active disk work',async t=>{
  const f=await fixture(t);

  const occupied=Array.from(
    {length:4},
    ()=>f.request()
  );

  // Let admission and the shared read start first. These continuations run
  // before the filesystem can finish the checked directory traversal.
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  for(const {res} of occupied){
    assert.equal(res.listenerCount('finish'),1);
    assert.equal(res.headersSent,false);
  }
  occupied[0].res.destroy();

  await assertSaturated(f);

  await Promise.all(
    occupied.map(entry=>entry.done)
  );

  const replacement=f.request();

  await replacement.done;

  assert.equal(replacement.res.statusCode,200);

  replacement.res.finish();

  for(const entry of occupied.slice(1))
    entry.res.finish();
});

test('compatibility remains available during download saturation',async t=>{
  const f=await fixture(t);

  const occupied=Array.from(
    {length:4},
    ()=>f.request()
  );

  await Promise.all(
    occupied.map(entry=>entry.done)
  );

  const compatibility=f.request(
    '/desktop-bundles/compatibility.json'
  );

  await compatibility.done;

  assert.equal(
    compatibility.res.statusCode,
    200
  );

  assert.deepEqual(
    JSON.parse(
      compatibility.res.bytes.toString()
    ),
    {
      format:1,
      apiProtocol:1
    }
  );

  compatibility.res.finish();

  for(const entry of occupied)
    entry.res.finish();
});
