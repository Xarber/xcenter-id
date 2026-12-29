// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {cacheDashboardResponse,canCacheDashboardRead,directoryCache,sanitizeDashboardRead} from './offline-dashboard-data.ts';
import {artworkRequests} from './public-artwork.ts';

const page='sign-in-groups',id='dd30991a-9b3b-4c62-9aa4-d41e80c7c97e';
const iconUrl='/public/app-icons/'+id+'?v=1111111111111111';
const group={id,name:'Navigation',enabled:false,developer:'Studio',apps:[{name:'Compass',iconUrl}]};

test('only account settings may be saved or replaced, never developer settings or consent',()=>{
  assert.ok(canCacheDashboardRead(page));
  assert.ok(cacheDashboardResponse(page,'POST'));
  for(const path of ['developer/'+page,page+'?id='+id,'authorization','signin-group-hint','sign-in-group/apply']){
    for(const method of ['GET','POST'])assert.equal(cacheDashboardResponse(path,method),false);
  }
  for(const method of ['PUT','DELETE','PATCH'])assert.equal(cacheDashboardResponse(page,method),false);
  const saved=sanitizeDashboardRead(page,{owner:'one',groups:[{...group,version:'revision',proof:'secret',
    apps:[{...group.apps[0],client:'hidden',key:'secret'}]}],token:'secret',hint:'private'});
  assert.deepEqual(saved,{owner:'one',groups:[group]});
  assert.deepEqual(sanitizeDashboardRead(page,{owner:'one',groups:[]}),{owner:'one',groups:[]});
  for(const bad of [{groups:[group]},{owner:'one',groups:[{...group,apps:[id]}]},
    {owner:'one',groups:[{...group,enabled:'no'}]},{owner:'one',groups:[null]}])
    assert.equal(sanitizeDashboardRead(page,bad),null);
});

test('late group reads cannot erase a newly saved preference',async()=>{
  const record=directoryCache(),old=record(page,'GET'),writes=[];
  await record(page,'POST')(async()=>writes.push('disabled'));
  await old(async()=>writes.push('stale'));
  await record(page,'GET')(async()=>writes.push('fresh'));
  assert.deepEqual(writes,['disabled','fresh']);
});

test('icons use only immutable same-site paths and join concurrent reads until settled',async()=>{
  const loads=[];
  const read=artworkRequests(async url=>{loads.push(url);return 'icon';});
  for(const path of ['https://other.invalid'+iconUrl,iconUrl+'&token=1','data:image/png;base64,xyz','/account/avatar',iconUrl+'#x']){
    assert.equal(await read(path),undefined);
    const saved=sanitizeDashboardRead(page,{owner:'one',groups:[{...group,apps:[{name:'Compass',iconUrl:path}]}]});
    assert.deepEqual(saved.groups[0].apps,[{name:'Compass',iconUrl:null}]);
  }
  const changed=iconUrl.replace('1111111111111111','2222222222222222');
  assert.deepEqual(await Promise.all([read(iconUrl),read(iconUrl),read(changed)]),['icon','icon','icon']);
  assert.deepEqual(loads,[iconUrl,changed]);
  await read(iconUrl);
  assert.equal(loads.length,3);
  let attempts=0;
  const retry=artworkRequests(async()=>{if(!attempts++)throw Error();return 'ok';});
  assert.equal(await retry(iconUrl),undefined);
  assert.equal(await retry(iconUrl),'ok');
});
