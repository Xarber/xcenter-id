import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enqueue,flush} from './pending-uploads.ts';

function fixture(){
  const data=new Map();
  return {data,id:()=>String(data.size),get:async k=>structuredClone(data.get(k)),
    put:async(k,v)=>data.set(k,structuredClone(v)),remove:async k=>data.delete(k)};
}
test('interruption resumes the same reservation at server offset and concurrent drains commit once',async()=>{
  const storage=fixture();
  const bytes=Buffer.alloc(524301,9);
  await enqueue('account',storage,'target',[{name:'item.txt',size:bytes.length,read:async(i,n)=>bytes.subarray(i,i+n).toString('base64')}]);
  let received=0,reserved=0,commits=0,interrupt=true;
  const request=async(path,data,method)=>{
    if(method==='GET')return {size:bytes.length,received,chunkSize:524288};
    assert.equal(data.queuedOwner,'account');
    if(path==='files/uploads'){
      reserved++;
      assert.equal(data.folder,'target');
      return {id:'upload',chunkSize:524288};
    }
    assert.equal(path,'files/uploads/upload');
    if(method==='PUT'){
      assert.equal(data.position,received);
      received+=Buffer.from(data.content,'base64').length;
      if(interrupt){interrupt=false;throw new Error('offline');}
    }else commits++;
  };
  assert.equal((await flush('account',storage,request)).failed,1);
  await Promise.all([flush('account',storage,request),flush('account',storage,request)]);
  assert.deepEqual([reserved,received,commits],[1,bytes.length,1]);
  assert.equal(storage.data.size,1);
});
test('failed persistence is reported and the source is released',async()=>{
  let released=false;
  await assert.rejects(enqueue('account',{...fixture(),put:async()=>{}},null,[
    {size:1,name:'file',read:async()=>'YQ==',dispose:()=>released=true}
  ]),/Could not save/);
  assert.equal(released,true);
});
