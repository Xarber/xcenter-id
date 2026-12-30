// SPDX-License-Identifier: AGPL-3.0-only
// Only the fixture session and wrapped API messages traverse the test pipe.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {protectedVaultRoute} from '../../../services/api/protected-vault-route.mjs';

// The host JVM does not ship Android's JsonReader. In that fixture send
// already decoded scalar values. Real Android uses the platform's parser.
function typed(value){
  if(value===null)return ['null'];
  if(Array.isArray(value))return ['list',value.length,...value.flatMap(typed)];
  if(typeof value==='object')return ['object',Object.keys(value).length,
    ...Object.entries(value).flatMap(([key,part])=>[key,...typed(part)])];
  if(typeof value==='string')return ['text',Buffer.from(value).toString('base64url')||'-'];
  return [typeof value,String(value)];
}

export async function exerciseHost({service,issuer,owner,next,send,platform}){
  const account=createHash('sha256').update(JSON.stringify(['vault-account-v1',owner])).digest('base64url');
  const route=protectedVaultRoute({vault:service,trusted:true,accounts:{
    current:req=>['a','b','c'].includes(req.headers.authorization)?{owner,hash:'test-'+req.headers.authorization}:null,
    username:key=>key===owner?'demo':null,allowsMutation:req=>req.headers.origin===issuer,recentlyConfirmed:()=>true
  }});
  const server=createServer((req,res)=>void route(req,res,new URL(req.url,issuer))).listen(0,'127.0.0.1');
  await once(server,'listening');
  const count=new Map();
  try{
    send('host',issuer,account);
    for(let i=0;i<125;i++){
      const label=await next();
      if(label==='locked'){
        assert.equal(count.get('initialize'),1);
        assert.equal(count.get('object'),3);
        assert.equal(count.get('remove-document'),1);
        assert.equal(count.get('read-object'),7);
        assert.equal(count.get('recover-device'),1);
        assert.equal(count.get('approve'),2);
        assert.equal(count.get('decline'),1);
        assert.equal(count.get('revoke-device'),1);
        assert.equal(count.get('claim'),2);
        assert.equal(service.devices(owner).length,1);
        return;
      }
      const action=await next();
      assert.ok(['a','b','c'].includes(label)&&/^[a-z-]+$/.test(action));
      count.set(action,(count.get(action)??0)+1);
      const bytes=Buffer.from(await next(),'base64url');
      assert.ok(bytes.length<(action==='object'?134*1024:8192)&&!bytes.includes('synthetic-file.bin')&&!/"(?:recoveryKey|secret|privateKey|passphrase|deviceEnvelope|code)"\s*:/i.test(bytes.toString()));
      const result=await fetch('http://127.0.0.1:'+server.address().port+'/account/protected-vault/'+action,{
        headers:{authorization:label,origin:issuer,'x-xid-vault-account':account,
          'x-authnjs-request':'account-consent','content-type':'application/json'},
        method:'POST',body:bytes,redirect:'error'
      });
      const value=await result.bytes();
      if(result.status===404&&action==='receive-device'){send('pending');continue;}
      assert.ok(result.ok,'Trusted host '+action+' failed ('+result.status+')');
      if(['initialize','recover-device'].includes(action))send('lost');
      else if(platform==='android')send(...typed(JSON.parse(Buffer.from(value).toString())));
      else send(Buffer.from(value).toString('base64url'));
    }
    throw Error('Trusted host exceeded the test request budget');
  }finally{
    await new Promise(resolve=>server.close(resolve));
  }
}
