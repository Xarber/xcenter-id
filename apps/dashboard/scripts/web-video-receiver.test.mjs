import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createVideoReceiver,
  validReceiverGrant
} from '../src/web-video-receiver.ts';

function grant(){
  const token='a'.repeat(43);

  return {
    grant:token,
    path:'/airplay-media/'+token,
    expires:Date.now()+60000
  };
}

function deferred(){
  let resolve;

  const promise=new Promise(done=>{
    resolve=done;
  });

  return {promise,resolve};
}

const tick=()=>new Promise(
  resolve=>setImmediate(resolve)
);

test('valid receiver grant accepted',()=>{
  const value=grant();

  assert.deepEqual(
    validReceiverGrant(value),
    value
  );
});

test('wrong path, invalid identity and expiry rejected',()=>{
  const value=grant();

  for(const candidate of [
    null,
    {},
    {...value,path:'https://example.invalid/video'},
    {...value,path:value.path+'?extra=1'},
    {...value,grant:'invalid'},
    {...value,expires:Date.now()-1},
    {...value,expires:Infinity}
  ]){
    assert.equal(
      validReceiverGrant(candidate),
      null
    );
  }
});

test('successful grant revoked exactly once on disposal',async()=>{
  const value=grant();
  const released=[];

  let requests=0;

  const receiver=createVideoReceiver({
    async issue(){
      requests++;
      return value;
    },

    async revoke(token){
      released.push(token);
    }
  });

  assert.deepEqual(
    await receiver.prepare(),
    value
  );

  assert.deepEqual(
    await receiver.prepare(),
    value
  );

  assert.equal(requests,1);

  receiver.dispose();
  receiver.dispose();

  assert.deepEqual(
    released,[value.grant]
  );
});

test('grant arriving after dismissal is revoked',async()=>{
  const response=deferred();
  const released=[];
  const value=grant();

  const receiver=createVideoReceiver({
    issue:()=>response.promise,

    async revoke(token){
      released.push(token);
    }
  });

  const pending=receiver.prepare();

  await tick();

  receiver.dispose();

  assert.equal(await pending,null);

  response.resolve(value);

  await tick();

  assert.deepEqual(
    released,[value.grant]
  );
});

test('timeout preserves ordinary playback and revokes late grant',async()=>{
  const response=deferred();
  const released=[];
  const value=grant();

  const receiver=createVideoReceiver({
    timeoutMs:5,

    issue:()=>response.promise,

    async revoke(token){
      released.push(token);
    }
  });

  assert.equal(
    await receiver.prepare(),
    null
  );

  response.resolve(value);

  await tick();

  assert.deepEqual(
    released,[value.grant]
  );

  receiver.dispose();

  assert.equal(released.length,1);
});

test('issuance failure retains normal video playback',async()=>{
  const receiver=createVideoReceiver({
    async issue(){
      throw new Error('Unavailable');
    },

    async revoke(){
      assert.fail('Unexpected revocation');
    }
  });

  assert.equal(
    await receiver.prepare(),
    null
  );

  receiver.dispose();
});

test('disposed receiver never issues a new capability',async()=>{
  const receiver=createVideoReceiver({
    async issue(){
      assert.fail('Unexpected issuance');
    },

    async revoke(){
      assert.fail('Unexpected revocation');
    }
  });

  receiver.dispose();

  assert.equal(
    await receiver.prepare(),
    null
  );
});
