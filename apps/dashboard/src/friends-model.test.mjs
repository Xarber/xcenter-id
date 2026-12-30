// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {friendView,searchFriends,readFriendDirectory} from './friends-model.ts';

const people={friends:Array.from({length:200},(_,i)=>({id:String(i),username:'sample.'+i}))};
const shared={incoming:[],outgoing:[]};
const apps={...shared,sources:[]};

test('a failed share route still permits searching friends and retrying, except after auth failure or cancellation',async()=>{
  let failure={status:503};
  const read=async path=>{
    if(path==='friends')return people;
    if(path==='friends/records')return apps;
    if(failure)throw failure;
    return shared;
  };
  const partial=await readFriendDirectory(read);
  assert.equal(partial.friends.length,200);
  assert.equal(partial.incomplete,true);
  assert.equal(partial.shared,false);
  failure=null;
  assert.equal((await readFriendDirectory(read)).incomplete,false);
  for(failure of [{status:403},{status:401},{name:'AbortError'}]){
    await assert.rejects(readFriendDirectory(read),error=>error===failure);
  }
});

test('friends remain searchable across pages without using ids',()=>{
  const ready=friendView(people,shared,apps);
  assert.equal(ready.incomplete,false);
  assert.deepEqual(ready.requests,[]);
  assert.deepEqual(searchFriends(ready.friends,' @SaMplE.199 '),[people.friends[199]]);
  assert.equal(searchFriends(ready.friends,'').length,200);
  assert.deepEqual(searchFriends([{id:'hidden',username:'sample'}],'hidden'),[]);
});

test('missing file or app lists are distinct from a genuinely empty list',()=>{
  for(const entry of [undefined,{},null,{incoming:[null],outgoing:[]}]){
    const partial=friendView(people,entry,apps);
    assert.equal(partial.shared,false);
    assert.equal(partial.incomplete,true);
    assert.equal(partial.friends.length,200);
    assert.deepEqual(partial.incoming,[]);
    const appsUnavailable=friendView(people,shared,entry);
    assert.equal(appsUnavailable.records,undefined);
    assert.equal(appsUnavailable.incomplete,true);
    assert.equal(appsUnavailable.shared,true);
  }
  assert.equal(friendView(null,shared,apps).incomplete,true);
  assert.equal(friendView({friends:[{username:4}]},shared,apps).incomplete,true);
  assert.equal(friendView(people,shared,{...apps,incoming:[{id:'one',username:'demo',value:{}}]}).records,undefined);
});
