import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto';
import {Resolver} from 'node:dns/promises';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {Server} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {test} from 'node:test';
import {openRegistry} from './registry.mjs';

test('admin callback approval allows only the confirmed owner to obtain credentials and skips DNS',async t=>{
  const origin='https://id.example.test';
  const data=mkdtempSync(join(tmpdir(),'xcenter-callback-activation-'));
  const config=join(data,'config.json');
  const key=()=>randomBytes(32).toString('hex');
  const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});
  const profileKey=key();
  writeFileSync(config,JSON.stringify({profileKey,sampleKey:key(),storageKey:key(),subjectKey:key(),
    cookieKeys:[key()],clients:[],jwks:{keys:[{...jwk,kid:'local-fixture',alg:'RS256',use:'sig'}]}}),{mode:0o600});
  const settings={AUTHNJS_DATA_DIR:data,AUTHNJS_OIDC_CONFIG:config,AUTHNJS_ACCOUNT_ORIGIN:origin,
    AUTHNJS_WEB_ROOT:data,AUTHNJS_ADMIN_ACCOUNT_IDS:'admin'};
  const previous=new Map(Object.keys(settings).map(name=>[name,process.env[name]]));
  Object.assign(process.env,settings);
  const listen=Server.prototype.listen,resolve=Resolver.prototype.resolveTxt;
  let server,lookups=0;
  Server.prototype.listen=function(){server=this;return listen.call(this,0,'127.0.0.1');};
  Resolver.prototype.resolveTxt=async function(){lookups++;return [];};
  try{
    await import('./account-web.mjs');
    Server.prototype.listen=listen;
    if(!server.address())await once(server,'listening');
    const db=new DatabaseSync(join(data,'accounts.sqlite'));
    try{
      const now=Date.now();
      for(const [user,age] of [['admin',0],['owner',0],['other',0],['stale',900_000]]){
        if(user!=='stale'){
          db.prepare('INSERT INTO accounts VALUES(?,?,?)').run(user,user,0);
          db.prepare('INSERT INTO identity_profiles VALUES(?,?,?,?,?)').run(user,user,'Fixture','User','adult');
        }
        db.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)')
          .run(createHash('sha256').update(user+'-session').digest('hex'),user==='stale'?'owner':user,now-age,now+600_000);
      }
    }finally{db.close();}
    const registry=openRegistry(join(data,'apps.sqlite'),Buffer.from(profileKey,'hex'));
    const first=registry.submit('owner','Confidential','https://app.example.org/first');
    const second=registry.submit('owner','Public','https://app.example.org/second',undefined,true);
    registry.close();
    const send=(path,{user,method='GET',intent='account-consent',body,headers={}}={})=>
      fetch('http://127.0.0.1:'+server.address().port+path,{
        method,headers:{origin,'x-authnjs-request':intent,...(user?{cookie:'__Host-authnjs='+user+'-session'}:{}),...headers},
        ...(body?{body:JSON.stringify(body)}:{}),
      });
    // Exercise the real public dispatcher rather than only the file handler.
    const reset=options=>send('/account/files/secure/reset',{method:'POST',body:{},...options});
    assert.equal((await reset({})).status,401);
    assert.equal((await reset({user:'owner',headers:{origin:'https://other.example'}})).status,403);
    const result=await reset({user:'owner'});
    assert.equal(result.status,200);
    assert.equal((await result.json()).ok,true);
    await t.test('the account dispatcher rechecks private saved files without extending grants to apps',async()=>{
      const payload=Buffer.from('Saved while connected');
      const headers={'content-type':'application/json'};
      const created=await send('/account/files',{user:'owner',method:'POST',headers,
        body:{name:'Example.txt',content:payload.toString('base64')}});
      assert.equal(created.status,201);
      const {id}=await created.json();
      const path='/account/files/offline-leases';
      const renew=options=>send(path,{method:'POST',headers,body:{owner:'owner',ids:[id]},...options});
      assert.equal((await renew({})).status,401);
      assert.equal((await renew({user:'other'})).status,400);
      assert.equal((await renew({user:'owner',intent:'developer-portal'})).status,403);
      // A file saved for offline use has first had its descriptor checked.
      // This route must work before the directory has ever been listed.
      const descriptor=await send('/account/files/'+id+'?offlineDescriptor=2',{user:'owner'});
      assert.equal(descriptor.status,200);
      const entry=await descriptor.json();
      assert.equal(entry.sha256,createHash('sha256').update(payload).digest('hex'));
      const res=await renew({user:'owner'});
      assert.equal(res.status,200);
      assert.equal(res.headers.get('cache-control'),'no-store');
      const current=await res.json();
      assert.equal(current.owner,'owner');
      assert.ok(current.leaseExpiresAt>Date.now());
      assert.deepEqual(current.items,[{id,available:true,folder:null,storage:'file',size:payload.length,
        sha256:createHash('sha256').update(payload).digest('hex')}]);
      assert.notEqual((await send('/v1/files/offline-leases',{user:'owner',method:'POST',headers,
        body:{owner:'owner',ids:[id]}})).status,200);
    });
    await t.test('the signed-in dashboard exchanges isolated calendar tasks on the public dispatcher',async()=>{
      const path='/account/reminders';
      const operation='53540e5f-c336-4cea-bb9e-45c38b70428f';
      const body={action:'create',owner:'owner',operation,title:'Deliver prints',due:'20261227'};
      const save=(value,options)=>send(path,{method:'POST',user:'owner',headers:{'Content-Type':'application/json'},body:value,...options});
      assert.equal((await send(path)).status,401);
      assert.equal((await save(body,{intent:'developer-portal'})).status,403);
      assert.equal((await save(body,{user:'other'})).status,403);
      const response=await save(body);
      assert.equal(response.status,200);
      assert.equal(response.headers.get('cache-control'),'no-store');
      const created=await response.json(),[entry]=created.items;
      assert.equal(created.owner,'owner');
      assert.equal(entry.id,operation+'.ics');
      assert.equal(entry.title,body.title);
      assert.deepEqual(await (await save(body)).json(),created);
      const update={action:'update',id:entry.id,tag:entry.tag,completed:true};
      const current=await (await save(update)).json();
      assert.equal(current.items[0].completed,true);
      assert.equal((await save(update)).status,412);
      assert.deepEqual(await (await send(path,{user:'other'})).json(),{owner:'other',items:[]});
      assert.deepEqual(await (await send('/account/calendar',{user:'owner'})).json(),{owner:'owner',items:[]});
      const removed=await save({action:'delete',id:entry.id,tag:current.items[0].tag});
      assert.deepEqual(await removed.json(),{owner:'owner',items:[]});
    });
    for(const kind of ['calendar','contacts']){
      await t.test(kind+' records replay offline save receipts without duplication or stale replacement',async()=>{
        const path='/account/'+kind;
        const create={owner:'owner',operation:randomUUID(),action:'create',title:'Draft',
          ...kind==='calendar'?{start:'20261227',end:'20261228'}:{email:'demo@example.org'}};
        const save=(value,options)=>send(path,{method:'POST',user:'owner',headers:{'Content-Type':'application/json'},body:value,...options});
        const list=async body=>{
          const response=await save(body);
          assert.equal(response.status,200);
          assert.equal(response.headers.get('cache-control'),'no-store');
          const result=await response.json();
          assert.equal(result.owner,'owner');
          return result.items;
        };
        assert.equal((await save(create,{user:'other'})).status,403);
        assert.equal((await save({...create,operation:'not-an-id'})).status,422);
        const first=await list(create);
        const {id,tag}=first[0];
        assert.equal(first.length,1);
        assert.equal(id,create.operation+(kind==='calendar'?'.ics':'.vcf'));
        assert.deepEqual(await list(create),first);
        assert.equal((await save({...create,title:'Changed'})).status,412);
        const edit={owner:'owner',action:'update',id,tag,operation:randomUUID(),title:'Revised'};
        const current=await list(edit);
        assert.notEqual(current[0].tag,tag);
        assert.equal(current[0].title,'Revised');
        assert.equal((await save({...edit,operation:randomUUID()})).status,412);
        assert.deepEqual(await list(edit),current);
        assert.deepEqual(await list(create),current);
        const remove={owner:'owner',action:'delete',id,tag:current[0].tag,operation:randomUUID()};
        assert.deepEqual(await list(remove),[]);
        assert.deepEqual(await list(remove),[]);
        assert.deepEqual(await list(create),[]);
        assert.deepEqual(await list(edit),[]);
        const brief={...create,operation:randomUUID(),receiptOnly:true};
        assert.equal((await save({...brief,operation:undefined})).status,422);
        assert.equal((await save(brief,{user:'other'})).status,403);
        const ack={owner:'owner',operation:brief.operation};
        assert.deepEqual(await (await save(brief)).json(),ack);
        assert.deepEqual(await (await save(brief)).json(),ack);
        assert.equal((await save({...brief,title:'Overwrite'})).status,412);
        const created=(await (await send(path,{user:'owner'})).json()).items;
        assert.equal(created.length,1);
        assert.equal(created[0].title,create.title);
        assert.deepEqual(await list({...remove,operation:randomUUID(),id:created[0].id,tag:created[0].tag}),[]);
        assert.deepEqual(await (await send(path,{user:'other'})).json(),{owner:'other',items:[]});
      });
    }
    const approve=app=>send('/account/admin/apps',{user:'admin',method:'POST',
      body:{type:'callback',id:app.id,verified:true,callbacks:[app.callback]}});
    const claim=(app,user)=>send('/account/developer/apps/'+app.id+'/verify',{user,method:'POST',intent:'developer-portal'});
    assert.equal((await approve(first)).status,200);
    assert.equal((await claim(first,'other')).status,404);
    assert.equal((await claim(first,'stale')).status,403);
    const approved=await (await send('/account/developer/apps',{user:'owner',intent:'developer-portal'})).json();
    assert.equal(approved.apps.find(item=>item.id===first.id).callbackApproved,true);
    const confidential=await claim(first,'owner');
    assert.equal(confidential.status,201);
    const keys=await confidential.json();
    assert.match(keys.clientId,/^xid-/);
    assert.ok(keys.clientSecret);
    assert.equal((await claim(first,'owner')).status,404);
    assert.equal((await approve(second)).status,200);
    const publicClient=await claim(second,'owner');
    assert.equal(publicClient.status,201);
    assert.equal((await publicClient.json()).clientSecret,null);
    assert.equal(lookups,0);
    const preflight=await send('/v1/files',{method:'OPTIONS',headers:{origin:'https://client.example.org',
      'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});
    assert.equal(preflight.status,204);
    assert.match(preflight.headers.get('access-control-allow-headers'),/Authorization/);
    const files=await send('/v1/files');
    assert.equal(files.status,401);
    assert.equal(files.headers.get('access-control-allow-origin'),'*');
    assert.equal((await send('/public/profiles/missing')).headers.get('access-control-allow-origin'),'*');
  }finally{
    Server.prototype.listen=listen;
    Resolver.prototype.resolveTxt=resolve;
    if(server)await new Promise(resolve=>server.close(resolve));
    for(const [name,value] of previous){
      if(value===undefined)delete process.env[name];
      else process.env[name]=value;
    }
    rmSync(data,{recursive:true,force:true});
  }
});
