import assert from 'node:assert/strict';
import { createHash, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import {isoCBOR} from '@simplewebauthn/server/helpers';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createAccountFiles } from './account-files.mjs';
import { createAppFriendRoutes, openFriends } from "./account-friends.mjs";
import { createSamplePermissions } from './sample-permissions.mjs';
import { openStore } from './store.mjs';

const origin='https://id.example.test';
const expires=Date.now()+3*86400_000;
const accounts={current(req){return req.headers.authorization?{owner:req.headers.authorization,expires}:null;}};

test('account file uploads and downloads are owner-scoped and use attachment headers',async()=>{
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),accounts,origin});
  const server=createServer((req,res)=>{void handle(req,res,new URL(req.url,origin).pathname);}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(owner,method='GET',path='',body)=>fetch(endpoint+path,{method,body:body&&JSON.stringify(body),
    headers:{authorization:owner,'content-type':'application/json','x-authnjs-request':'account-consent',origin}});
  try{
    const raw='File content.';
    const sha256=createHash('sha256').update(raw).digest('hex');
    const created=await call('first','POST','',{name:'example.txt',content:Buffer.from(raw).toString('base64')});
    assert.equal(created.status,201);
    const {id}=await created.json();
    assert.equal((await call('first','POST','/uploads',{name:'offline.txt',size:1,queuedOwner:'second'})).status,403);
    const offlineListing=await (await call('first','GET','?view=offline-index')).json();
    assert.equal(offlineListing.indexOwner,'first');
    assert.equal(offlineListing.files[0].sha256,sha256);
    const preview=await call('first','GET','/'+id+'?text=1');
    assert.equal(preview.status,200);
    assert.equal((await preview.json()).content,raw);
    assert.equal((await call('second','GET','/'+id)).status,404);
    assert.equal((await call('second','DELETE','/'+id,{})).status,404);
    const metadata=await call('first','GET','/'+id+'?metadata=1');
    assert.equal((await metadata.json()).sha256,sha256);
    assert.equal((await call('second','GET','/'+id+'?metadata=1')).status,404);
    const offline=await (await call('first','GET','/'+id+'?offlineDescriptor=2')).json();
    assert.deepEqual({id:offline.id,owner:offline.owner,folder:offline.folder,sha256:offline.sha256},{
      id,owner:'first',folder:null,sha256,
    });
    assert.equal(offline.leaseExpiresAt,expires);
    const leases=(who,input)=>call(who,'POST','/offline-leases',input);
    const check=await leases('first',{owner:'first',ids:[id]});
    assert.equal(check.status,200);
    assert.deepEqual(await check.json(),{owner:'first',leaseExpiresAt:expires,items:[
      {id,available:true,folder:null,storage:'file',size:raw.length,sha256}
    ]});
    assert.deepEqual((await (await leases('second',{owner:'second',ids:[id]})).json()).items,[{id,available:false}]);
    for(const input of [{owner:'first',ids:[]},{owner:'other',ids:[id]},{owner:'first',ids:[id,id]},
      {owner:'first',ids:['bad']},{owner:'first',ids:Array.from({length:65},()=>crypto.randomUUID())}]){
      assert.equal((await leases('first',input)).status,400);
    }
    assert.equal((await call('first','GET','/offline-leases')).status,403);
    const legacy=await (await call('first','GET','/'+id+'?offlineDescriptor=1')).json();
    assert.ok(legacy.leaseExpiresAt>Date.now()&&legacy.leaseExpiresAt<=Date.now()+86400_000);
    assert.equal((await call('second','GET','/'+id+'?offlineDescriptor=1')).status,404);
    const item=await call('first','GET','/'+id);
    assert.match(item.headers.get('content-disposition'),/^attachment/);
    assert.equal(await item.text(),raw);
    assert.equal((await call('first','DELETE','/'+id,{})).status,200);
    assert.equal((await call('first','GET','/'+id)).status,404);
    const root = await call('first','POST','/folders',{name:'Projects'});
    assert.equal(root.status,201);
    const {id:folder} = await root.json();
    assert.equal((await call('second','GET','?folder='+folder)).status,404);
    assert.equal((await call('second','POST','/folders',{name:'Private',folder})).status,404);
    assert.equal((await call('second','DELETE','/folders/'+folder,{})).status,404);
    const nested = await call('first','POST','/folders',{name:'Notes',folder});
    assert.equal(nested.status,201);
    const {id:child} = await nested.json();
    const upload = await call('first','POST','',{name:'inside.txt',content:Buffer.from(raw).toString('base64'),folder:child});
    assert.equal(upload.status,201);
    assert.equal((await call('first','DELETE','/folders/'+child,{})).status,409);
    const listFor=async id=>(await (await call('first','GET',id?'?folder='+id:'')).json()).folders;
    assert.equal((await listFor()).find(item=>item.id===folder).size,Buffer.byteLength(raw));
    assert.equal((await listFor(folder)).find(item=>item.id===child).size,Buffer.byteLength(raw));
    assert.equal((await call('first','PATCH','/folders/'+child,{folder:null})).status,200);
    assert.equal((await listFor()).find(item=>item.id===folder).size,0);
    assert.equal((await listFor()).find(item=>item.id===child).size,Buffer.byteLength(raw));
    assert.equal((await call('first','PATCH','/folders/'+child,{folder})).status,200);

    const {id:uploadedId}=await upload.json();
    assert.equal((await call('second','PATCH','/folders/'+child,{name:'Not yours'})).status,404);
    assert.equal((await call('first','PATCH','/folders/'+child,{name:'Archive'})).status,200);
    assert.equal((await call('first','PATCH','/'+uploadedId,{name:'Bad/name'})).status,422);
    assert.equal((await call('first','PATCH','/'+uploadedId,{name:'renamed.txt'})).status,200);
    const listing = await (await call('first','GET','?folder='+child)).json();
    assert.deepEqual(listing.breadcrumbs.map(item=>item.name),['Projects','Archive']);
    assert.equal(listing.files[0].name,'renamed.txt');
    assert.equal(listing.files[0].sha256,sha256);
    assert.equal(await (await call('first','GET','/'+uploadedId)).text(),raw);
    const index = await (await call('first','GET')).json();
    assert.equal(index.files.length,0);
    assert.equal(index.total,1);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('sample grants require an account session, exact origin and permission intent',async()=>{
  const store=openStore(':memory:',randomBytes(32));
  let disconnected = false;
  const handle=createSamplePermissions({store,origin,accounts:{...accounts,
    isDisconnected:(owner,client)=>disconnected&&owner==='owner'&&client==='trips-demo',
  }});
  const server=createServer((req,res)=>{void handle(req,res);}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port;
  const request=(headers)=>fetch(endpoint,{method:'PUT',headers:{'content-type':'application/json',...headers},
    body:JSON.stringify({source:'places-demo',destination:'trips-demo',persistent:true})});
  try {
    assert.equal((await request({origin,'x-authnjs-request':'account-consent'})).status,401);
    assert.equal((await request({authorization:'owner',origin:'https://app.example.test','x-authnjs-request':'account-consent'})).status,403);
    assert.equal((await request({authorization:'owner',origin})).status,403);
    assert.equal((await request({authorization:'owner',origin,'x-authnjs-request':'account-consent'})).status,200);
    assert.equal(store.listGrants('owner')[0].expires,Number.MAX_SAFE_INTEGER);
    assert.equal(store.listGrants('other').length,0);
    disconnected = true;
    assert.equal((await request({authorization:'owner',origin,'x-authnjs-request':'account-consent'})).status,409);
    const {permissions} = await (await fetch(endpoint,{headers:{authorization:'owner'}})).json();
    assert.ok(permissions.every(item=>item.source!=='trips-demo'&&item.destination!=='trips-demo'));

  }finally{await new Promise(resolve=>server.close(resolve));store.close();}
});

test('friend invitations and file shares isolate recipients and do not revive on relink',async t=>{
  const friends=openFriends(':memory:');
  const identity={...accounts,username:owner=>owner,allowsMutation:req=>req.headers.origin===origin};
  const files=createAccountFiles({database:':memory:',key:randomBytes(32),accounts:identity,origin,friends});
  const server=createServer((req,res)=>void files(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));friends.close();});
  const endpoint='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(owner,path='',method='GET',data,from=origin)=>fetch(endpoint+path,{
    method,body:data&&JSON.stringify(data),headers:{
      authorization:owner,origin:from,'content-type':'application/json','x-authnjs-request':'account-consent',
    },
  });
  const invite=friends.invite('owner');
  assert.equal(friends.accept('owner',invite.code),false);
  assert.equal(friends.accept('recipient',invite.code),true);
  assert.equal(friends.accept('another',invite.code),false);
  const [{id:friend}]=friends.list('owner');
  const {id:file}=await (await call('owner','','POST',{name:'letter.txt',content:'c2hhcmVk'})).json();
  assert.equal((await call('recipient','/shared','POST',{file,friend})).status,404);
  assert.equal((await call('owner','/shared','POST',{file,friend},'https://app.example.test')).status,403);
  assert.equal((await call('owner','/shared','POST',{file,friend})).status,200);
  const {incoming:[share]}=await (await call('recipient','/shared')).json();
  assert.equal(share.name,'letter.txt');
  assert.equal(share.sha256,createHash('sha256').update('shared').digest('hex'));
  assert.deepEqual(await (await call('recipient','/shared/'+share.id+'?metadata=1')).json(),share);
  assert.equal((await (await call('owner','/shared')).json()).outgoing[0].sha256,share.sha256);
  assert.equal((await call('another','/shared/'+share.id)).status,404);
  assert.equal((await call('recipient','/'+file)).status,404);
  assert.equal(await (await call('recipient','/shared/'+share.id)).text(),'shared');
  assert.equal(friends.remove('another',friend),false);
  assert.equal(friends.remove('recipient',friend),true);
  assert.equal((await call('recipient','/shared/'+share.id+'?metadata=1')).status,404);
  assert.equal((await call('recipient','/shared/'+share.id)).status,404);
  assert.equal(friends.accept('recipient',friends.invite('owner').code),true);
  assert.equal((await call('recipient','/shared/'+share.id)).status,404);
});

test('only the named recipient can accept a username friend request',()=>{
  const friends=openFriends(':memory:');
  try{
    friends.request('sender','recipient');
    const [{id}]=friends.pending('recipient');
    assert.equal(friends.answer('other',id,true),false);
    assert.equal(friends.linked('sender','recipient'),undefined);
    assert.equal(friends.answer('recipient',id,true),true);
    assert.ok(friends.linked('sender','recipient'));
    assert.equal(friends.answer('recipient',id,true),false);
  }finally{friends.close();}
});


test('app friend import requires a scoped user token and only includes same-app subjects',async()=>{
  const friends=openFriends(':memory:');
  assert.equal(friends.accept('same-app',friends.invite('member').code),true);
  assert.equal(friends.accept('other-app',friends.invite('member').code),true);
  const token=randomBytes(32).toString('base64url');
  const handler=createAppFriendRoutes({
    accounts:{username:owner=>owner},friends,
    authorize:value=>value===token?{owner:'member',client:'fixture-app'}:null,
    subject:(owner,client)=>owner==='same-app'&&client==='fixture-app'?'pairwise-fixture':undefined,
  });
  const server=createServer((req,res)=>void handler(req,res)).listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/v1/profile/friends';
  try{
    assert.equal((await fetch(url)).status,401);
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token}});
    assert.equal(response.headers.get('cache-control'),'no-store');
    const {friends:result}=await response.json();
    assert.deepEqual(result.find(item=>item.username==='same-app'),{username:'same-app',sub:'pairwise-fixture'});
    assert.deepEqual(result.find(item=>item.username==='other-app'),{username:'other-app'});
    assert.equal(result.length,2);
  }finally{await new Promise(resolve=>server.close(resolve));friends.close();}
});

test('delegated file read, write and shared read permissions are independently enforced',async t=>{
  const photos={name:'photo.txt',content:Buffer.from('photo').toString('base64')};
  const friends={linked:(owner,recipient)=>owner==='first'&&recipient==='second'?'friendship':null,
    list:owner=>owner==='first'?[{id:'friendship',owner:'second'}]:[]};
  const grants=new Map([
    ['read',{owner:'first',scope:'files_read'}],
    ['write',{owner:'first',scope:'files_write'}],
    ['other',{owner:'second',scope:'files_read'}],
    ['share',{owner:'second',scope:'shared_files_read'}],
  ]);
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),origin,friends,
    accounts:{...accounts,username:owner=>owner,allowsMutation:()=>true},
    fileAccess:(token,scopes)=>scopes.includes(grants.get(token)?.scope)?grants.get(token):null,
  });
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const endpoint='http://127.0.0.1:'+server.address().port;
  const call=(path,token,method='GET',body)=>fetch(endpoint+path,{method,body:body&&JSON.stringify(body),
    headers:{authorization:path.startsWith('/v1')?'Bearer '+token:token,'content-type':'application/json','x-authnjs-request':'account-consent'}});
  const start='/v1/files';
  const upload=await call(start,'write','POST',photos);
  assert.equal(upload.status,201);
  const {id}=await upload.json();
  assert.equal((await call(start+'/'+id,'read')).status,200);
  assert.equal((await call(start+'/'+id,'other')).status,404);
  assert.equal((await call(start+'/'+id,'read','DELETE')).status,401);
  assert.equal((await call(start,'share')).status,401);
  assert.equal((await call(start+'/shared','other')).status,401);
  assert.equal((await call('/account/files/shared','first','POST',{file:id,friend:'friendship'})).status,200);
  const shared=await (await call(start+'/shared','share')).json();
  assert.equal(shared.incoming.length,1);
  assert.equal(shared.outgoing,undefined);
  const sharePath=start+'/shared/'+shared.incoming[0].id;
  assert.equal(await (await call(sharePath,'share')).text(),'photo');
  assert.equal((await call(sharePath,'share','DELETE')).status,405);
  grants.delete('share');
  assert.equal((await call(sharePath,'share')).status,401);
  assert.equal((await call(start+'/'+id,'write','DELETE')).status,200);
});

test('parallel uploads reserve quota, retain encrypted chunk order, and move without changing contents',async()=>{
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),accounts:{...accounts,storageCapacity:()=>3*1024*1024},origin});
  const server=createServer((req,res)=>{void handle(req,res,new URL(req.url,origin).pathname);}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(method,path,body,owner='owner')=>fetch(endpoint+path,{method,
    body:body&&JSON.stringify(body),headers:{authorization:owner,'content-type':'application/json','x-authnjs-request':'account-consent',origin}});
  try{
    const begin=await call('POST','/uploads',{name:'parallel.bin',size:2*1024*1024+29});
    assert.equal(begin.status,201);
    const {id,chunkSize}=await begin.json();
    const other=await call('POST','/uploads',{name:'cancel.bin',size:512*1024});
    const {id:cancelled}=await other.json();
    assert.equal((await call('POST','/uploads',{name:'too-big.bin',size:512*1024})).status,409);
    await call('DELETE','/uploads/'+cancelled,{});
    assert.equal((await call('POST','/uploads/'+cancelled,{})).status,404);
    assert.equal((await call('POST','/uploads/'+id,{})).status,409);
    const raw=randomBytes(2*1024*1024+29);
    for(let position=0;position<raw.length;position+=chunkSize){
      const content=raw.subarray(position,position+chunkSize).toString('base64');
      assert.equal((await call('PUT','/uploads/'+id,{position,content},'other')).status,404);
      assert.equal((await call('PUT','/uploads/'+id,{position,content})).status,200);
      if(position===0)assert.equal((await call('PUT','/uploads/'+id,{position,content})).status,200);
    }
    assert.equal((await call('POST','/uploads/'+id,{})).status,201);
    assert.equal((await call('POST','/uploads/'+id,{})).status,200);
    const {id:folder}=await (await call('POST','/folders',{name:'Folder'})).json();
    const {id:child}=await (await call('POST','/folders',{name:'Child',folder})).json();
    assert.equal((await call('PATCH','/folders/'+folder,{folder:child})).status,409);
    assert.equal((await call('PATCH','/'+id,{folder,name:'Moved.bin'})).status,200);
    const list=await (await call('GET','?folder='+folder)).json();
    assert.equal(list.files[0].name,'Moved.bin');
    const download=await call('GET','/'+id);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()),raw);
    const {id:pending}=await (await call('POST','/uploads',{name:'pending.bin',size:1,folder:child})).json();
    assert.equal((await call('DELETE','/folders/'+folder+'?recursive=1',{},'other')).status,404);
    assert.equal((await call('DELETE','/folders/'+folder+'?recursive=1',{})).status,200);
    assert.equal((await call('GET','/'+id)).status,404);
    assert.equal((await call('GET','?folder='+child)).status,404);
    assert.equal((await call('POST','/uploads/'+pending,{})).status,404);
    assert.equal(handle.fileBytes('owner'),0);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('delegated chunked uploads are quota-limited, resumable and bound to the initiating app and account',async()=>{
  let allowed=true;
  const identities={
    writer:{owner:'owner',client:'writer',scope:'files_write'},
    reader:{owner:'owner',client:'writer',scope:'files_read'},
    otherApp:{owner:'owner',client:'other',scope:'files_write'},
    otherUser:{owner:'other',client:'writer',scope:'files_write'},
  };
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),accounts:{...accounts,storageCapacity:()=>3*1024*1024},origin,
    fileAccess:async(token,scopes)=>allowed&&scopes.includes(identities[token]?.scope)?identities[token]:null});
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port+'/v1/files';
  const call=(method,path,body,token='writer')=>fetch(endpoint+path,{method,
    headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  try{
    const bytes=randomBytes(2*1024*1024+17);
    const file={name:'larger.bin',size:bytes.length};
    assert.equal((await call('POST','/uploads',file,'reader')).status,401);
    const start=await call('POST','/uploads',file);
    assert.equal(start.status,201);
    const {id,chunkSize}=await start.json();
    const path='/uploads/'+id;
    assert.equal((await call('POST','/uploads',{name:'oversized.bin',size:1024*1024},'otherApp')).status,409);
    for(const token of ['otherApp','otherUser']){
      assert.equal((await call('GET',path,undefined,token)).status,404);
      assert.equal((await call('DELETE',path,undefined,token)).status,404);
    }
    assert.equal((await call('GET',path,undefined,'reader')).status,401);
    for(let position=0;position<bytes.length;position+=chunkSize){
      const content=bytes.subarray(position,position+chunkSize).toString('base64');
      const result=await call('PUT',path,{position,content});
      assert.equal(result.status,200);
      assert.equal((await result.json()).received,Math.min(position+chunkSize,bytes.length));
      if(position===0){
        allowed=false;
        assert.equal((await call('POST',path,{})).status,401);
        allowed=true;
        assert.equal((await (await call('GET',path)).json()).received,chunkSize);
        assert.equal((await call('PUT',path,{position,content})).status,200);
      }
    }
    assert.equal((await call('POST',path,{})).status,201);
    assert.equal((await call('POST',path,{})).status,200);
    assert.equal((await (await call('GET',path)).json()).committed,true);
    assert.deepEqual(Buffer.from(await (await call('GET','/'+id)).arrayBuffer()),bytes);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('secure file trees deny delegated tokens, keep browser unlocks separate, and hide storage and shares',async t=>{
  const sessions={
    browser:{owner:'first',hash:'browser-hash',expires},
    other:{owner:'first',hash:'other-browser-hash'},
    native:{owner:'first',hash:'native-hash'},
    friend:{owner:'second',hash:'friend-hash'},
  };
  const identity={
    current:req=>sessions[req.headers.cookie?.split('=')[1]??(req.headers.authorization==='Bearer native'?'native':'')],
    nativeCurrent:req=>req.headers.authorization==='Bearer native'&&!req.headers.origin&&!req.headers.cookie&&req.headers['x-authnjs-native']==='account-manager'?sessions.native:null,
    allowsMutation:req=>req.headers.origin===origin||req.headers.authorization==='Bearer native',
    username:owner=>owner,
  };
  const friends={linked:()=> 'friendship',list:()=>[{id:'friendship',owner:'second'}]};
  let canCreate=true;
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),accounts:identity,origin,friends,
    secureFoldersEnabled:()=>canCreate,
    fileAccess:async token=>token==='app-token'?{owner:'first',client:'app'}:null});
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)
    .catch(error=>res.writeHead(500).end(error.message))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const call=(session,path='',method='GET',body)=>fetch(base+(session==='app'?'/v1':'/account')+'/files'+path,{
    method,headers:{'content-type':'application/json','x-authnjs-request':'account-consent',origin,
      ...(session==='app'?{authorization:'Bearer app-token'}:session==='native'?{authorization:'Bearer native'}:{cookie:'session='+session})},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  const put=async(session,path,body)=>{
    const response=await call(session,path,'POST',body);
    assert.equal(response.status,201,await response.clone().text());
    return (await response.json()).id;
  };
  const contents=Buffer.from('protected data');
  const pin='473920';
  const outer=await put('browser','/folders',{name:'Projects'});
  const converting=await put('browser','/folders',{name:'Convert me'});
  const inner=await put('browser','/folders',{name:'Inner lock',folder:converting,secure:{method:'pin',pin}});
  const beforeConversion=await put('browser','',{name:'convert.txt',content:contents.toString('base64'),folder:converting});
  assert.equal((await call('browser','/shared','POST',{file:beforeConversion,friend:'friendship'})).status,200);
  assert.equal((await call('app','/'+beforeConversion)).status,200);
  assert.equal((await call('app','/secure/configure','POST',{folder:converting,method:'pin',pin})).status,403);
  assert.equal((await call('native','/secure/configure','POST',{folder:converting,method:'pin',pin})).status,403);
  assert.equal((await call('browser','/secure/configure','POST',{folder:converting,method:'pin',pin})).status,200);
  assert.equal((await call('app','/'+beforeConversion)).status,404);
  assert.deepEqual((await (await call('friend','/shared')).json()).incoming,[]);
  assert.equal((await call('other','/secure/configure','POST',{folder:converting,method:'regular'})).status,423);
  assert.equal((await call('browser','/secure/unlock','POST',{folder:converting,pin})).status,200);
  assert.equal((await call('browser','?view=offline-index&folder='+converting)).status,404);
  assert.equal((await call('app','?view=offline-index')).status,403);
  const checkOffline=session=>call(session,'/offline-leases','POST',{owner:'first',ids:[beforeConversion]});
  assert.equal((await checkOffline('app')).status,403);
  assert.deepEqual((await (await checkOffline('browser')).json()).items,[{id:beforeConversion,available:false}]);
  assert.equal((await checkOffline('other')).status,403);
  const offlineRoot=await (await call('browser','?view=offline-index')).json();
  assert.ok(!offlineRoot.folders.some(folder=>folder.id===converting));
  assert.equal((await call('browser','/secure/configure','POST',{folder:converting,method:'regular'})).status,200);
  assert.equal((await call('app','/'+beforeConversion)).status,200);
  assert.equal((await call('app','?folder='+inner)).status,404);
  assert.deepEqual((await (await call('friend','/shared')).json()).incoming,[]);
  assert.equal((await call('browser','/secure/unlock','POST',{folder:inner,pin})).status,200);
  assert.equal((await call('browser','/folders/'+converting+'?recursive=1','DELETE')).status,200);
  const vault=await put('browser','/folders',{name:'Vault',folder:outer,secure:{method:'pin',pin}});
  assert.equal((await call('app','/folders','POST',{name:'Injected',secure:{method:'pin',pin}})).status,403);
  const challenge=await call('browser','?folder='+vault);
  assert.equal(challenge.status,423);
  assert.deepEqual(await challenge.json(),{status:423,error:'Unlock the secure folder to continue.',folder:vault,method:'pin'});
  assert.equal((await call('native','?folder='+vault)).status,423);
  assert.equal((await call('native','/secure/unlock','POST',{folder:vault,pin})).status,403);
  assert.equal((await call('browser','/folders/'+vault,'PATCH',{name:'Locked rename'})).status,404);
  assert.equal((await call('browser','/folders/'+vault+'?recursive=1','DELETE')).status,404);
  assert.equal((await call('other','/secure/unlock','POST',{folder:vault,pin:'000000'})).status,403);
  assert.equal((await call('browser','/secure/unlock','POST',{folder:vault,pin})).status,200);

  const nested=await put('browser','/folders',{name:'Receipts',folder:vault});
  assert.equal((await call('browser','/uploads','POST',{name:'offline.txt',size:10,folder:nested,queuedOwner:'first'})).status,403);
  const file=await put('browser','',{name:'receipt.txt',content:contents.toString('base64'),folder:nested});
  const finder=await (await call('browser','?view=finder&folder='+outer)).json();
  assert.deepEqual(finder,{finder:true,files:[],folders:[]});
  assert.equal((await call('browser','?view=finder&folder='+nested)).status,404);
  assert.equal((await call('browser','/'+file+'?view=finder')).status,404);
  assert.equal((await call('browser','/'+file+'?view=finder&metadata=1')).status,404);
  assert.equal((await call('browser','/'+file+'?view=finder','DELETE')).status,404);
  const regular=await put('browser','',{name:'finder-fixture.txt',content:contents.toString('base64')});
  assert.equal(await (await call('browser','/'+regular+'?view=finder')).text(),contents.toString());
  assert.equal((await call('friend','/'+regular+'?view=finder')).status,404);
  assert.equal((await call('browser','/'+regular,'DELETE')).status,200);
  assert.equal(await (await call('browser','/'+file)).text(),contents.toString());
  assert.equal((await call('browser','/'+file+'?offlineDescriptor=1')).status,404);
  assert.equal((await call('browser','/'+file,'PATCH',{name:'edited.txt'})).status,200);
  assert.equal((await call('other','/'+file+'?metadata=1')).status,404);
  assert.equal((await call('native','/'+file)).status,404);
  const nativeCall=(path,method='GET',body)=>fetch(base+'/account/files'+path,{
    method,headers:{'content-type':'application/json','x-authnjs-request':'account-consent','x-authnjs-native':'account-manager',authorization:'Bearer native'},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  assert.equal((await nativeCall('?folder='+vault)).status,423);
  assert.equal((await nativeCall('/secure/unlock','POST',{folder:vault,pin:'wrong'})).status,403);
  assert.equal((await nativeCall('/secure/unlock','POST',{folder:vault,pin})).status,200);
  assert.equal(await (await nativeCall('/'+file)).text(),contents.toString());
  assert.equal((await nativeCall('/secure/leave','POST',{from:nested,target:outer})).status,200);
  assert.equal((await nativeCall('/'+file)).status,404);
  assert.equal(await (await call('browser','/'+file)).text(),contents.toString());
  assert.equal((await call('app','?folder='+nested)).status,404);
  assert.equal((await call('app','/'+file)).status,404);
  assert.equal((await call('app','/'+file,'DELETE')).status,404);
  assert.equal((await call('app','/'+file,'PATCH',{folder:null})).status,404);
  assert.equal((await call('app','/uploads','POST',{folder:nested,name:'blocked.txt',size:10})).status,404);
  assert.equal((await call('app','/folders/'+outer,'DELETE')).status,409);
  assert.equal((await call('app','/folders/'+outer,'PATCH',{folder:null})).status,404);
  const delegated=await (await call('app','?folder='+outer)).json();
  assert.deepEqual(delegated.folders,[]);
  assert.equal((await (await call('app')).json()).folders[0].size,0);

  const publicFile=await put('browser','',{name:'old-share.txt',content:contents.toString('base64')});
  assert.equal((await call('browser','/shared','POST',{file:publicFile,friend:'friendship'})).status,200);
  const shares=await (await call('friend','/shared')).json();
  assert.equal(shares.incoming.length,1);
  assert.equal((await call('browser','/'+publicFile,'PATCH',{folder:nested})).status,200);
  assert.equal((await call('friend','/shared/'+shares.incoming[0].id)).status,404);
  assert.equal((await call('browser','/shared','POST',{file,friend:'friendship'})).status,404);
  assert.deepEqual((await (await call('friend','/shared')).json()).incoming,[]);
  const pending=await put('browser','/uploads',{folder:nested,name:'batch.txt',size:contents.length});
  assert.equal((await call('browser','/uploads/'+pending,'PUT',{position:0,content:contents.toString('base64')})).status,200);
  assert.equal((await call('browser','/uploads/'+pending,'POST',{})).status,201);
  assert.equal((await call('app','/'+pending)).status,404);

  const phrase='three moonlit words';
  assert.equal((await call('browser','/secure/hide','POST',{folder:vault,phrase})).status,200);
  assert.equal((await call('other','?folder='+vault)).status,404);
  const top=await (await call('other')).json();
  assert.equal(top.folders[0].size,0);
  assert.equal(top.categories.other,3*contents.length);
  assert.equal(top.categories.files,0);
  assert.deepEqual(await (await call('friend','/secure/reveal','POST',{phrase})).json(),{});
  assert.deepEqual(await (await call('other','/secure/reveal','POST',{phrase})).json(),{folder:vault,parent:outer});
  assert.equal((await call('other','?folder='+vault)).status,423);
  assert.equal((await call('other','/secure/unlock','POST',{folder:vault,pin})).status,200);
  assert.equal((await call('other','?folder='+nested)).status,200);
  assert.equal((await call('other','/secure/leave','POST',{from:nested,target:vault})).status,200);
  assert.equal((await call('other','?folder='+vault)).status,200);
  assert.equal((await call('other','/secure/leave','POST',{from:vault,target:outer})).status,200);
  assert.equal((await call('other','?folder='+vault)).status,404);
  assert.equal((await (await call('other','?folder='+outer)).json()).folders.length,0);
  assert.equal((await call('other','/folders/'+vault,'PATCH',{name:'Locked rename'})).status,404);
  assert.equal((await call('other','/folders/'+vault+'?recursive=1','DELETE')).status,404);
  assert.deepEqual(await (await call('other','/secure/reveal','POST',{phrase})).json(),{folder:vault,parent:outer});
  assert.equal((await call('other','/secure/unlock','POST',{folder:vault,pin})).status,200);
  assert.equal((await call('other','/secure/hide','POST',{folder:vault,phrase:'replacement discovery phrase'})).status,200);
  assert.deepEqual(await (await call('browser','/secure/reveal','POST',{phrase})).json(),{});
  assert.equal((await call('other','/secure/unhide','POST',{folder:vault})).status,200);
  assert.deepEqual(await (await call('browser','/secure/reveal','POST',{phrase:'replacement discovery phrase'})).json(),{});
  assert.equal((await call('other','/secure/pin','POST',{folder:vault,pin:'1234'})).status,200);
  assert.equal((await call('other','/secure/leave','POST',{from:vault,target:outer})).status,200);
  assert.equal((await call('other','?folder='+vault)).status,423);
  assert.equal((await call('other','/secure/unlock','POST',{folder:vault,pin})).status,403);
  assert.equal((await call('other','/secure/unlock','POST',{folder:vault,pin:'1234'})).status,200);
  assert.equal((await call('other','/folders/'+vault,'PATCH',{name:'Updated vault'})).status,200);
  const second=await put('browser','/folders',{name:'Second vault',secure:{method:'pin',pin}});
  assert.equal((await call('browser','/secure/unlock','POST',{folder:second,pin})).status,200);
  assert.equal((await call('browser','/secure/hide','POST',{folder:second,phrase:'my other phrase'})).status,200);
  assert.deepEqual(await (await call('other','/secure/reveal','POST',{phrase:'my other phrase'})).json(),{folder:second,parent:null});
  for(let attempt=0;attempt<5;attempt++){
    assert.equal((await call('other','/secure/unlock','POST',{folder:second,pin:'999999'})).status,403);
  }
  assert.equal((await call('other','/secure/unlock','POST',{folder:second,pin})).status,429);
  canCreate=false;
  assert.equal((await call('browser','/folders','POST',{name:'Disabled',secure:{method:'pin',pin}})).status,503);
  assert.equal((await call('app','/'+file)).status,404);
  assert.equal((await call('other','?folder='+nested)).status,200);
  assert.equal((await call('other','/folders/'+vault+'?recursive=1','DELETE')).status,200);
  assert.deepEqual(await (await call('other','/secure/reveal','POST',{phrase})).json(),{});
  assert.equal((await call('browser','/'+file)).status,404);
});

test('Finder mounts isolate folder approvals and require fresh approval for secure folder mutations',async t=>{
  const identities={desktop:{owner:'owner',hash:'desktop'},browser:{owner:'owner',hash:'browser'},other:{owner:'other',hash:'other'}};
  let sourceActive=true;
  const accounts={current:req=>identities[req.headers.cookie?.split('=')[1]],allowsMutation:req=>req.headers.origin===origin,
    sessionActive:(owner,hash)=>sourceActive&&identities[hash]?.owner===owner,username:()=> 'fixture'};
  const handler=createAccountFiles({database:':memory:',key:randomBytes(32),accounts,origin});
  const server=createServer((req,res)=>void handler(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/account/files';
  async function call(path,method='GET',body,session='desktop',headers={}){
    return fetch(url+path,{method,headers:{cookie:'session='+session,origin,'x-authnjs-request':'account-consent','content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  }
  const control=(action,body={},session='desktop',headers={})=>call('/finder','POST',{action,...body},session,headers);
  const {id:folder}=await (await call('/folders','POST',{name:'Vault',secure:{method:'pin',pin:'123456'}})).json();
  assert.equal((await call('/secure/unlock','POST',{folder,pin:'123456'})).status,200);
  const {id:file}=await (await call('','POST',{folder,name:'private.txt',content:'c2VjcmV0'})).json();
  assert.equal((await call('/secure/hide','POST',{folder,phrase:'secret fixture phrase'})).status,200);
  const {token}=await (await control('start')).json();
  const mount={'x-xid-finder-mount':token};
  const list=(path='',headers=mount,session='desktop')=>call(path,'GET',undefined,session,headers);
  assert.deepEqual((await (await list()).json()).folders,[]);
  assert.equal((await list('?folder='+folder)).status,404);
  assert.equal((await list('/'+file)).status,404);
  assert.equal((await list('',mount,'browser')).status,403);
  assert.deepEqual(await (await control('reveal',{phrase:'wrong phrase'},'desktop',mount)).json(),{});
  assert.deepEqual(await (await control('reveal',{phrase:'secret fixture phrase',parent:folder},'desktop',mount)).json(),{});
  assert.equal((await (await control('reveal',{phrase:'secret fixture phrase'},'desktop',mount)).json()).folder,folder);
  const entry=(await (await list()).json()).folders[0];
  assert.equal(entry.id,folder);
  assert.equal((await list('?folder='+folder)).status,423);
  const {ticket}=await (await control('request',{folder,operation:'open'},'desktop',mount)).json();
  assert.equal((await control('info',{ticket},'other')).status,404);
  assert.equal((await control('confirm',{ticket,pin:'123456'},'browser')).status,403);
  assert.equal((await control('confirm',{ticket,pin:'000000'})).status,403);
  assert.equal((await control('confirm',{ticket,pin:'123456'})).status,200);
  assert.deepEqual(await (await control('status',{ticket},'desktop',mount)).json(),{approved:true});
  assert.equal(await (await list('/'+file)).text(),'secret');
  assert.equal((await call('/folders/'+folder,'PATCH',{name:'Renamed',folder:null},'desktop',{...mount,'if-match':entry.revision})).status,403);
  const rename=await (await control('request',{folder,operation:'rename',destination:JSON.stringify([null,'Renamed'])},'desktop',mount)).json();
  assert.equal((await control('confirm',{ticket:rename.ticket,pin:'123456'})).status,200);
  const confirmed={...mount,'if-match':entry.revision,'x-xid-finder-confirmation':rename.ticket};
  assert.equal((await call('/folders/'+folder,'PATCH',{name:'Something else',folder:null},'desktop',confirmed)).status,403);
  assert.equal((await call('/folders/'+folder,'PATCH',{name:'Renamed',folder:null},'desktop',confirmed)).status,200);
  assert.equal((await call('/folders/'+folder,'DELETE',undefined,'desktop',confirmed)).status,409);
  const old=await list('?folder='+folder);
  assert.equal(old.status,200);
  assert.equal((await control('lock',{},'desktop',mount)).status,200);
  assert.deepEqual((await (await list()).json()).folders,[]);
  assert.equal((await list('/'+file)).status,404);
  sourceActive=false;
  assert.equal((await list()).status,403);
});

test('Finder replacement is atomic, preserves identity and rejects stale revisions',async t=>{
  const accounts={current:req=>req.headers.cookie?{owner:'owner',hash:'session'}:null,allowsMutation:req=>req.headers.origin===origin};
  const handler=createAccountFiles({database:':memory:',key:randomBytes(32),accounts,origin});
  const server=createServer((req,res)=>void handler(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(path,method='GET',body,mount)=>fetch(base+path,{method,headers:{cookie:'fixture=account',origin,'x-authnjs-request':'account-consent','content-type':'application/json',...(mount?{'x-xid-finder-mount':mount}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const start=()=>call('/finder','POST',{action:'start'}).then(r=>r.json()).then(r=>r.token);
  const first=await start(),second=await start();
  const {id}=await (await call('','POST',{name:'same.txt',content:'b2xk'})).json();
  const listed=(await (await call('','GET',undefined,first)).json()).files[0];
  const begin=async mount=>{
    const res=await call('/uploads','POST',{name:'same.txt',size:3,replace:id,revision:listed.revision},mount);
    assert.equal(res.status,201);return (await res.json()).id;
  };
  const a=await begin(first),b=await begin(second);
  assert.equal((await call('/uploads/'+a,'PUT',{position:0,content:'bmV3'},first)).status,200);
  assert.equal((await call('/uploads/'+b,'PUT',{position:0,content:'YmFk'},second)).status,200);
  assert.equal(await (await call('/'+id)).text(),'old');
  assert.equal((await call('/uploads/'+a,'POST',{replace:id,revision:listed.revision},first)).status,200);
  assert.equal((await call('/uploads/'+b,'POST',{replace:id,revision:listed.revision},second)).status,409);
  const after=(await (await call('','GET',undefined,first)).json()).files;
  assert.equal(after.length,1);
  assert.equal(after[0].id,id);
  assert.equal(after[0].sha256,createHash('sha256').update('new').digest('hex'));
  assert.equal(await (await call('/'+id)).text(),'new');
});

test('Finder cannot recursively remove or move a regular parent containing separately locked folders',async t=>{
  const accounts={current:req=>req.headers.cookie?{owner:'owner',hash:'session'}:null,allowsMutation:req=>req.headers.origin===origin,username:()=> 'fixture'};
  const handler=createAccountFiles({database:':memory:',key:randomBytes(32),accounts,origin});
  const server=createServer((req,res)=>void handler(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(path,method='GET',body,headers={})=>fetch(base+path,{method,headers:{cookie:'fixture=account',origin,'x-authnjs-request':'account-consent','content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const mkdir=(name,folder,secure)=>call('/folders','POST',{name,folder,secure}).then(r=>r.json()).then(r=>r.id);
  const parent=await mkdir('Ordinary',null),destination=await mkdir('Destination',null);
  const child=await mkdir('Vault',parent,{method:'pin',pin:'123456'});
  const {token}=await (await call('/finder','POST',{action:'start'})).json();
  const mount={'x-xid-finder-mount':token};
  const {ticket}=await (await call('/finder','POST',{action:'request',folder:child,operation:'open'},mount)).json();
  assert.equal((await call('/finder','POST',{action:'confirm',ticket,pin:'123456'})).status,200);
  const entry=(await (await call('','GET',undefined,mount)).json()).folders.find(row=>row.id===parent);
  assert.equal((await call('/folders/'+parent+'?recursive=1','DELETE',undefined,{...mount,'if-match':entry.revision})).status,409);
  assert.equal((await call('/folders/'+parent,'PATCH',{folder:destination,name:'Ordinary'}, {...mount,'if-match':entry.revision})).status,409);
  assert.equal((await call('?folder='+child,'GET',undefined,mount)).status,200);
});

test('native folder enrollment and browser passkey unlock stay bound to the requesting native session',async t=>{
  const sessions={desktop:{owner:'first',hash:'desktop'},native:{owner:'first',hash:'native'},otherNative:{owner:'first',hash:'otherNative'},browser:{owner:'first',hash:'browser'},stranger:{owner:'second',hash:'stranger'}};
  const current=req=>sessions[req.headers.cookie?.split('=')[1]??req.headers.authorization?.slice(7)];
  const nativeCurrent=req=>req.headers['x-authnjs-native']==='account-manager'&&!req.headers.cookie&&!req.headers.origin?current(req):null;
  let live=true;
  const identity={current,nativeCurrent,credentialCleanup:ids=>ids?.length?{credentialCleanup:'fixture-receipt'}:{},allowsMutation:req=>!!nativeCurrent(req)||req.headers.origin===origin,sessionActive:(owner,hash)=>live&&sessions[hash]?.owner===owner};
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),accounts:identity,origin});
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname).catch(error=>res.writeHead(500).end(error.message))).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(session,path,body,method=body?'POST':'GET')=>fetch(base+path,{
    method,headers:{'content-type':'application/json','x-authnjs-request':'account-consent',...(session.endsWith('ative')||session==='native'?{'x-authnjs-native':'account-manager',authorization:'Bearer '+session}:{origin,cookie:'session='+session})},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  const action=(session,action,ticket,extra={})=>call(session,'/finder',{action,ticket,...extra});
  const data=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json();};
  const desktop=await data(await action('desktop','desktop-enroll',undefined,{folder:null}));
  assert.equal((await action('stranger','info',desktop.ticket)).status,404);
  assert.equal((await action('browser','desktop-status',desktop.ticket)).status,404);
  assert.equal((await action('browser','options',desktop.ticket)).status,200);
  assert.equal((await action('desktop','desktop-cancel',desktop.ticket)).status,200);
  assert.equal((await action('browser','options',desktop.ticket)).status,404);
  const enrollment=await data(await action('native','native-enroll',undefined,{folder:null}));
  assert.equal((await action('stranger','info',enrollment.ticket)).status,404);
  assert.equal((await action('otherNative','native-status',enrollment.ticket)).status,404);
  const registration=await data(await action('browser','options',enrollment.ticket));
  const options=registration.options;
  const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const {x,y}=publicKey.export({format:'jwk'});
  const idBytes=randomBytes(32),id=idBytes.toString('base64url');
  const hash=input=>createHash('sha256').update(input).digest();
  const rpHash=hash(new URL(origin).hostname);
  const cose=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(x,'base64url')],[-3,Buffer.from(y,'base64url')]]));
  const size=Buffer.alloc(2);size.writeUInt16BE(idBytes.length);
  const authData=Buffer.concat([rpHash,Buffer.from([0x45,0,0,0,0]),Buffer.alloc(16),size,idBytes,Buffer.from(cose)]);
  const client=Buffer.from(JSON.stringify({type:'webauthn.create',challenge:options.challenge,origin,crossOrigin:false}));
  const response={id,rawId:id,type:'public-key',clientExtensionResults:{},response:{clientDataJSON:client.toString('base64url'),attestationObject:Buffer.from(isoCBOR.encode(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]]))).toString('base64url'),transports:['internal']}};
  assert.equal((await action('browser','confirm',enrollment.ticket,{challenge:registration.ticket,response})).status,200);
  const approved=await data(await action('native','native-status',enrollment.ticket));
  assert.equal((await action('native','native-status',enrollment.ticket)).status,404);
  const created=await call('native','/folders',{name:'Native passkey folder',secure:approved.registration});
  assert.equal(created.status,201,await created.clone().text());
  const {id:folder}=await created.json();
  assert.equal((await call('native','?folder='+folder)).status,423);
  const unlock=await data(await action('native','native-request',undefined,{folder}));
  assert.equal((await action('stranger','options',unlock.ticket)).status,404);
  async function authorize(unlock,counter){
  const challenge=await data(await action('browser','options',unlock.ticket));
  const authClient=Buffer.from(JSON.stringify({type:'webauthn.get',challenge:challenge.options.challenge,origin,crossOrigin:false}));
  const assertionData=Buffer.concat([rpHash,Buffer.from([5,0,0,0,counter])]);
  const signature=sign('sha256',Buffer.concat([assertionData,hash(authClient)]),privateKey);
  const assertion={id,rawId:id,type:'public-key',clientExtensionResults:{},response:{clientDataJSON:authClient.toString('base64url'),authenticatorData:assertionData.toString('base64url'),signature:signature.toString('base64url')}};
  assert.equal((await action('browser','confirm',unlock.ticket,{challenge:challenge.ticket,response:assertion})).status,200);
  assert.equal((await data(await action('native','native-status',unlock.ticket))).approved,true);
  }
  await authorize(unlock,1);
  assert.equal((await call('native','?folder='+folder)).status,200);
  assert.equal((await call('otherNative','?folder='+folder)).status,423);
  assert.equal((await call('browser','?folder='+folder)).status,423);
  assert.equal((await call('native','/secure/reset',{})).status,200);
  assert.equal((await call('native','?folder='+folder)).status,423);
  const revoked=await data(await action('native','native-request',undefined,{folder}));
  live=false;
  assert.equal((await action('browser','options',revoked.ticket)).status,404);
  live=true;
  await authorize(await data(await action('native','native-request',undefined,{folder})),2);
  assert.equal(handle.isFolderPasskey(id),true);
  const removed=await data(await call('native','/folders/'+folder+'?recursive=1',undefined,'DELETE'));
  assert.deepEqual(removed,{ok:true,folderCredentials:[id],credentialCleanup:'fixture-receipt'});
  assert.equal(handle.isFolderPasskey(id),false);
  assert.deepEqual(handle.folderCredentialIds('first'),[]);

});

test('a warm library thumbnail follows membership and never grants another session access',async t=>{
  const handler=createAccountFiles({database:':memory:',key:randomBytes(32),origin,
    accounts:{current:req=>({owner:req.headers.cookie==='other'?'other':'owner',hash:req.headers.cookie,expires}),allowsMutation:req=>req.headers.origin===origin}});
  const server=createServer((req,res)=>void handler(req,res,new URL(req.url,origin).pathname).catch(error=>res.writeHead(500).end(error.message))).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const call=(path,method='GET',body,cookie='first')=>fetch('http://127.0.0.1:'+server.address().port+'/account/files'+path,{
    signal:AbortSignal.timeout(6000),method,headers:{cookie,origin,'x-authnjs-request':'account-consent','content-type':'application/json'},body:body&&JSON.stringify(body)});
  const {id:folder}=await (await call('/folders','POST',{kind:'notes',name:'Notebook'})).json();
  assert.ok(folder);
  const {id}=await (await call('','POST',{folder,name:'sample.txt',content:Buffer.from('Preview text').toString('base64')})).json();
  assert.ok(id);
  const url='/'+id+'?thumbnail=1';
  const preview=await call(url);
  assert.equal(preview.status,200);
  assert.equal(preview.headers.get('cache-control'),'no-store');
  const data=await preview.json();
  assert.ok(data.preview);
  assert.deepEqual(await (await call(url,'GET',undefined,'second')).json(),data);
  assert.equal((await call(url,'GET',undefined,'other')).status,404);
  assert.equal((await call('/secure/configure','POST',{folder,method:'pin',pin:'123456'})).status,200);
  assert.equal((await call(url,'GET',undefined,'second')).status,404);
  assert.equal((await call('/secure/unlock','POST',{folder,pin:'123456'})).status,200);
  assert.equal((await call(url)).status,200);
  assert.equal((await call('/secure/reset','POST',{})).status,200);
  assert.equal((await call(url)).status,404);
});

test('photo libraries keep original image bytes and enforce the folder type on every write path',async t=>{
  const sharp=(await import('sharp')).default;
  const original=await sharp({create:{width:20,height:12,channels:3,background:'#2655a0'}}).withExif({IFD0:{Artist:'Synthetic fixture'},IFD2:{DateTimeOriginal:'2026:12:07 09:12:34'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'45/1 30/1 0/1',GPSLongitudeRef:'E',GPSLongitude:'9/1 15/1 0/1'}}).jpeg().toBuffer();
  const handler=createAccountFiles({database:':memory:',key:randomBytes(32),origin,
    accounts:{current:req=>({owner:req.headers.cookie==='fixture=other'?'other':'owner',hash:req.headers.cookie??'fixture=owner'}),allowsMutation:req=>req.headers.origin===origin}});
  const server=createServer((req,res)=>void handler(req,res,new URL(req.url,origin).pathname).catch(error=>res.writeHead(500).end(error.message))).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  const call=(path,method='GET',body,cookie='fixture=owner')=>fetch('http://127.0.0.1:'+server.address().port+'/account/files'+path,{method,headers:{cookie,origin,'x-authnjs-request':'account-consent','content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  const created=await call('/folders','POST',{kind:'photos',name:'Camera',secure:{method:'pin',pin:'123456'}});
  assert.equal(created.status,201,await created.clone().text());
  const {id:folder}=await created.json();
  assert.equal((await call('')).status,200);
  assert.equal((await call('?folder='+folder)).status,423);
  assert.equal((await call('/secure/unlock','POST',{folder,pin:'123456'})).status,200);
  const photo=await call('','POST',{name:'original.jpg',folder,content:original.toString('base64')});
  assert.equal(photo.status,201,await photo.clone().text());
  const {id}=await photo.json();
  assert.deepEqual(Buffer.from(await (await call('/'+id)).arrayBuffer()),original);
  const preview=await call('/'+id+'?preview=1');
  assert.equal(preview.status,200,await preview.clone().text());
  assert.equal((await sharp(Buffer.from((await preview.json()).preview,'base64')).metadata()).format,'jpeg');
  assert.equal((await call('/'+id+'?preview=1','GET',undefined,'fixture=other')).status,404);
  const full=await call('/'+id+'?preview=full');assert.equal(full.status,200);const fullDetails=await full.json();assert.equal(fullDetails.shootTime,'2026-12-07 09:12:34');assert.equal(fullDetails.location,'45.50000°, 9.25000°');
  assert.equal((await call('/'+id,'PATCH',{favorite:true},'fixture=other')).status,404);
  assert.equal((await call('/'+id,'PATCH',{favorite:true})).status,200);
  assert.equal((await (await call('?folder='+folder)).json()).files[0].favorite,true);
  assert.equal((await call('/'+id,'PATCH',{favorite:false})).status,200);
  assert.equal((await (await call('?folder='+folder)).json()).files[0].favorite,false);
  assert.equal((await call('/'+id+'?preview=full','GET',undefined,'fixture=other')).status,404);
  const crop=await call('/'+id,'PATCH',{mediaEdit:{kind:'crop',crop:{x:.1,y:.1,width:.5,height:.5}}});
  assert.equal(crop.status,201,await crop.clone().text());
  const cropped=(await crop.json()).id;
  const cropBytes=Buffer.from(await (await call('/'+cropped)).arrayBuffer());
  const croppedInfo=await sharp(cropBytes).metadata();
  assert.equal(croppedInfo.width,10);assert.equal(croppedInfo.height,6);
  assert.deepEqual(Buffer.from(await (await call('/'+id)).arrayBuffer()),original);
  assert.equal((await call('/'+id,'PATCH',{mediaEdit:{kind:'crop',crop:{x:.8,y:0,width:.5,height:1}}})).status,422);
  const {execFileSync}=await import('node:child_process');
  let video;
  try{video=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x48:r=10:d=2','-c:v','libx264','-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{timeout:10000,maxBuffer:1024*1024});}catch{}
  if(video){
    const uploaded=await call('','POST',{name:'movie.mp4',folder,content:video.toString('base64')});
    assert.equal(uploaded.status,201,await uploaded.clone().text());
    const videoId=(await uploaded.json()).id;
    const thumb=await call('/'+videoId+'?preview=1');
    assert.equal(thumb.status,200,await thumb.clone().text());
    assert.equal((await thumb.json()).duration,2);
    const ranged=await fetch('http://127.0.0.1:'+server.address().port+'/account/files/'+videoId+'?media=1',{headers:{cookie:'fixture=owner',range:'bytes=0-31'}});
    assert.equal(ranged.status,206);assert.deepEqual(Buffer.from(await ranged.arrayBuffer()),video.subarray(0,32));
    assert.equal((await call('/'+videoId+'?media=1','GET',undefined,'fixture=other')).status,404);
    const frame=await call('/'+videoId,'PATCH',{mediaEdit:{kind:'frame',time:1}});assert.equal(frame.status,201,await frame.clone().text());
    const trimmed=await call('/'+videoId,'PATCH',{mediaEdit:{kind:'trim',start:.2,end:1.2,crop:{x:0,y:0,width:.5,height:1}}});assert.equal(trimmed.status,201,await trimmed.clone().text());
    assert.deepEqual(Buffer.from(await (await call('/'+videoId)).arrayBuffer()),video);
  }
  assert.equal((await call('/folders/'+folder,'PATCH',{name:'Renamed'})).status,200);
  assert.equal((await call('/folders/'+folder,'PATCH',{kind:'regular'})).status,200);
  const nested=await call('/folders','POST',{folder,name:'Nested'});
  assert.equal(nested.status,201);
  assert.equal((await call('/folders/'+folder,'PATCH',{kind:'photos'})).status,409);
  assert.equal((await call('/folders/'+(await nested.json()).id,'DELETE',{})).status,200);
  const pending=await call('/uploads','POST',{folder,name:'pending.jpg',size:3});
  assert.equal(pending.status,201);
  assert.equal((await call('/folders/'+folder,'PATCH',{kind:'photos'})).status,409);
  assert.equal((await call('/uploads/'+(await pending.json()).id,'DELETE',{})).status,200);
  assert.equal((await (await call('?folder='+folder)).json()).breadcrumbs.at(-1).kind,undefined);
  const extra=await call('','POST',{folder,name:'not-photo.txt',content:'YWJj'});
  assert.equal(extra.status,201);
  assert.equal((await call('/folders/'+folder,'PATCH',{kind:'photos'})).status,422);
  assert.equal((await call('/'+(await extra.json()).id,'DELETE',{})).status,200);
  assert.equal((await call('/folders/'+folder,'PATCH',{kind:'photos'})).status,200);
  assert.deepEqual(Buffer.from(await (await call('/'+id)).arrayBuffer()),original);
  assert.equal((await (await call('?folder='+folder)).json()).breadcrumbs.at(-1).kind,'photos');
  assert.equal((await call('','POST',{folder,name:'fake.jpg',content:Buffer.from('not an image').toString('base64')})).status,422);
  assert.equal((await call('/folders','POST',{folder,name:'Subfolder'})).status,422);
  assert.equal((await call('/uploads','POST',{folder,name:'text.txt',size:3})).status,422);
  const upload=await call('/uploads','POST',{folder,name:'fake.jpg',size:3});
  const {id:transfer}=await upload.json();
  assert.equal((await call('/uploads/'+transfer,'PUT',{position:0,content:'YWJj'})).status,200);
  assert.equal((await call('/uploads/'+transfer,'POST',{})).status,422);
  const regular=await call('','POST',{name:'fake.jpg',content:'YWJj'});
  assert.equal((await call('/'+(await regular.json()).id,'PATCH',{folder})).status,422);
  assert.equal((await call('/secure/hide','POST',{folder,phrase:'fixture reveal phrase'})).status,200);
  await call('/secure/reset','POST',{});
  assert.ok(!(await (await call('')).json()).folders.some(f=>f.id===folder));
  assert.notEqual((await call('/'+id+'?preview=1')).status,200);
});

test('unified libraries auto-detect kind by bytes, reset when emptied, block mixed conversion, and enforce Manage <kind> libraries scopes',async()=>{
  const {libraryPermissions}=await import('./libraries.mjs');
  assert.equal(libraryPermissions.manage_photo_libraries[0],'Manage photo libraries');
  const sharp=(await import('sharp')).default;
  const jpg=await sharp({create:{width:12,height:10,channels:3,background:{r:10,g:80,b:200}}}).jpeg().toBuffer();
  const pdf=Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
  const wav=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WAVEfmt '),Buffer.alloc(16)]);
  const mp3=Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00'),Buffer.alloc(16)]);
  const note=Buffer.from('# Title\nBody\n');
  const grants=new Map([
    ['write-only',{owner:'first',client:'app-a',scopes:['files_read','files_write']}],
    ['photo-mgr',{owner:'first',client:'app-a',scopes:['files_read','manage_photo_libraries']}],
    ['music-mgr',{owner:'first',client:'app-a',scopes:['files_read','manage_music_libraries']}],
  ]);
  const handle=createAccountFiles({
    database:':memory:',key:randomBytes(32),origin,
    accounts:{current(req){const h=/fixture=(\w+)/.exec(req.headers.cookie??'');return h?{owner:h[1]}:null;}},
    fileAccess:async(token,reqScopes)=>{
      const g=grants.get(token);
      if(!g)return null;
      return reqScopes.some(s=>g.scopes.includes(s))?{owner:g.owner,client:g.client,scopes:new Set(g.scopes)}:null;
    },
  });
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const call=(path,method='GET',body,cookie='fixture=first')=>fetch(base+'/account/files'+path,{
      method,headers:{cookie,origin,'x-authnjs-request':'account-consent','content-type':'application/json'},
      body:body?JSON.stringify(body):undefined,
    });
    const app=(path,method='GET',token='write-only',body)=>fetch(base+'/v1/files'+path,{
      method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:body?JSON.stringify(body):undefined,
    });

    // Music favorites remain personal account metadata.
    {
      const libraryResponse=await call(
        '/folders','POST',{
          name:'Music favorites fixture',
          kind:'library'
        }
      );
      assert.equal(
        libraryResponse.status,201,
        await libraryResponse.clone().text()
      );

      const musicFolder=(await libraryResponse.json()).id;

      const uploaded=await call('','POST',{
        folder:musicFolder,
        name:'favorite-fixture.mp3',
        content:mp3.toString('base64')
      });

      assert.equal(
        uploaded.status,201,
        await uploaded.clone().text()
      );

      const song=(await uploaded.json()).id;

      const listing=async()=>{
        const result=await call('?folder='+musicFolder);
        assert.equal(result.status,200);
        return result.json();
      };

      assert.equal(
        (await listing()).breadcrumbs.at(-1).kind,
        'music'
      );

      assert.equal(
        (await listing()).files.find(file=>file.id===song).favorite,
        false
      );

      assert.equal(
        (await call('/'+song,'PATCH',{favorite:true})).status,
        200
      );

      assert.equal(
        (await listing()).files.find(file=>file.id===song).favorite,
        true
      );

      assert.equal(
        (await call('/'+song,'PATCH',{favorite:'yes'})).status,
        422
      );

      const delegatedList=await (await app('?folder='+musicFolder)).json();
      assert.equal(delegatedList.files.find(file=>file.id===song).favorite,true);
      assert.equal((await (await app('/'+song+'?metadata=1')).json()).favorite,true);

      for(const token of ['write-only','music-mgr','photo-mgr']){
        const denied=await app(
          '/'+song,'PATCH',token,{favorite:false}
        );

        assert.ok(
          [403,404].includes(denied.status),
          'Delegated favorite mutation must be denied'
        );
      }

      assert.equal(
        (await listing()).files.find(file=>file.id===song).favorite,
        true
      );

      assert.equal(
        (await call('/'+song,'PATCH',{favorite:false})).status,
        200
      );

      assert.equal(
        (await listing()).files.find(file=>file.id===song).favorite,
        false
      );

      assert.equal(
        (await call('/'+song,'DELETE',{})).status,
        200
      );

      assert.equal((await listing()).files.length,0);

      assert.equal(
        (await call('/folders/'+musicFolder,'DELETE',{})).status,
        200
      );

      console.log(
        'Verified personal music favorites and delegated access denial.'
      );
    }


    // Each individual library has an independent favorite
    // list, including libraries of the same kind.
    {
      const fixtures=[
        ['photos','fixture.jpg',jpg],
        ['music','fixture.mp3',mp3],
        ['recordings','fixture.wav',wav],
        ['notes','fixture.md',note],
        ['pdfs','fixture.pdf',pdf],
        ['code','fixture.js',Buffer.from('const value=42;\n')],
        ['zip','fixture.zip',Buffer.concat([
          Buffer.from([0x50,0x4b,0x05,0x06]),
          Buffer.alloc(18)
        ])]
      ];

      async function createLibrary(name){
        const result=await call('/folders','POST',{
          name,kind:'library'
        });

        assert.equal(
          result.status,201,
          await result.clone().text()
        );

        return (await result.json()).id;
      }

      async function upload(folder,name,bytes){
        const result=await call('','POST',{
          folder,name,content:bytes.toString('base64')
        });

        assert.equal(
          result.status,201,
          await result.clone().text()
        );

        return (await result.json()).id;
      }

      async function listing(folder){
        const result=await call('?folder='+folder);

        assert.equal(result.status,200);

        return result.json();
      }

      async function favorite(folder,id){
        return (await listing(folder)).files.find(
          file=>file.id===id
        )?.favorite;
      }

      for(const [kind,name,bytes] of fixtures){
        const first=await createLibrary(kind+' favorites A');
        const second=await createLibrary(kind+' favorites B');

        const firstFile=await upload(first,'a-'+name,bytes);
        const secondFile=await upload(second,'b-'+name,bytes);

        assert.equal(
          (await listing(first)).breadcrumbs.at(-1).kind,
          kind
        );

        assert.equal(await favorite(first,firstFile),false);
        assert.equal(await favorite(second,secondFile),false);

        assert.equal(
          (await call('/'+firstFile,'PATCH',{favorite:true})).status,
          200
        );

        assert.equal(await favorite(first,firstFile),true);
        assert.equal(await favorite(second,secondFile),false);

        assert.equal(
          await favorite(second,firstFile),undefined
        );

        assert.equal(
          (await call(
            '/'+firstFile,'PATCH',
            {favorite:false},'fixture=other'
          )).status,
          404
        );

        assert.equal(await favorite(first,firstFile),true);

        // A rename must preserve the existing association.
        assert.equal(
          (await call(
            '/'+firstFile,'PATCH',{name:'renamed-'+name}
          )).status,
          200
        );

        assert.equal(await favorite(first,firstFile),true);

        // Moving to the same folder is not a new membership.
        assert.equal(
          (await call(
            '/'+firstFile,'PATCH',{folder:first}
          )).status,
          200
        );

        assert.equal(await favorite(first,firstFile),true);

        // A real move does not favorite the file in another
        // library. The old association must disappear.
        assert.equal(
          (await call(
            '/'+firstFile,'PATCH',{folder:second}
          )).status,
          200
        );

        assert.equal(
          await favorite(first,firstFile),undefined
        );

        assert.equal(
          await favorite(second,firstFile),false
        );

        assert.equal(
          await favorite(second,secondFile),false
        );

        assert.equal(
          (await call(
            '/'+firstFile,'PATCH',{favorite:true}
          )).status,
          200
        );

        assert.equal(
          await favorite(second,firstFile),true
        );

        assert.equal(
          (await call(
            '/'+firstFile,'PATCH',{favorite:false}
          )).status,
          200
        );

        assert.equal(
          await favorite(second,firstFile),false
        );

        assert.equal(
          (await call(
            '/'+firstFile,'DELETE',{}
          )).status,
          200
        );

        assert.equal(
          (await call(
            '/'+secondFile,'DELETE',{}
          )).status,
          200
        );

        assert.equal(
          (await call(
            '/folders/'+first,'DELETE',{}
          )).status,
          200
        );

        assert.equal(
          (await call(
            '/folders/'+second,'DELETE',{}
          )).status,
          200
        );

        console.log(
          'Independent library favorite associations verified:',
          kind
        );
      }
    }

    // Empty generic library adopts first uploaded file kind and resets when emptied.
    const lib=(await (await call('/folders','POST',{name:'Unified',kind:'library'})).json()).id;
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'library');
    const upPdf=await call('','POST',{name:'book.pdf',folder:lib,content:pdf.toString('base64')});
    assert.equal(upPdf.status,201);
    const pdfId=(await upPdf.json()).id;
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'pdfs');
    assert.equal((await call('','POST',{name:'song.mp3',folder:lib,content:mp3.toString('base64')})).status,422);
    const rangedPdf=await fetch(base+'/account/files/'+pdfId+'?media=1',{headers:{cookie:'fixture=first',range:'bytes=0-4'}});
    assert.equal(rangedPdf.status,206);
    assert.equal(await rangedPdf.text(),'%PDF-');
    assert.equal((await call('/'+pdfId,'DELETE',{})).status,200);
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'library');

    const upWav=await call('','POST',{name:'memo.wav',folder:lib,content:wav.toString('base64')});
    assert.equal(upWav.status,201);
    const wavId=(await upWav.json()).id;
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'recordings');
    assert.equal((await call('/'+wavId,'DELETE',{})).status,200);
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'library');

    const upNote=await call('','POST',{name:'ideas.md',folder:lib,content:note.toString('base64')});
    assert.equal(upNote.status,201);
    const noteId=(await upNote.json()).id;
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'notes');
    assert.equal((await (await call('/'+noteId+'?text=1')).json()).content,'# Title\nBody\n');
    assert.equal((await call('/'+noteId,'PATCH',{text:'# Updated\n'})).status,200);
    assert.equal((await (await call('/'+noteId+'?text=1')).json()).content,'# Updated\n');

    // Finder uploads reserve, stream chunks and commit. The commit enforces the
    // library's kind and rejects a different type without leaving a transfer.
    assert.equal((await call('','POST',{name:'finder.png',folder:lib,content:jpg.toString('base64')})).status,422);
    assert.equal((await call('/'+noteId,'DELETE',{})).status,200);
    assert.equal((await (await call('?folder='+lib)).json()).breadcrumbs.at(-1).kind,'library');
    const reserved=await call('/uploads','POST',{name:'finder.pdf',size:pdf.length,folder:lib});
    assert.equal(reserved.status,201);
    const finderId=(await reserved.json()).id;
    assert.equal((await call('/uploads/'+finderId,'PUT',{position:0,content:pdf.toString('base64')})).status,200);
    const committed=await call('/uploads/'+finderId,'POST',{});
    assert.equal(committed.status,201);
    const committedBody=await committed.json();
    assert.equal(committedBody.folderKind,'pdfs');
    assert.equal(committedBody.libraryAdoption,undefined,'Regular uploads do not get a mount receipt.');
    assert.equal((await call('/'+committedBody.id,'DELETE',{})).status,200);

    // Mixed regular folder blocks conversion with warning footprint and succeeds once clean.
    const mixed=(await (await call('/folders','POST',{name:'Mixed'})).json()).id;
    await call('','POST',{name:'a.txt',folder:mixed,content:note.toString('base64')});
    const mPdf=await (await call('','POST',{name:'b.pdf',folder:mixed,content:pdf.toString('base64')})).json();
    const mixedListing=await (await call('?folder='+mixed)).json();
    assert.match(mixedListing.breadcrumbs.at(-1).convertError,/mixed file types/i);
    assert.equal((await call('/folders/'+mixed,'PATCH',{kind:'library'})).status,422);
    assert.equal((await call('/'+mPdf.id,'DELETE',{})).status,200);
    assert.equal((await (await call('?folder='+mixed)).json()).breadcrumbs.at(-1).convertError,undefined);
    const conv=await call('/folders/'+mixed,'PATCH',{kind:'library'});
    assert.equal(conv.status,200);
    assert.equal((await conv.json()).kind,'notes');

    // Delegated OAuth permissions: files_write alone cannot manage photo libraries; manage_photo_libraries can.
    assert.equal((await app('/folders','POST','write-only',{name:'Photos',kind:'photos'})).status,403);
    assert.equal((await app('/folders','POST','music-mgr',{name:'Photos',kind:'photos'})).status,403);
    const delegatedLibRes=await app('/folders','POST','photo-mgr',{name:'Photos',kind:'photos'});
    assert.equal(delegatedLibRes.status,201);
    const photoLib=(await delegatedLibRes.json()).id;
    assert.equal((await app('/folders/'+photoLib,'PATCH','write-only',{name:'Hack'})).status,403);
    assert.equal((await app('/folders/'+photoLib,'PATCH','photo-mgr',{name:'Camera Roll'})).status,200);
    const pUp=await app('','POST','photo-mgr',{name:'pic.jpg',folder:photoLib,content:jpg.toString('base64')});
    assert.equal(pUp.status,201);
    const pId=(await pUp.json()).id;
    assert.equal((await app('/'+pId,'PATCH','write-only',{favorite:true})).status,403);
    assert.equal((await app('/'+pId,'PATCH','photo-mgr',{favorite:true})).status,200);
    assert.equal((await app('/'+pId,'PATCH','write-only',{mediaEdit:{kind:'crop',crop:{x:0,y:0,width:.5,height:.5}}})).status,403);
    assert.equal((await app('/'+pId,'PATCH','photo-mgr',{mediaEdit:{kind:'crop',crop:{x:0,y:0,width:.5,height:.5}}})).status,201);
    assert.equal((await app('/folders/'+photoLib,'PATCH','write-only',{kind:'regular'})).status,403);
    assert.equal((await app('/folders/'+photoLib,'PATCH','photo-mgr',{kind:'regular'})).status,200);
    assert.equal((await app('/folders/'+photoLib,'PATCH','photo-mgr',{kind:'library'})).status,200);
    assert.equal((await app('/folders/'+photoLib+'?recursive=1','DELETE','write-only')).status,403);
    assert.equal((await app('/folders/'+photoLib+'?recursive=1','DELETE','photo-mgr')).status,200);
  }finally{
    await new Promise(resolve=>server.close(resolve));
  }
});


test('Finder batches preserve encrypted bytes and roll back invalid chunks',async t=>{
  const accounts={
    current:req=>req.headers.cookie
      ?{owner:'owner',hash:'session'}
      :null,
    allowsMutation:req=>req.headers.origin===origin
  };

  const handler=createAccountFiles({
    database:':memory:',
    key:randomBytes(32),
    accounts,
    origin
  });

  const server=createServer(
    (req,res)=>void handler(
      req,res,new URL(req.url,origin).pathname
    )
  ).listen(0,'127.0.0.1');

  await once(server,'listening');

  t.after(()=>new Promise(
    resolve=>server.close(resolve)
  ));

  const base='http://127.0.0.1:'+
    server.address().port+'/account/files';

  const call=(path,method='GET',body,mount)=>fetch(
    base+path,{
      method,
      headers:{
        cookie:'fixture=account',
        origin,
        'x-authnjs-request':'account-consent',
        'content-type':'application/json',
        ...(mount?{'x-xid-finder-mount':mount}:{})
      },
      body:body===undefined
        ?undefined:JSON.stringify(body)
    }
  );

  const mount=(await(
    await call('/finder','POST',{action:'start'})
  ).json()).token;

  assert.equal(typeof mount,'string');

  const chunkSize=512*1024;
  const bytes=randomBytes(chunkSize*2+17);

  const created=await call(
    '/uploads','POST',{
      name:'batch-fixture.bin',
      size:bytes.length
    },
    mount
  );

  assert.equal(
    created.status,201,
    await created.clone().text()
  );

  const transfer=await created.json();

  assert.equal(transfer.chunkSize,chunkSize);
  assert.equal(transfer.maxBatchChunks,4);

  const route='/uploads/'+transfer.id;

  const chunks=[
    {
      position:0,
      content:bytes.subarray(
        0,chunkSize
      ).toString('base64')
    },
    {
      position:chunkSize,
      content:bytes.subarray(
        chunkSize,chunkSize*2
      ).toString('base64')
    },
    {
      position:chunkSize*2,
      content:bytes.subarray(
        chunkSize*2
      ).toString('base64')
    }
  ];

  const received=async()=>{
    const result=await call(
      route,'GET',undefined,mount
    );

    assert.equal(result.status,200);

    return (await result.json()).received;
  };

  assert.equal(await received(),0);

  // The first chunk is valid, but the second is not.
  // Both must be rolled back together.

  const invalid=await call(
    route,'PUT',{
      chunks:[
        chunks[0],
        {
          position:chunkSize,
          content:'YQ=='
        }
      ]
    },
    mount
  );

  assert.equal(
    invalid.status,422,
    await invalid.clone().text()
  );

  assert.equal(await received(),0);

  // Retrying the first chunk proves that the rollback
  // removed the encrypted chunk as well as its offset.

  const first=await call(
    route,'PUT',{
      chunks:chunks.slice(0,2)
    },
    mount
  );

  assert.equal(
    first.status,200,
    await first.clone().text()
  );

  assert.equal(
    (await first.json()).received,
    chunkSize*2
  );

  assert.equal(await received(),chunkSize*2);

  // A repeated identical batch must not duplicate
  // content or change the received offset.

  const replay=await call(
    route,'PUT',{
      chunks:chunks.slice(0,2)
    },
    mount
  );

  assert.equal(replay.status,200);

  assert.equal(
    (await replay.json()).received,
    chunkSize*2
  );

  // A transfer cannot commit before every byte exists.

  assert.equal(
    (await call(
      route,'POST',{},mount
    )).status,
    409
  );

  const last=await call(
    route,'PUT',chunks[2],mount
  );

  assert.equal(last.status,200);

  assert.equal(
    (await last.json()).received,
    bytes.length
  );

  const committed=await call(
    route,'POST',{},mount
  );

  assert.equal(
    committed.status,201,
    await committed.clone().text()
  );

  assert.equal(
    (await committed.json()).id,
    transfer.id
  );

  const downloaded=await call(
    '/'+transfer.id
  );

  assert.equal(downloaded.status,200);

  assert.deepEqual(
    Buffer.from(await downloaded.arrayBuffer()),
    bytes
  );

  // Ordinary account uploads are not granted the
  // Finder-specific batch capability.

  const ordinary=await call(
    '/uploads','POST',{
      name:'ordinary-fixture.txt',
      size:3
    }
  );

  assert.equal(ordinary.status,201);

  const ordinaryTransfer=await ordinary.json();

  assert.equal(
    ordinaryTransfer.maxBatchChunks,
    undefined
  );

  const ordinaryRoute='/uploads/'+ordinaryTransfer.id;

  assert.equal(
    (await call(
      ordinaryRoute,'PUT',{
        chunks:[
          {
            position:0,
            content:'YWJj'
          }
        ]
      }
    )).status,
    422
  );

  assert.equal(
    (await call(
      ordinaryRoute,'PUT',{
        position:0,
        content:'YWJj'
      }
    )).status,
    200
  );

  assert.equal(
    (await call(
      ordinaryRoute,'POST',{}
    )).status,
    201
  );

  // Use the ordinary library creation and upload
  // routes to establish a genuine Notes library.

  const folderResponse=await call(
    '/folders','POST',{
      name:'Finder library validation fixture',
      kind:'library'
    }
  );

  assert.equal(folderResponse.status,201);

  const folder=(await folderResponse.json()).id;

  const note=await call(
    '','POST',{
      folder,
      name:'existing.md',
      content:Buffer.from(
        '# Notes fixture'
      ).toString('base64')
    }
  );

  assert.equal(
    note.status,201,
    await note.clone().text()
  );

  const listing=await call(
    '?folder='+folder
  );

  assert.equal(
    (await listing.json()).breadcrumbs.at(-1).kind,
    'notes'
  );

  // The first submitted chunk of an incompatible file
  // must be rejected before the final commit request.

  const badTransfer=await call(
    '/uploads','POST',{
      name:'incompatible.md',
      size:32,
      folder
    },
    mount
  );

  assert.equal(badTransfer.status,201);

  const badId=(await badTransfer.json()).id;
  const badRoute='/uploads/'+badId;

  const rejected=await call(
    badRoute,'PUT',{
      position:0,
      content:Buffer.alloc(32).toString('base64')
    },
    mount
  );

  assert.equal(
    rejected.status,422,
    await rejected.clone().text()
  );

  const rejectedState=await call(
    badRoute,'GET',undefined,mount
  );

  assert.equal(
    (await rejectedState.json()).received,
    0
  );

  assert.equal(
    (await call(
      badRoute,'DELETE',undefined,mount
    )).status,
    200
  );

  const finalListing=await call(
    '?folder='+folder
  );

  assert.deepEqual(
    (await finalListing.json()).files.map(
      file=>file.name
    ),
    ['existing.md']
  );

  console.log(
    'Verified real Finder batch storage, rollback, replay, '+
    'legacy compatibility and early library rejection.'
  );
});


test('Library favorites migrate existing memberships without duplication',async t=>{
  const {DatabaseSync}=await import('./fixtures/database.mjs');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const sharp=(await import('sharp')).default;

  const directory=await mkdtemp(
    join(tmpdir(),'xid-favorite-migration-')
  );

  const database=join(directory,'account-files.sqlite');
  const key=randomBytes(32);
  const servers=[];

  t.after(async()=>{
    for(const server of servers){
      server.closeAllConnections();
      await new Promise(resolve=>server.close(resolve));
    }

    await rm(directory,{recursive:true,force:true});
  });

  const accounts={
    current:req=>({
      owner:req.headers.cookie==='fixture=other'
        ?'other':'owner',
      hash:req.headers.cookie??'fixture=owner'
    }),
    allowsMutation:req=>req.headers.origin===origin
  };

  async function start(){
    const handler=createAccountFiles({
      database,key,accounts,origin
    });

    const server=createServer((req,res)=>{
      void handler(
        req,res,new URL(req.url,origin).pathname
      ).catch(error=>{
        if(!res.headersSent)
          res.writeHead(500).end(error.message);
        else
          res.destroy();
      });
    }).listen(0,'127.0.0.1');

    servers.push(server);
    await once(server,'listening');

    return (
      path,
      method='GET',
      body,
      cookie='fixture=owner'
    )=>fetch(
      'http://127.0.0.1:'+server.address().port+
      '/account/files'+path,
      {
        method,
        headers:{
          cookie,origin,
          'x-authnjs-request':'account-consent',
          'content-type':'application/json'
        },
        body:body===undefined
          ?undefined:JSON.stringify(body)
      }
    );
  }

  let call=await start();

  async function createLibrary(name,kind){
    const result=await call('/folders','POST',{
      name,kind
    });

    assert.equal(
      result.status,201,
      await result.clone().text()
    );

    return (await result.json()).id;
  }

  async function upload(folder,name,bytes){
    const result=await call('','POST',{
      folder,name,content:bytes.toString('base64')
    });

    assert.equal(
      result.status,201,
      await result.clone().text()
    );

    return (await result.json()).id;
  }

  async function favorite(folder,id){
    const result=await call('?folder='+folder);

    assert.equal(result.status,200);

    return (await result.json()).files.find(
      file=>file.id===id
    )?.favorite;
  }

  const jpg=await sharp({
    create:{
      width:12,height:10,
      channels:3,background:'#2655a0'
    }
  }).jpeg().toBuffer();

  const mp3=Buffer.concat([
    Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00'),
    Buffer.alloc(16)
  ]);

  const photos=await createLibrary('Photos fixture','photos');
  const music=await createLibrary('Music fixture','music');
  const otherMusic=await createLibrary('Another music library','music');
  const notes=await createLibrary('Notes fixture','notes');

  const photo=await upload(photos,'photo.jpg',jpg);
  const song=await upload(music,'song.mp3',mp3);
  const otherSong=await upload(otherMusic,'other.mp3',mp3);
  const note=await upload(notes,'note.md',Buffer.from('# Fixture\n'));

  for(const id of [photo,song]){
    const result=await call('/'+id,'PATCH',{favorite:true});

    assert.equal(result.status,200);
  }

  // Reconstruct the legacy metadata schema in this
  // disposable fixture database only. Never operate
  // on a production database.
  {
    const db=new DatabaseSync(database);

    try{
      db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;');

      for(const name of [
        'user_photo_favorites_membership_insert',
        'user_photo_favorites_membership_delete',
        'user_music_favorites_membership_insert',
        'user_music_favorites_membership_delete',
        'user_favorite_membership_removed'
      ]){
        db.exec('DROP TRIGGER IF EXISTS '+name);
      }

      db.exec(`
        DROP TABLE user_library_favorites;
        DROP INDEX user_file_membership;
        COMMIT;
      `);

      assert.equal(
        db.prepare(
          'SELECT count(*) AS total FROM user_photo_favorites'
        ).get().total,1
      );

      assert.equal(
        db.prepare(
          'SELECT count(*) AS total FROM user_music_favorites'
        ).get().total,1
      );
    }finally{
      db.close();
    }
  }

  // Opening the database with the new runtime must
  // migrate existing legacy favorites automatically.
  call=await start();

  assert.equal(await favorite(photos,photo),true);
  assert.equal(await favorite(music,song),true);
  assert.equal(await favorite(otherMusic,otherSong),false);
  assert.equal(await favorite(notes,note),false);

  assert.equal(
    (await call('/'+note,'PATCH',{favorite:true})).status,
    200
  );

  // A second initialization must not duplicate rows
  // or discard favorites for newly supported kinds.
  call=await start();

  assert.equal(await favorite(photos,photo),true);
  assert.equal(await favorite(music,song),true);
  assert.equal(await favorite(notes,note),true);

  {
    const db=new DatabaseSync(database);

    try{
      db.exec('PRAGMA foreign_keys=ON;');

      assert.equal(
        db.prepare(
          'SELECT count(*) AS total FROM user_library_favorites'
        ).get().total,3
      );

      // Exercise the compatibility triggers using
      // the original legacy-table mutation protocol.
      db.prepare(
        'DELETE FROM user_music_favorites WHERE file=?'
      ).run(song);
    }finally{
      db.close();
    }
  }

  assert.equal(await favorite(music,song),false);
  assert.equal(await favorite(photos,photo),true);

  {
    const db=new DatabaseSync(database);

    try{
      db.exec('PRAGMA foreign_keys=ON;');

      db.prepare(
        'INSERT INTO user_music_favorites VALUES(?)'
      ).run(song);
    }finally{
      db.close();
    }
  }

  assert.equal(await favorite(music,song),true);

  assert.equal(
    (await call(
      '/'+song,'PATCH',{folder:otherMusic}
    )).status,
    200
  );

  assert.equal(await favorite(music,song),undefined);
  assert.equal(await favorite(otherMusic,song),false);
  assert.equal(await favorite(otherMusic,otherSong),false);

  assert.equal(
    (await call('/'+song,'PATCH',{favorite:true})).status,
    200
  );

  assert.equal(
    (await call(
      '/'+song,'PATCH',{favorite:false},'fixture=other'
    )).status,
    404
  );

  assert.equal(await favorite(otherMusic,song),true);

  assert.equal(
    (await call(
      '/folders/'+notes,'PATCH',{kind:'regular'}
    )).status,
    200
  );

  assert.equal(
    (await call(
      '/folders/'+notes,'PATCH',{kind:'library'}
    )).status,
    200
  );

  assert.equal(await favorite(notes,note),false);

  // Reopening the database must never revive the
  // favorite removed by a move or conversion.
  call=await start();

  assert.equal(await favorite(notes,note),false);
  assert.equal(await favorite(otherMusic,song),true);
  assert.equal(await favorite(photos,photo),true);

  const db=new DatabaseSync(database);

  try{
    db.exec('PRAGMA foreign_keys=ON;');

    assert.deepEqual(
      db.prepare(
        'PRAGMA foreign_key_check(user_library_favorites)'
      ).all(),[]
    );

    const associations=db.prepare(`
      SELECT owner,library,file,kind
      FROM user_library_favorites
      ORDER BY file
    `).all();

    assert.equal(associations.length,2);

    assert.ok(associations.some(row=>
      row.owner==='owner'&&
      row.library===photos&&
      row.file===photo&&
      row.kind==='photos'
    ));

    assert.ok(associations.some(row=>
      row.owner==='owner'&&
      row.library===otherMusic&&
      row.file===song&&
      row.kind==='music'
    ));

    console.log(
      'Verified legacy favorites migration, repeated startup, '+
      'compatibility writes, membership isolation and foreign keys.'
    );
  }finally{
    db.close();
  }
});


test('Finder accepts a real MP3 without optional ID3 tags',async t=>{
  const {gunzipSync}=await import('node:zlib');
  const {detectLibraryFile}=await import('./libraries.mjs');

  // Actual MPEG audio generated from silence using
  // libmp3lame, with ID3v1, ID3v2 and Xing tags disabled.
  // Embedded fixture avoids requiring ffmpeg for this test.
  const bytes=gunzipSync(Buffer.from(
    'H4sIAAAAAAAC//v/2eEIAwMDsweQYPBx9HU11jM0MAiFAyxCZIH/n52ORMPswaaAehY5HFmCxyJqemjxqIdo4CFqAYIeohYAAOfoEspEAwAA',
    'base64'
  ));

  assert.equal(bytes.length,836);

  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    '0f6973ad38fbf258b7d03f9be585b2c898a82ac99e5fc5a46b01388f139177e3'
  );

  assert.notEqual(
    bytes.subarray(0,3).toString('ascii'),
    'ID3'
  );

  assert.notEqual(
    bytes.subarray(-128,-125).toString('ascii'),
    'TAG'
  );

  assert.deepEqual(
    detectLibraryFile(bytes,'tagless.mp3'),
    {kind:'music',mime:'audio/mpeg'}
  );

  const accounts={
    current:req=>req.headers.cookie
      ?{owner:'owner',hash:'session'}
      :null,

    allowsMutation:req=>req.headers.origin===origin
  };

  const handler=createAccountFiles({
    database:':memory:',
    key:randomBytes(32),
    accounts,
    origin
  });

  const server=createServer((req,res)=>
    void handler(req,res,new URL(req.url,origin).pathname)
  ).listen(0,'127.0.0.1');

  await once(server,'listening');

  t.after(()=>new Promise(
    resolve=>server.close(resolve)
  ));

  const base='http://127.0.0.1:'+
    server.address().port+'/account/files';

  const call=(path,method='GET',body,mount)=>
    fetch(base+path,{
      method,
      headers:{
        cookie:'fixture=account',
        origin,
        'x-authnjs-request':'account-consent',
        'content-type':'application/json',
        ...(mount?{'x-xid-finder-mount':mount}:{})
      },
      body:body===undefined
        ?undefined:JSON.stringify(body)
    });

  const created=await call('/folders','POST',{
    name:'Tagless music fixture',
    kind:'library'
  });

  assert.equal(
    created.status,201,
    await created.clone().text()
  );

  const folder=(await created.json()).id;

  const start=await call('/finder','POST',{
    action:'start'
  });

  assert.equal(start.status,200);

  const mount=(await start.json()).token;

  assert.ok(mount);

  async function upload(name){
    const reserved=await call('/uploads','POST',{
      name,
      folder,
      size:bytes.length
    },mount);

    assert.equal(
      reserved.status,201,
      await reserved.clone().text()
    );

    const transfer=(await reserved.json()).id;

    const chunk=await call(
      '/uploads/'+transfer,
      'PUT',{
        position:0,
        content:bytes.toString('base64')
      },mount
    );

    assert.equal(
      chunk.status,200,
      await chunk.clone().text()
    );

    const committed=await call(
      '/uploads/'+transfer,
      'POST',{},mount
    );

    assert.equal(
      committed.status,201,
      await committed.clone().text()
    );

    const result=await committed.json();

    assert.equal(result.id,transfer);

    return result.id;
  }

  // First upload determines the untyped library's kind.
  const first=await upload('tagless.mp3');

  // Second upload enters the now-specialized Music library.
  const second=await upload('another-tagless.mp3');

  for(const scope of [undefined,mount]){
    const response=await call(
      '?folder='+folder,'GET',undefined,scope
    );

    assert.equal(response.status,200);

    const listing=await response.json();

    if(scope===undefined){
      // The ordinary account listing includes breadcrumbs
      // and the library's detected kind.
      assert.ok(Array.isArray(listing.breadcrumbs));

      assert.equal(
        listing.breadcrumbs.at(-1).kind,
        'music'
      );
    }else{
      // Finder intentionally receives a restricted
      // listing without account navigation metadata.
      assert.equal(listing.finder,true);
      assert.equal(listing.breadcrumbs,undefined);
    }

    assert.ok(Array.isArray(listing.files));

    for(const id of [first,second]){
      const file=listing.files.find(item=>item.id===id);

      assert.ok(file,'Committed MP3 disappeared from listing');
      assert.equal(file.size,bytes.length);
    }
  }

  for(const id of [first,second]){
    const downloaded=await call('/'+id);

    assert.equal(downloaded.status,200);

    assert.deepEqual(
      Buffer.from(await downloaded.arrayBuffer()),
      bytes
    );

    const media=await call('/'+id+'?media=1');

    assert.equal(media.status,200);

    assert.match(
      media.headers.get('content-type')??'',
      /^audio\/mpeg\b/
    );

    assert.deepEqual(
      Buffer.from(await media.arrayBuffer()),
      bytes
    );

    const partial=await fetch(
      base+'/'+id+'?media=1',{
        headers:{
          cookie:'fixture=account',
          range:'bytes=0-63'
        }
      }
    );

    assert.equal(partial.status,206);

    assert.match(
      partial.headers.get('content-type')??'',
      /^audio\/mpeg\b/
    );

    assert.equal(
      partial.headers.get('content-range'),
      'bytes 0-63/'+bytes.length
    );

    assert.deepEqual(
      Buffer.from(await partial.arrayBuffer()),
      bytes.subarray(0,64)
    );

    const anonymous=await fetch(
      base+'/'+id+'?media=1'
    );

    assert.equal(anonymous.status,401);

    await anonymous.arrayBuffer();
  }

  console.log(
    'Verified tagless MPEG classification, Finder commit, '+
    'Music library persistence and audio-only streaming.'
  );
});

test('AirPlay capability grants only one authorized video',async t=>{
  let active=true;

  const native={
    owner:'owner',
    hash:'session-fixture'
  };

  const browser={
    owner:'owner',
    hash:'browser-fixture'
  };

  let browserActive=true;

  const identity={
    current:req=>{
      if(active&&
         req.headers.authorization==='Bearer fixture')
        return native;

      if(browserActive&&
         req.headers.cookie==='fixture=browser')
        return browser;

      return null;
    },
    nativeCurrent:req=>
      active&&
      req.headers.authorization==='Bearer fixture'&&
      req.headers['x-authnjs-native']==='account-manager'
        ?native:null,
    allowsMutation:req=>
      req.headers.authorization==='Bearer fixture'||
      req.headers.origin===origin,

    sessionActive:(owner,hash)=>
      owner==='owner'&&(
        active&&hash===native.hash||
        browserActive&&hash===browser.hash
      )
  };

  const handle=createAccountFiles({
    database:':memory:',
    key:randomBytes(32),
    accounts:identity,
    origin
  });

  const server=createServer((req,res)=>{
    void handle(
      req,res,new URL(req.url,origin).pathname
    ).catch(()=>{
      if(!res.headersSent)res.writeHead(500);
      res.end();
    });
  }).listen(0,'127.0.0.1');

  await once(server,'listening');

  t.after(()=>new Promise(resolve=>
    server.close(resolve)
  ));

  const base='http://127.0.0.1:'+server.address().port;

  const call=(path,method='GET',body)=>
    fetch(base+'/account/files'+path,{
      method,
      headers:{
        authorization:'Bearer fixture',
        'x-authnjs-native':'account-manager',
        'x-authnjs-request':'account-consent',
        'content-type':'application/json'
      },
      ...(body!==undefined
        ?{body:JSON.stringify(body)}
        :{})
    });

  const folderResponse=await call(
    '/folders','POST',{
      kind:'photos',name:'Videos'
    }
  );

  assert.equal(
    folderResponse.status,201,
    await folderResponse.clone().text()
  );

  const {id:folder}=await folderResponse.json();

  // Classification fixture, not a decodable movie.
  const bytes=Buffer.concat([
    Buffer.from([0,0,0,24]),
    Buffer.from('ftypisom'),
    Buffer.alloc(64,123)
  ]);

  const upload=await call('','POST',{
    name:'video.mp4',
    folder,
    content:bytes.toString('base64')
  });

  assert.equal(
    upload.status,201,
    await upload.clone().text()
  );

  const {id}=await upload.json();

  const route='/'+id+'?airplay=1';

  const issue=async()=>{
    const result=await call(route,'POST',{});

    assert.equal(
      result.status,201,
      await result.clone().text()
    );

    return result.json();
  };

  const grant=await issue();

  assert.match(grant.grant,/^[A-Za-z0-9_-]{43}$/);

  assert.equal(
    grant.path,'/airplay-media/'+grant.grant
  );

  const download=await fetch(base+grant.path);

  assert.equal(download.status,200);

  assert.deepEqual(
    Buffer.from(await download.arrayBuffer()),
    bytes
  );

  const range=await fetch(base+grant.path,{
    headers:{Range:'bytes=0-11'}
  });

  assert.equal(range.status,206);

  assert.deepEqual(
    Buffer.from(await range.arrayBuffer()),
    bytes.subarray(0,12)
  );

  const head=await fetch(base+grant.path,{
    method:'HEAD'
  });

  assert.equal(head.status,200);
  assert.equal(
    Number(head.headers.get('content-length')),
    bytes.length
  );

  assert.equal(
    (await head.arrayBuffer()).byteLength,0
  );

  assert.equal(
    (await fetch(base+grant.path+'?extra=1')).status,
    404
  );

  assert.equal(
    (await fetch(base+grant.path,{
      method:'POST'
    })).status,
    405
  );

  assert.equal(
    (await fetch(base+'/account/files/'+id)).status,
    401
  );

  assert.equal(
    (await call(route,'DELETE',{
      grant:grant.grant
    })).status,200
  );

  assert.equal(
    (await fetch(base+grant.path)).status,404
  );

  const renamed=await issue();

  assert.equal(
    (await call('/'+id,'PATCH',{
      name:'renamed.mp4'
    })).status,200
  );

  assert.equal(
    (await fetch(base+renamed.path)).status,404
  );

  const webCall=(
    method='POST',
    body={},
    headers={}
  )=>fetch(base+'/account/files'+route,{
    method,

    headers:{
      cookie:'fixture=browser',
      origin,
      'x-authnjs-request':'account-consent',
      'content-type':'application/json',
      ...headers
    },

    body:JSON.stringify(body)
  });

  // Cross-origin issuance is forbidden.
  assert.equal(
    (await webCall('POST',{},{
      origin:'https://example.invalid'
    })).status,
    403
  );

  // The account-consent header remains mandatory.
  assert.equal(
    (await webCall('POST',{},{
      'x-authnjs-request':'invalid'
    })).status,
    403
  );

  // Browser authorization cannot masquerade as native.
  assert.equal(
    (await webCall('POST',{},{
      'x-authnjs-native':'account-manager'
    })).status,
    403
  );

  const browserResponse=await webCall();

  assert.equal(
    browserResponse.status,
    201,
    await browserResponse.clone().text()
  );

  const browserGrant=await browserResponse.json();

  assert.equal(
    browserGrant.path,
    '/airplay-media/'+browserGrant.grant
  );

  // Receiver needs no account authentication.
  const browserRange=await fetch(
    base+browserGrant.path,
    {headers:{Range:'bytes=0-11'}}
  );

  assert.equal(browserRange.status,206);

  assert.deepEqual(
    Buffer.from(await browserRange.arrayBuffer()),
    bytes.subarray(0,12)
  );

  // Another session cannot revoke this capability.
  assert.equal(
    (await call(route,'DELETE',{
      grant:browserGrant.grant
    })).status,
    200
  );

  assert.equal(
    (await fetch(base+browserGrant.path)).status,
    200
  );

  // The issuing browser can revoke its own grant.
  assert.equal(
    (await webCall('DELETE',{
      grant:browserGrant.grant
    })).status,
    200
  );

  assert.equal(
    (await fetch(base+browserGrant.path)).status,
    404
  );

  const webLogoutResponse=await webCall();

  assert.equal(webLogoutResponse.status,201);

  const webLogoutGrant=
    await webLogoutResponse.json();

  browserActive=false;

  assert.equal(
    (await fetch(base+webLogoutGrant.path)).status,
    404
  );

  // Browser logout must not revoke unrelated
  // native account sessions.
  const signedOut=await issue();

  active=false;

  assert.equal(
    (await fetch(base+signedOut.path)).status,404
  );
});
