import test from 'node:test';
import assert from 'node:assert/strict';

import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';

import {
  createDesktopAirPlay,
  validAirPlayRequest,
  validAirPlayGrant
} from './desktop-airplay.mjs';

const owner={};

const input={
  lease:'11111111-1111-4111-8111-111111111111',
  fileId:'22222222-2222-4222-8222-222222222222',
  position:18.5,
  playing:true,
  muted:false
};

function grant(){
  const token='a'.repeat(43);

  return {
    grant:token,
    path:'/airplay-media/'+token,
    expires:Date.now()+60000
  };
}

const tick=()=>new Promise(
  resolve=>setImmediate(resolve)
);

function fixture(options={}){
  const revoked=[];
  const issued=[];
  const launched=[];

  const controller=createDesktopAirPlay({
    async issue(id){
      issued.push(id);

      return options.issue
        ?options.issue()
        :grant();
    },

    async revoke(id,token){
      revoked.push({id,token});
    },

    launch(){
      const child=new EventEmitter();

      child.stdin=new PassThrough();
      child.stdout=new PassThrough();

      child.killed=0;
      child.requests=[];

      child.kill=()=>{
        child.killed++;
      };

      child.stdin.on('data',bytes=>{
        child.requests.push(
          JSON.parse(bytes.toString())
        );
      });

      launched.push(child);

      return child;
    }
  });

  return {controller,revoked,issued,launched};
}

test('invalid inputs never authorize native playback',()=>{
  for(const candidate of [
    null,
    {},
    {...input,fileId:'../private'},
    {...input,lease:'invalid'},
    {...input,position:Infinity},
    {...input,position:-1},
    {...input,playing:'true'},
    {...input,muted:0},
    {...input,url:'https://example.invalid'},
    {...input,command:'/bin/sh'}
  ]){
    assert.equal(
      validAirPlayRequest(candidate),
      null
    );
  }
});

test('receiver grants cannot select arbitrary URLs',()=>{
  const value=grant();

  assert.ok(validAirPlayGrant(value));

  for(const candidate of [
    {...value,path:'https://example.invalid/media'},
    {...value,path:value.path+'?extra=1'},
    {...value,grant:'../private'},
    {...value,expires:Date.now()-1},
    {...value,expires:Date.now()+8000000}
  ]){
    assert.equal(
      validAirPlayGrant(candidate),
      null
    );
  }
});

test('native window acknowledgement and exact owner required',async()=>{
  const f=fixture();

  const started=f.controller.start(owner,input);

  await tick();

  assert.equal(f.launched.length,1);

  const child=f.launched[0];

  assert.equal(
    f.controller.status(owner,input.lease),
    false
  );

  child.stdout.write('REA');
  child.stdout.write('DY\n');

  assert.equal(await started,true);

  assert.equal(
    f.controller.status(owner,input.lease),
    true
  );

  assert.equal(
    f.controller.status({},input.lease),
    false
  );

  assert.equal(
    f.controller.stop({},input.lease),
    false
  );

  assert.equal(
    f.controller.stop(owner,'another-lease'),
    false
  );

  const request=child.requests[0];

  assert.deepEqual(
    Object.keys(request).sort(),
    [
      'expires','grant','muted',
      'playing','position'
    ]
  );

  assert.equal(request.position,18.5);

  assert.equal(
    await f.controller.start(owner,input),
    false
  );

  assert.equal(f.issued.length,1);

  assert.equal(
    f.controller.stop(owner,input.lease),
    true
  );

  await tick();

  assert.equal(child.killed,1);
  assert.equal(f.revoked.length,1);

  assert.equal(
    f.controller.status(owner,input.lease),
    false
  );
});

test('late grant is revoked without launching helper',async()=>{
  let complete;

  const response=new Promise(
    resolve=>complete=resolve
  );

  const f=fixture({
    issue:()=>response
  });

  const started=f.controller.start(owner,input);

  f.controller.stopOwner(owner);

  complete(grant());

  assert.equal(await started,false);

  await tick();

  assert.equal(f.launched.length,0);
  assert.equal(f.revoked.length,1);
});

test('failed authorization does not launch helper',async()=>{
  const f=fixture({
    issue:()=>{
      throw new Error('Denied');
    }
  });

  assert.equal(
    await f.controller.start(owner,input),
    false
  );

  assert.equal(f.launched.length,0);
});

test('unexpected helper output fails closed',async()=>{
  const f=fixture();

  const started=f.controller.start(owner,input);

  await tick();

  f.launched[0].stdout.write('unexpected\n');

  assert.equal(await started,false);

  await tick();

  assert.equal(f.launched[0].killed,1);
  assert.equal(f.revoked.length,1);
});

test('helper exit revokes authorization exactly once',async()=>{
  const f=fixture();

  const started=f.controller.start(owner,input);

  await tick();

  f.launched[0].stdout.write('READY\n');

  assert.equal(await started,true);

  f.launched[0].emit('exit',0);

  f.controller.stopAll();

  await tick();

  assert.equal(f.revoked.length,1);

  assert.equal(
    f.controller.status(owner,input.lease),
    false
  );
});

test('closing account window prevents late acknowledgement',async()=>{
  const f=fixture();

  const started=f.controller.start(owner,input);

  await tick();

  f.controller.stopOwner(owner);

  f.launched[0].stdout.write('READY\n');

  assert.equal(await started,false);

  await tick();

  assert.equal(f.revoked.length,1);
});
