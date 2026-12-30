// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {savedAccount,savedPortrait,portraitSource} from './saved-account.ts';
import {resetUnavailable} from './reset-file-scope.ts';

const row={id:'a',token:'sessionA',sessionExpiresAt:500};
const account={id:'a',profile:{username:'demo'}};
const now=()=>200;
const read=async()=>({account,sessionExpiresAt:400});
test('switches read only the chosen local account with the earlier lease deadline',async()=>{
  assert.deepEqual(await savedAccount(row,async (...args)=>{
    assert.deepEqual(args,['a','sessionA','me']);
    return read();
  },now),{account,expires:400});
  assert.equal((await savedAccount({...row,sessionExpiresAt:300},read,now)).expires,300);
  assert.equal(await savedAccount({...row,id:'b'},read,now),null);
  assert.equal(await savedAccount(row,async()=>({...await read(),locked:true}),now),null);
  assert.equal(await savedAccount(row,async()=>null,now),null);
  assert.equal(await savedAccount(row,async()=>{throw Error('Local copy unavailable');},now),null);
});

test('expiry applies before and after the cache read and never revives a denied session',async()=>{
  for(const end of [0,undefined,NaN,Infinity,-1,199,200,201.1,'300']){
    let touched=false;
    assert.equal(await savedAccount({...row,sessionExpiresAt:end},async()=>{touched=true;return read();},now),null);
    assert.equal(touched,false);
    assert.equal(await savedAccount(row,async()=>({account,sessionExpiresAt:end}),now),null);
  }
  let time=100;
  assert.equal(await savedAccount(row,async()=>{time=500;return read();},()=>time),null);
  for(const status of [400,401,403,404,429,500]){
    assert.equal(resetUnavailable(Object.assign(Error('Not available'),{status})),false);
  }
});

test('the offline account picker only accepts bounded embedded JPEG portraits',()=>{
  const uri='data:image/jpeg;base64,/9j/AA==';
  assert.equal(savedPortrait(uri),uri);
  assert.deepEqual(portraitSource(uri,'https://identity.test','demo'),{uri});
  assert.equal(portraitSource('https://unrelated.test/','https://identity.test','demo',true),undefined);
  assert.equal(portraitSource('https://unrelated.test/','https://identity.test','demo').uri,'https://identity.test/account/avatar');
  for(const value of [undefined,{},'https://example.test/a','data:image/svg+xml;base64,YQ==',
    'file:///image','data:image/jpeg;base64,','data:image/jpeg;base64,'+'a'.repeat(65536)]){
    assert.equal(savedPortrait(value),undefined);
  }
});
