import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markChangedCopies,markStaleCopies,onCopiesRefreshed,refreshStaleCopies} from './offline-copy-refresh.ts';

const folder='12345678-1234-4234-8234-123456789012';
const copy=(id,sha256,extra={})=>({id,folder,sha256,storage:'file',...extra});

test('kept files that changed on the server are downloaded again, once',async()=>{
  const kept=[copy('same','a'),copy('changed','b'),copy('music','c',{storage:undefined}),copy('previewed','d',{rendered:true}),
    {...copy('elsewhere','e'),folder:null}];
  markChangedCopies('o',{folder,files:[{id:'same',sha256:'a'},{id:'changed',sha256:'B'},{id:'music',sha256:'C'},
    {id:'previewed',sha256:'D'},{id:'elsewhere',sha256:'E'}]},kept);
  const fetched=[],heard=[];
  const stop=onCopiesRefreshed(owner=>heard.push(owner));
  assert.equal(await refreshStaleCopies('o',async()=>kept,async item=>fetched.push(item.id),()=>true),2);
  stop();
  // File copies with a saved preview are plain downloads too; music is not.
  assert.deepEqual(fetched.sort(),['changed','previewed']);
  assert.deepEqual(heard,['o']);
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

test('a copy that keeps failing is given up after three syncs; a busy device defers it',async()=>{
  markStaleCopies('q',['z']);
  await refreshStaleCopies('q',async()=>[copy('z','a')],async()=>{throw new Error('not called');},()=>true,()=>true);
  let attempts=0;
  for(let sync=0;sync<5;sync++)await refreshStaleCopies('q',async()=>[copy('z','a')],async()=>{attempts++;throw new Error('quota');},()=>true);
  assert.equal(attempts,3);
});

test('fresh online saves wake only their own copy worker and never lose a newer digest',async()=>{
  const {watchChangedCopies}=await import('./offline-copy-refresh.ts');
  const owner='immediate',kept=[copy('same-file','a')];
  let other=0,refreshes=0;
  const mark=sha256=>markChangedCopies(owner,{folder,files:[{id:'same-file',sha256}]},kept);
  const completed=Promise.withResolvers();
  const offOther=watchChangedCopies('other',async()=>{other++;});
  const off=watchChangedCopies(owner,async()=>{
    await refreshStaleCopies(owner,async()=>kept,async()=>{
      refreshes++;
      if(refreshes===1){
        mark('c');
        await new Promise(resolve=>setTimeout(resolve,115));
        kept[0].sha256='b';
      }else completed.resolve();
    },()=>true);
  });
  const timer=setTimeout(()=>completed.reject(Error('Missed a saved copy refresh.')),1800);
  try{
    mark('b');mark('b');
    await completed.promise;
    assert.equal(refreshes,2);
    assert.equal(other,0);
    mark('d');
  }finally{clearTimeout(timer);off();offOther();}
  await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal(refreshes,2);
});

test('stale requests recheck the catalog and owner before downloading',async()=>{
  const kept=[copy('x','a')];
  const mark=()=>markChangedCopies('refreshed',{folder,files:[{id:'x',sha256:'b'}]},kept);
  mark();
  let called=0;
  assert.equal(await refreshStaleCopies('refreshed',async()=>kept,async()=>called++,()=>false),0);
  assert.equal(await refreshStaleCopies('refreshed',async()=>[copy('x','b')],async()=>called++,()=>true),0);
  assert.equal(called,0);
});
