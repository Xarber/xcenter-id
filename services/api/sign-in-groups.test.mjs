// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes,createHash} from 'node:crypto';
import {DatabaseSync} from './fixtures/database.mjs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openRegistry} from './registry.mjs';
import {createAccounts} from './accounts.mjs';
import {createIdentityProvider} from './oidc.mjs';
import {groupSettings} from './shared-sign-in.mjs';
import {readJson} from './request-json.mjs';

const origin='https://id.example.test',callback='https://app.example.test/return';
const nonce=()=>randomBytes(32).toString('base64url');
const hash=(raw,format='hex')=>createHash('sha256').update(raw).digest(format);

test('one verified owner, non-overlapping groups, stale edits, restrictions and transfers',t=>{
  const dir=mkdtempSync(join(tmpdir(),'issuer-registry-'));
  const path=join(dir,'apps.sqlite');
  const registry=openRegistry(path,randomBytes(32));
  const db=new DatabaseSync(path);
  t.after(()=>{registry.close();db.close();rmSync(dir,{recursive:true,force:true});});
  function add(owner,local=false){
    const row=registry.submit(owner,nonce(),local?'http://127.0.0.1:8080/return':callback,undefined,false,undefined,local);
    registry.approve(row.id,row.id);
    return row.id;
  }
  const a=add('one'),b=add('one'),c=add('two'),d=add('one',true);
  const api=registry.signInGroups;
  const save={action:'save',name:'Outdoor tools',apps:[a,b]};
  assert.equal(api.change('one',save),null);
  for(const owner of ['one','two'])registry.verifyDeveloper(owner,true,'Developer');
  for(const apps of [[c],[a,a],[d],[null],['unknown']])assert.equal(api.change('one',{...save,apps}),null);
  const [first]=api.change('one',save).groups;
  assert.notEqual(db.prepare('SELECT label FROM signin_groups').get().label,first.name);
  assert.equal(api.change('two',{action:'delete',...first}),null);
  assert.equal(api.change('one',{...save,name:'Something else',apps:[b]}),null);
  assert.equal(api.change('one',{...save,...first,version:'stale'}),null);
  assert.equal(api.group(a,'user').apps.length,2);
  registry.saveAccess('one',b,{action:'settings',private:true,requests:false});
  assert.equal(api.group(b,'user'),null);
  assert.equal(api.group(a,'user').apps.length,1);
  registry.saveAccess('one',b,{action:'approve',account:'user'});
  const permitted=api.group(a,'user');
  assert.equal(permitted.apps.length,2);
  registry.saveAccess('one',b,{action:'remove',account:'user'});
  registry.saveAccess('one',b,{action:'approve',account:'user'});
  assert.notEqual(api.group(a,'user').version,permitted.version);
  registry.verifyDeveloper('one',false);
  assert.equal(api.group(a,'user'),null);
  registry.verifyDeveloper('one',true);
  assert.notEqual(api.group(a,'user').version,first.version);
  db.prepare('UPDATE clients SET developer=? WHERE id=?').run('two',b);
  assert.equal(api.group(b,'two'),null);
  registry.moderate('one',a,'restrict');
  registry.moderate('one',a,'restore');
  assert.equal(api.group(a,'user'),null);
  const [group]=api.portal('one').groups;
  assert.deepEqual(group.apps,[]);
  assert.deepEqual(api.change('one',{...group,action:'delete'}).groups,[]);
});

test('hosted account choices are browser, grant, account and group bound',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'group-issuer-')),database=join(dir,'sessions.sqlite');
  const profileKey=randomBytes(32);
  const accounts=createAccounts({origin,profileKey,database});
  const db=new DatabaseSync(database),registry=openRegistry(':memory:',profileKey);
  const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});
  const provider=createIdentityProvider({issuer:origin,database:':memory:',accounts,registry,configuration:{
    storageKey:randomBytes(32).toString('hex'),subjectKey:randomBytes(32).toString('hex'),cookieKeys:[nonce()],
    clients:[],jwks:{keys:[{...jwk,kid:'group-fixture',alg:'RS256',use:'sig'}]},
  }});
  const jar=new Map();
  const since=Date.now()-60_000;
  function account(owner,name,surname){
    const token=nonce();
    db.prepare('INSERT INTO accounts VALUES(?,?,?)').run(owner,name,since);
    db.prepare("INSERT INTO identity_profiles VALUES(?,?,?,?,'adult')").run(owner,owner,name,surname);
    db.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(hash(token),owner,since,since+600_000);
    return token;
  }
  const alex=account('alex','Alex','Rivera'),sam=account('sam','Sam','Taylor');
  account('studio','Example','Studio');
  jar.set('__Host-authnjs',alex);
  jar.set('__Host-authnjs-switcher',sam);
  const server=createServer((req,res)=>{
    const path=new URL(req.url,origin).pathname;
    if(path==='/account/sign-in-apply')return void provider.applyAccount(req,res);
    if(path==='/account/sign-in-preview')return void provider.overview(req,res,new URL(req.url,origin));
    if(path.startsWith('/interaction/'))return void provider.interaction(req,res,path).catch(e=>{res.writeHead(500).end(String(e));});
    if(path.startsWith('/account/'))return void groupSettings({req,res,accounts,registry,readJson,developer:path.includes('/developer/')});
    void provider.oidc(req,res);
  }).listen(0,'127.0.0.1');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();registry.close();rmSync(dir,{recursive:true,force:true});});
  await once(server,'listening');
  async function send(path,form,headers={},browser=true){
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    const response=await fetch('http://127.0.0.1:'+server.address().port+url.pathname+url.search,{
      redirect:'manual',method:form?'POST':'GET',body:form&&(typeof form==='string'?form:new URLSearchParams(form)),
      headers:{'x-forwarded-host':'id.example.test','x-forwarded-proto':'https',
        ...(browser?{cookie:[...jar].map(pair=>pair.join('=')).join('; '),origin}:{}),...headers},
    });
    if(browser)for(const cookie of response.headers.getSetCookie()){
      const [key,value]=cookie.split(';',1)[0].split('=');
      if(value)jar.set(key,value);else jar.delete(key);
    }
    const body=await response.text();
    return {path:url.pathname+url.search,status:response.status,body,next:response.headers.get('location'),headers:response.headers};
  }
  async function follow(result){
    for(let i=0;i<12;i++){
      if(result.status===303&&!result.next.startsWith(callback))result=await send(result.next);
      else if(result.body.includes('session/end/confirm')){
        result=await send('/session/end/confirm',{xsrf:result.body.match(/name="xsrf" value="([^"]+)"/)[1],logout:'yes'});
      }else return result;
    }
    assert.fail('Unexpected authorization loop');
  }
  async function app(name){
    const row=registry.submit('studio',name,callback,undefined,true);
    const {clientId}=await provider.provision(row);
    registry.approve(row.id,clientId);
    return {id:row.id,clientId};
  }
  const [maps,vr,game,stats,solo]=await Promise.all(['X-Center Maps','X-Center VRLink','Beat Sync','Scoreboard','Solo'].map(app));
  registry.verifyDeveloper('studio',true,'Example Studio');
  const create=(name,...apps)=>registry.signInGroups.change('studio',{action:'save',name,apps:apps.map(a=>a.id)});
  const [x,y]=create('X-Center',maps,vr).groups.concat(create('Arcade',game,stats).groups.slice(1));
  assert.equal((await send('/account/developer/sign-in-groups')).status,200);
  assert.deepEqual(JSON.parse((await send('/account/sign-in-groups')).body).groups,[]);
  const verifier=nonce();
  const start=(app,extra={})=>send('/auth?'+new URLSearchParams({client_id:app.clientId,redirect_uri:callback,
    response_type:'code',scope:'openid profile offline_access',prompt:'consent',state:nonce(),nonce:nonce(),
    code_challenge:hash(verifier,'base64url'),code_challenge_method:'S256',...extra})).then(follow);
  const use=page=>send(page.path+'?group=use',{choice:page.body.match(/name="choice" value="([^"]+)"/)[1]}).then(follow);
  let reference,binding;
  const preview=(app,ref=reference,headers={})=>send('/account/sign-in-preview',
    JSON.stringify({client_id:app.clientId,reference:ref}),{'content-type':'application/json',...headers},false)
    .then(res=>JSON.parse(res.body));
  const card=(app,parent='https://app.example.test',site='same-site')=>send('/account/sign-in-preview?'+
    new URLSearchParams({client_id:app.clientId,origin:parent}),null,{'sec-fetch-dest':'iframe','sec-fetch-site':site});
  async function grant(page,app,remember=false){
    const proof=page.body.match(/name="group_review" value="([^"]+)"/)?.[1];
    const end=await follow(await send(page.path,{group_review:proof,action:'approve',permission:'offline_access'}));
    assert.equal(end.status,303,end.body.slice(-280));
    const code=new URL(end.next).searchParams.get('code');
    assert.ok(code);
    const result=await send('/token',{code,client_id:app.clientId,redirect_uri:callback,
      grant_type:'authorization_code',code_verifier:verifier},{},false);
    assert.equal(result.status,200,result.body.slice(0,40));
    if(remember){
      reference=hash(['xcenter-id-overview-v1',origin,code,verifier].join('\n'));
      assert.equal(JSON.parse(result.body).xcenter_account_hint,reference);
      binding=hash(['xcenter-id-installation-v1',origin,code,verifier].join('\n'));
      assert.equal(JSON.parse(result.body).xcenter_device_binding,binding);
    }else assert.equal(JSON.parse(result.body).xcenter_account_hint,undefined);
    const profile=await send('/me',null,{authorization:'Bearer '+JSON.parse(result.body).access_token},false);
    assert.equal(profile.status,200);
    return JSON.parse(profile.body);
  }
  assert.deepEqual(await preview(maps,hash('missing')),{});
  assert.equal((await card(maps)).status,204);
  const first=await start(vr,{xid_preview:'1'});
  assert.match(first.body,/Link X-Center VRLink/);
  assert.match(first.body,/X-Center Maps/);
  assert.equal((await grant(first,vr,true)).xcenter_sign_in_group,'X-Center');
  const fresh=await preview(maps);
  assert.deepEqual(Object.keys(fresh).sort(),['choice','group','linked','username']);
  assert.equal(fresh.linked,false);
  assert.equal(fresh.username,'alex');
  assert.equal(fresh.group,'X-Center');
  assert.match(fresh.choice,/^[\w-]{43}$/);
  assert.deepEqual(await preview(game),{});
  assert.deepEqual(await preview(solo),{});
  assert.deepEqual(await preview(maps,reference,{origin:'https://app.example.test'}),{});
  assert.deepEqual(await preview(maps,reference,{'sec-fetch-site':'cross-site'}),{});
  const frame=await card(maps);
  assert.match(frame.body,/Are you @alex/);
  assert.match(frame.body,/>Link app</);
  assert.match(frame.headers.get('content-security-policy'),/frame-ancestors https:\/\/app\.example\.test;/);
  assert.match(frame.headers.get('cache-control'),/no-store/);
  assert.equal((await card(maps,'https://other.example.test')).status,204);
  assert.equal((await card(maps,'https://app.example.test','cross-site')).status,204);
  assert.equal((await card(maps,'https://app.example.test/path')).status,204);
  assert.equal((await card(game)).status,204);
  const reviewNew=await start(maps,{xid_choice:fresh.choice});
  assert.match(reviewNew.body,/Link X-Center Maps/);
  assert.doesNotMatch(reviewNew.body,/Are you @/);
  assert.equal(accounts.linkedGrant('alex',maps.clientId),undefined);
  assert.match((await start(maps,{xid_choice:fresh.choice})).body,/Are you @alex/);
  assert.match((await start(maps,{xid_choice:'switch'})).body,/Choose your account/);
  const canceled=await start(maps);
  assert.match(canceled.body,/Are you @alex/);
  assert.match(canceled.body,/>Link app</);
  assert.doesNotMatch(canceled.body,/>Use this account</);
  const cancel=await follow(await send(canceled.path+'?cancel=1',{action:'deny'}));
  assert.equal(new URL(cancel.next).searchParams.get('error'),'access_denied');
  assert.equal(accounts.linkedGrant('alex',maps.clientId),undefined);
  const next=await start(maps);
  assert.match(next.body,/Are you @alex/);
  assert.doesNotMatch(next.body,/Beat Sync|Scoreboard|@sam/);
  assert.equal(accounts.linkedGrant('alex',maps.clientId),undefined);
  const review=await use(next);
  assert.match(review.body,/Link X-Center Maps/);
  assert.equal(accounts.linkedGrant('alex',maps.clientId),undefined);
  const nativeReview=await start(maps,{xid_choice:(await preview(maps)).choice,xid_preview:'1'});
  const vrReference=reference,vrBinding=binding;
  assert.equal((await grant(nativeReview,maps,true)).preferred_username,'alex');
  const linked=accounts.linkedGrant('alex',maps.clientId);
  const confirm=await preview(maps,vrReference);
  assert.equal(confirm.username,'alex');
  assert.equal(confirm.linked,true);
  assert.match((await start(maps)).body,/>Use this account</);
  const apply=(item,fields={},headers={})=>send('/account/sign-in-apply',JSON.stringify({
    client_id:maps.clientId,redirect_uri:callback,response_type:'code',scope:'openid profile offline_access',
    choice:item.choice,receipt:item.receipt,binding,nonce:nonce(),state:nonce(),
    code_challenge:hash(verifier,'base64url'),code_challenge_method:'S256',...fields
  }),{'content-type':'application/json',...headers},false);
  const redeem=body=>send('/token',{code:JSON.parse(body).code,client_id:maps.clientId,redirect_uri:callback,
    grant_type:'authorization_code',code_verifier:verifier},{},false);
  const returned=await apply(confirm);
  assert.equal(returned.status,200,returned.body);
  const exchanged=await redeem(returned.body);
  assert.equal(exchanged.status,200,JSON.parse(exchanged.body).error_description);
  assert.ok(JSON.parse(exchanged.body).access_token);
  assert.ok(JSON.parse(exchanged.body).refresh_token);
  assert.equal(accounts.linkedGrant('alex',maps.clientId),linked);
  const renewed=await send('/token',{grant_type:'refresh_token',client_id:maps.clientId,
    refresh_token:JSON.parse(exchanged.body).refresh_token},{},false);
  assert.equal(renewed.status,200);
  assert.ok(JSON.parse(renewed.body).refresh_token);
  const own=await send('/me',null,{authorization:'Bearer '+JSON.parse(renewed.body).access_token},false);
  assert.equal(own.status,200);
  assert.equal(JSON.parse(own.body).preferred_username,'alex');
  // A -> B -> A. B's newer group choice must not erase A's private proof.
  const backToFirst=await apply(await preview(vr),{client_id:vr.clientId,binding:vrBinding});
  assert.equal(backToFirst.status,200);
  const initialClient=await send('/token',{code:JSON.parse(backToFirst.body).code,client_id:vr.clientId,
    redirect_uri:callback,grant_type:'authorization_code',code_verifier:verifier},{},false);
  assert.equal(initialClient.status,200);
  const separate=await send('/me',null,{authorization:'Bearer '+JSON.parse(initialClient.body).access_token},false);
  assert.equal(separate.status,200);
  assert.notEqual(JSON.parse(own.body).sub,JSON.parse(separate.body).sub);
  assert.equal((await apply(confirm)).status,409);
  assert.equal((await apply(await preview(maps),{receipt:nonce()})).status,409);
  assert.equal((await apply(await preview(maps),{nonce:'short'})).status,409);
  assert.equal((await apply(await preview(maps),{code_challenge_method:'plain'})).status,409);
  assert.equal((await apply(await preview(maps),{binding:vrBinding})).status,409);
  assert.equal((await apply(await preview(maps),{binding:undefined})).status,409);
  assert.equal((await apply(await preview(maps),{client_id:game.clientId})).status,409);
  assert.equal((await apply(await preview(maps),{scope:'openid profile offline_access friends'})).status,409);
  assert.equal((await apply(await preview(maps),{scope:'openid profile account_manage'})).status,409);
  const withdrawn=await preview(maps);
  const pendingExchange=await apply(await preview(maps));
  assert.equal(pendingExchange.status,200);
  assert.ok(withdrawn.receipt);
  assert.equal((await apply(await preview(maps),{redirect_uri:'https://other.example.test/return'})).status,409);
  const webFrame=await card(maps);
  assert.match(webFrame.body,/>Use this account</);
  const web=JSON.parse(webFrame.body.match(/use'\?(\{"choice":[^}]+\})/)[1]);
  assert.equal((await apply(web,{binding:undefined},{origin:'https://other.example.test'})).status,409);
  const webReturn=await apply(web,{binding:undefined},{origin:'https://app.example.test'});
  assert.equal(webReturn.status,200);
  assert.equal((await redeem(webReturn.body)).status,200);
  const extra=await start(maps,{xid_choice:(await preview(maps)).choice,scope:'openid profile offline_access friends'});
  assert.match(extra.body,/already linked/);
  assert.doesNotMatch(extra.body,/Are you @/);
  const repeat=await use(await start(maps));
  assert.match(repeat.body,/already linked/);
  await grant(repeat,maps);
  assert.equal(accounts.linkedGrant('alex',maps.clientId),linked);
  assert.equal((await apply(withdrawn)).status,409);
  assert.equal((await redeem(pendingExchange.body)).status,400);
  const neutral=await start(game);
  assert.match(neutral.body,/Choose your account/);
  assert.doesNotMatch(neutral.body,/Are you @/);
  assert.match(neutral.body,/Cancel/);
  assert.doesNotMatch(neutral.body,/>Back</);
  const other=await follow(await send(neutral.path,{slot:'1'}));
  assert.equal((await grant(other,game)).preferred_username,'sam');
  assert.match((await start(stats)).body,/Are you @sam/);
  assert.match((await start(vr)).body,/Are you @alex/);
  assert.doesNotMatch((await start(solo)).body,/Are you @/);
  const opt=(id,enabled,requestOrigin=origin)=>send('/account/sign-in-groups',JSON.stringify({id,enabled}),
    {'content-type':'application/json','x-authnjs-request':'account-consent',origin:requestOrigin});
  const stale=await start(stats);
  const selectedGroups=JSON.parse((await send('/account/sign-in-groups')).body);
  assert.equal(selectedGroups.owner,'sam');
  assert.equal(selectedGroups.groups.find(g=>g.id===y.id).enabled,true);
  assert.equal((await send('/account/sign-in-groups',JSON.stringify({id:y.id,enabled:false,owner:'alex'}),
    {'content-type':'application/json','x-authnjs-request':'account-consent',origin})).status,403);
  assert.equal(accounts.signInGroups.enabled('sam',y.id),true);
  assert.equal((await opt(x.id,false)).status,404);
  assert.equal((await opt(y.id,false,'https://other.example.test')).status,403);
  const disabled=await opt(y.id,false);
  assert.equal(disabled.status,200);
  assert.deepEqual(JSON.parse(disabled.body),{owner:'sam',groups:selectedGroups.groups.map(g=>g.id===y.id?{...g,enabled:false}:g)});
  assert.equal((await use(stale)).status,400);
  assert.doesNotMatch((await start(stats)).body,/Are you @/);
  assert.match((await start(vr)).body,/Are you @alex/);
  assert.equal((await opt(y.id,true)).status,200);
  assert.doesNotMatch((await start(stats)).body,/Are you @/);
  const back=await use(await start(vr));
  assert.match(back.body,/@alex/);
  assert.doesNotMatch(back.body,/@sam/);
  const beforeDisable=await apply(await preview(maps));
  assert.equal(beforeDisable.status,200);
  assert.equal((await opt(x.id,false)).status,200);
  assert.equal((await redeem(beforeDisable.body)).status,400);
  assert.deepEqual(await preview(maps),{});
  assert.equal((await send(back.path,{action:'approve',group_review:back.body.match(/name="group_review" value="([^"]+)"/)[1]})).status,409);
  assert.equal(accounts.linkedGrant('alex',maps.clientId),linked);
  assert.equal((await opt(x.id,true)).status,200);
  assert.deepEqual(await preview(maps),{});
  assert.doesNotMatch((await start(maps)).body,/Are you @/);
  await grant(await start(maps),maps);
  assert.match((await start(vr)).body,/Are you @alex/);
  const alexHash=hash(alex);
  db.prepare('UPDATE account_sessions SET expires=0 WHERE hash=?').run(alexHash);
  assert.doesNotMatch((await start(vr)).body,/Are you @alex/);
  db.prepare('UPDATE account_sessions SET expires=? WHERE hash=?').run(Date.now()+60_000,alexHash);
  const pending=await start(vr);
  const current=registry.signInGroups.portal('studio').groups.find(g=>g.id===x.id);
  registry.signInGroups.change('studio',{...current,action:'save',apps:[vr.id]});
  assert.equal((await use(pending)).status,400);
  assert.doesNotMatch((await start(vr)).body,/Are you @alex/);
  assert.equal((await send('/account/sign-in-groups',null,{},false)).status,401);
  db.prepare("DELETE FROM app_link_grants WHERE owner=? AND client=?").run('alex',maps.clientId);
  assert.equal(db.prepare('SELECT count(*) AS n FROM signin_choices WHERE session=?').get(alexHash).n,0);
  db.exec('DELETE FROM account_sessions');
  assert.equal(db.prepare('SELECT count(*) AS n FROM signin_choices').get().n,0);
});
