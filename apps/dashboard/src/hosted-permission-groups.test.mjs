// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groupHostedPermissions,hostedChange,hostedHint,hostedLabel} from './hosted-permission-groups.ts';
import {permissionLabels,permissionLabel} from './linked-permissions.ts';
import {setAccountLanguage} from './account-locale.ts';

test('item rows use the ordinary app groups with distinct read and write operations',()=>{
  const base={source:'source',destination:'reader',sourceName:'Camera',destinationName:'Collector',sourceIcon:'c',destinationIcon:'a'};
  const data={...base,collection:'activity',label:'Activity'};
  const read={...base,collection:'@tracked_read',tracked:'tracked_read',enabled:true};
  const write={...base,collection:'@tracked_write',tracked:'tracked_write',enabled:false,unsecure:true};
  const rows=[data,read,write];
  for(const [client,direction,name,icon] of [['reader','destination','Camera','c'],['source','source','Collector','a']]){
    const groups=groupHostedPermissions(rows,client,direction);
    assert.equal(groups.length,1);assert.equal(groups[0].name,name);assert.equal(groups[0].icon,icon);
    assert.deepEqual(groups[0].permissions,rows);
  }
  assert.equal(groupHostedPermissions(rows,'unrelated','source').length,0);
  assert.equal(hostedChange(data,true).collection,'activity');
  assert.equal(hostedChange(read,false).collection,undefined);
  assert.deepEqual(hostedChange(write,true),{source:'source',destination:'reader',enabled:true,tracked:'tracked_write',confirmed:true,confirmUnsecure:true});
  assert.match(hostedHint({...read,global:true}),/Account-wide/);
  assert.match(hostedHint({...write,blocked:'readFirst'}),/reading/);
  assert.equal(hostedLabel(data),'Activity');
  for(const lang of ['it','fr','de','pt','es']){
    setAccountLanguage(lang);
    try{
      assert.notEqual(hostedLabel(read),'Read tracked items');
      assert.notEqual(permissionLabel('tracked_write'),permissionLabels.tracked_write);
    }finally{setAccountLanguage('en');}
  }
});

test('each provider library, item and internet account scope has a matching dashboard label',()=>{
  for(const file of ['libraries','tracked-items','dav-accounts']){
    const source=readFileSync(new URL('../../../services/api/'+file+'.mjs',import.meta.url),'utf8');
    const entries=[...source.matchAll(/^  ((?:manage_|tracked_|contacts_|calendars_)\w+):\['([^']+)'/gm)];
    assert.ok(entries.length>0);
    for(const [,key,title] of entries)assert.equal(permissionLabels[key],title,key);
  }
});
