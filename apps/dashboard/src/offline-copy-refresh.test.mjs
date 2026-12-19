import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markChangedCopies,markStaleCopies,refreshStaleCopies} from './offline-copy-refresh.ts';

const folder='12345678-1234-4234-8234-123456789012';
const copy=(id,sha256,extra={})=>({id,folder,sha256,storage:'file',...extra});

test('kept files that changed on the server are downloaded again, once',async()=>{
  const kept=[copy('same','a'),copy('changed','b'),copy('music','c',{storage:undefined}),copy('rendered','d',{rendered:true}),
    {...copy('elsewhere','e'),folder:null}];
  markChangedCopies('o',{folder,files:[{id:'same',sha256:'a'},{id:'changed',sha256:'B'},{id:'music',sha256:'C'},
    {id:'rendered',sha256:'D'},{id:'elsewhere',sha256:'E'}]},kept);
  const fetched=[];
  assert.equal(await refreshStaleCopies('o',async()=>kept,async item=>fetched.push(item.id),()=>true),1);
  assert.deepEqual(fetched,['changed']);
  assert.equal(await refreshStaleCopies('o',async()=>kept,async item=>fetched.push(item.id),()=>true),0);
});

test('a failed download is retried on the next sync; other accounts are left alone',async()=>{
  markStaleCopies('o',['x']);
  markStaleCopies('p',['y']);
  let attempts=0;
  await refreshStaleCopies('o',async()=>[copy('x','a')],async()=>{attempts++;throw new Error('busy');},()=>true);
  const fetched=[];
  await refreshStaleCopies('o',async()=>[copy('x','a')],async item=>fetched.push(item.id),()=>true);
  assert.equal(attempts,1);
  assert.deepEqual(fetched,['x']);
  // A copy the user removed meanwhile is simply forgotten.
  assert.equal(await refreshStaleCopies('p',async()=>[],async()=>{throw new Error('not called');},()=>true),0);
  assert.equal(await refreshStaleCopies('p',async()=>[copy('y','a')],async()=>{throw new Error('not called');},()=>true),0);
});
