// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {createFriendDirectory,requestLifetime} from './friend-directory.mjs';
import {friendDirectoryFixture} from './scripts/friend-directory-fixture.mjs';

function fixture(t){
  const data=friendDirectoryFixture(4);
  t.after(data.close);
  return data;
}

test('both sides see only current relationships and flags, never email, owner or photo bytes',async t=>{
  const {db,get,friends,accounts}=fixture(t);
  db.exec(`UPDATE account_flags SET public_fields='["picture"]',verified=1 WHERE owner='friend2';
    UPDATE account_flags SET admin=1 WHERE owner='friend3';
    INSERT INTO account_restrictions VALUES('friend4','locked')`);
  assert.equal((await get({cookie:''})).status,401);
  const response=await get();
  assert.equal(response.status,200);
  const rows=JSON.parse(response.body).friends;
  assert.deepEqual(rows,friends.list('demo').map(({id,created,owner})=>({
    id,created,username:owner,verified:id==='link2',admin:id==='link3',
    avatar:id==='link2'?'/public/profiles/friend2/avatar':null,
  })));
  const native=JSON.parse((await get({'x-authnjs-native':'account-manager'})).body);
  assert.deepEqual(native.friends,rows.map(row=>({...row,contactLinkKey:'ref-'+row.id})));
  db.exec(`DELETE FROM account_restrictions;
    UPDATE account_flags SET public_fields='[]',admin=0,verified=0;
    INSERT INTO account_restrictions VALUES('friend1','deleted');
    DELETE FROM friendships WHERE id='link3'`);
  const next=JSON.parse((await get()).body).friends;
  assert.deepEqual(next.map(x=>x.id),['link2','link4']);
  assert.equal(next[0].verified,false);
  assert.equal(next[0].avatar,null);
  db.exec("INSERT INTO account_restrictions VALUES('demo','locked')");
  assert.equal((await get()).status,401);
  assert.deepEqual(accounts.friendDirectory('demo'),{friends:[],requests:[]});
  assert.deepEqual(friends.list('demo'),[]);
});

test('requests exclude expired, restricted and unrelated senders and have no avatar or link field',async t=>{
  const {db,get,friends,accounts}=fixture(t);
  db.exec(`DELETE FROM friendships;
    UPDATE account_flags SET admin=1,verified=1,public_fields='["picture"]';
    INSERT INTO account_restrictions VALUES('friend3','locked')`);
  const request=db.prepare('INSERT INTO friend_requests VALUES(?,?,?,?)');
  request.run('one','friend1','demo',Date.now());
  request.run('two','friend2','demo',Date.now()-requestLifetime);
  request.run('three','friend3','demo',Date.now());
  request.run('other','friend4','friend1',Date.now());
  assert.deepEqual(JSON.parse((await get({'x-authnjs-native':'account-manager'})).body),{
    friends:[],requests:[{id:'one',username:'friend1',admin:true,verified:true}],
  });
  assert.ok(friends.answer('demo','one',true));
  assert.deepEqual(accounts.friendDirectory('friend1').friends.map(row=>row.username),['demo']);
  assert.deepEqual(accounts.friendDirectory('demo').requests,[]);
  db.exec("DELETE FROM identity_profiles WHERE owner='demo'");
  assert.equal((await get()).status,403);
});

test('public photo hit and miss hints expire, recheck every visibility change and follow re-sealing',t=>{
  const {db,setProfile,accounts}=fixture(t);
  let time=0,reads=0;
  const directory=createFriendDirectory(db,{adminIds:new Set(['friend1']),clock:()=>time,available:accounts.available,
    profile(owner){reads++;return {picture:accounts.profileAvatar(owner)};}});
  const first=()=>directory('demo').friends[0];
  assert.equal(first().admin,true);
  assert.equal(reads,0);
  const flags=db.prepare("UPDATE account_flags SET public_fields=? WHERE owner='friend1'");
  flags.run('["picture"]');
  assert.ok(first().avatar);
  assert.ok(first().avatar);
  assert.equal(reads,1);
  setProfile('friend1','renamed',null);
  assert.equal(first().avatar,null);
  assert.equal(first().username,'renamed');
  assert.equal(reads,2);
  setProfile('friend1','renamed','another-picture');
  assert.equal(first().avatar,'/public/profiles/renamed/avatar');
  assert.equal(reads,3);
  flags.run('["surname"]');
  assert.equal(first().avatar,null);
  assert.equal(reads,3);
  flags.run('["picture"]');
  time+=30000;
  assert.ok(first().avatar);
  assert.equal(reads,4);
  assert.throws(()=>directory('demo',()=>{throw Error('reference failed');}),/reference failed/);
  assert.equal(db.isTransaction,false);
  assert.ok(first().avatar);
});
