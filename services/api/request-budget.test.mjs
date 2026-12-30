// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {createAccounts} from './accounts.mjs';
import {minuteBudget,requestAddress} from './request-budget.mjs';

test('request sources accept one valid replacement from a configured peer only',()=>{
  const req=(remoteAddress,value)=>({socket:{remoteAddress},headers:{'x-forwarded-for':value}});
  const direct=requestAddress();
  const proxy=requestAddress('192.0.2.1');
  assert.equal(direct(req('192.0.2.1','192.0.2.7')),'192.0.2.1');
  assert.equal(proxy(req('::ffff:192.0.2.1','192.0.2.7')),'192.0.2.7');
  assert.equal(proxy(req('192.0.2.4','192.0.2.7')),'192.0.2.4');
  assert.equal(proxy(req('192.0.2.1','2001:0db8::1')),proxy(req('192.0.2.1','2001:db8::1')));
  for(const value of ['192.0.2.7, 192.0.2.8','unknown','::1%test',undefined,['192.0.2.7']]){
    assert.equal(proxy(req('192.0.2.1',value)),'192.0.2.1');
  }
  assert.equal(direct(req(undefined,'192.0.2.7')),'unavailable');
  assert.throws(()=>requestAddress('*'),/single proxy/);
});

test('one busy peer does not consume other clients’ quotas, counters and sources remain bounded',()=>{
  let t=1000;
  const admit=minuteBudget({perSource:2,sources:2,total:3,now:()=>t});
  assert.equal(admit('a'),true);
  assert.equal(admit('b'),true);
  assert.equal(admit('c'),false);
  assert.equal(admit('a'),true);
  assert.equal(admit('a'),false);
  assert.equal(admit('b'),false);
  t+=59999;
  assert.equal(admit('c'),false);
  t++;
  assert.equal(admit('c'),true);
  assert.equal(admit('c'),true);
  assert.equal(admit('c'),false);
  assert.equal(admit('b'),true);
});

test('account service admission is separate for different trusted client addresses',async()=>{
  const origin='https://id.example.invalid';
  const work=mkdtempSync(join(tmpdir(),'xid-budget-'));
  const accounts=createAccounts({database:join(work,'test.sqlite'),origin,profileKey:Buffer.alloc(32,61),
    sourceAddress:requestAddress('127.0.0.1')});
  const db=new DatabaseSync(join(work,'test.sqlite'));
  db.exec("INSERT INTO accounts VALUES('owner','Member',0); INSERT INTO identity_profiles VALUES('owner','fixture','User','Name','adult')");
  db.close();
  const server=createServer((req,res)=>void accounts.handle(req,res,req.url)).listen(0,'127.0.0.1');
  await once(server,'listening');
  async function send(peer){
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/account/login/username',{
      method:'POST',headers:{origin,'content-type':'application/json','x-forwarded-for':peer},
      body:JSON.stringify({username:'fixture'})
    });
    await res.arrayBuffer();
    return res.status;
  }
  try{
    for(let i=0;i<120;i++)assert.equal(await send('192.0.2.10'),200);
    assert.equal(await send('192.0.2.10'),429);
    assert.equal(await send('192.0.2.11'),200);
  }finally{server.close();rmSync(work,{recursive:true,force:true});}
});
