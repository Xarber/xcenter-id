import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer, request} from 'node:http';
import test from 'node:test';
import {finderHandler} from './finder.mjs';
import {desktopNavigation, externalNavigation} from './navigation.mjs';

test('desktop content stays on the exact HTTPS issuer', () => {
  assert.equal(desktopNavigation('https://id.xcenter.it/device?code=123456'), true);
  for (const url of ['https://id.xcenter.it.example/', 'https://id.xcenter.it@elsewhere.example/',
    'https://guest@id.xcenter.it/', 'http://id.xcenter.it/', 'https://id.xcenter.it:444/', 'file:///tmp/test']) {
    assert.equal(desktopNavigation(url), false);
  }
  assert.equal(externalNavigation('https://example.net/'), 'https://example.net/');
  assert.equal(externalNavigation('mailto:hello@example.net'), 'mailto:hello@example.net');
  assert.ok(externalNavigation('mailto:hello@example.net?body=Code%0A123'));
  for (const url of ['mailto:hello@example.net?subject=a%0ab', 'javascript:1', 'file:///tmp/test', 'xid://action']) {
    assert.equal(externalNavigation(url), null);
  }
});

test('Finder accepts only authenticated local reads and conceals protected folders', async t => {
  const folder = {id: '11111111-1111-1111-1111-111111111111', name: 'Private', secure: true};
  const file = {id: '22222222-2222-2222-2222-222222222222', name: 'File & photo.txt', size: 6};
  const requests = [];
  const server = createServer(finderHandler({
    password: 'synthetic-only',
    list: async id => { requests.push(id); return {folders: [folder], files: [file]}; },
    download: async id => { assert.equal(id, file.id); return new Response('sample'); },
  })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const authorization = 'Basic ' + Buffer.from('xcenter:synthetic-only').toString('base64');
  const get = (path, method, headers = {}) => fetch(base + path, {method, headers: {authorization, ...headers}});
  assert.equal((await fetch(base, {method: 'PROPFIND', headers: {Depth: '1'}})).status, 401);
  assert.equal((await get('/', 'PROPFIND', {Depth: '1', Origin: 'https://external.example'})).status, 403);
  const wrongHost = request(base, {method: 'PROPFIND', headers: {authorization, Depth: '1', Host: 'external.example'}});
  wrongHost.end();
  const [rejected] = await once(wrongHost, 'response');
  rejected.resume();
  assert.equal(rejected.statusCode, 403);
  assert.deepEqual(requests, []);
  assert.equal((await get('/', 'OPTIONS')).headers.get('dav'), '1');
  const response = await get('/', 'PROPFIND', {Depth: '1'});
  assert.equal(response.status, 207);
  const xml = await response.text();
  assert.match(xml, /File &amp; photo\.txt/);
  assert.doesNotMatch(xml, /Private/);
  assert.equal((await get('/Private/', 'PROPFIND', {Depth: '0'})).status, 404);
  assert.equal((await get('/File%20%26%20photo.txt', 'DELETE')).status, 405);
  const content = await get('/File%20%26%20photo.txt', 'GET', {Range: 'bytes=1-3'});
  assert.equal(content.status, 206);
  assert.equal(await content.text(), 'amp');
  assert.equal((await get('/File%20%26%20photo.txt', 'HEAD')).headers.get('content-length'), '6');
});

test('writable Finder volume enforces lock token and destination boundaries',async t=>{
  const file={id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',name:'File.txt',size:4,revision:'fixture-revision'};
  const mutations=[];
  const server=createServer(finderHandler({
    password:'fixture', mountPath:'/X-Center-ID', list:async()=>({folders:[],files:[file]}),
    download:async()=>new Response('test'),
    write:{
      async put(folder,name,entry,size,stream){let body='';for await(const chunk of stream)body+=chunk;
        mutations.push({name,entry:entry.id,size,body});},
      async move(entry,parent,name){mutations.push({id:entry.id,name});},
    },
  })).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port+'/X-Center-ID/';
  const auth='Basic '+Buffer.from('xcenter:fixture').toString('base64');
  const call=(method,headers={},body)=>fetch(base+'File.txt',{method,headers:{authorization:auth,...headers},body});
  assert.equal((await call('OPTIONS')).headers.get('dav'),'1, 2');
  const lock=await call('LOCK',{Depth:'0'});
  assert.equal(lock.status,200);
  const token=lock.headers.get('lock-token');
  assert.equal((await call('PUT',{},'new')).status,423);
  assert.equal((await call('PUT',{If:'('+token+')','If-Match':'"wrong"'},'new')).status,412);
  assert.equal((await call('PUT',{If:'('+token+')','If-Match':'"fixture-revision"'},'new')).status,204);
  assert.deepEqual(mutations,[{name:'File.txt',entry:file.id,size:3,body:'new'}]);
  assert.equal((await call('MOVE',{If:'('+token+')',Destination:'https://example.test/File.txt'})).status,502);
  assert.equal((await call('UNLOCK',{'Lock-Token':token})).status,204);
  assert.equal((await call('MOVE',{Destination:base+'Renamed.txt'})).status,201);
  assert.deepEqual(mutations.at(-1),{id:file.id,name:'Renamed.txt'});
});

test('Finder app containers preserve visibility and file edit policy',async()=>{
  const {openFinderClient}=await import('./finder-client.mjs');
  const id='11111111-1111-1111-1111-111111111111', readOnly='22222222-2222-2222-2222-222222222222',hidden='33333333-3333-3333-3333-333333333333';
  const app='app:xid-fixture',base='/account/app-files/xid-fixture', calls=[];
  const files=[{id,name:'Editable.txt',size:3,browseable:true,editable:true,sha256:'digest'},
    {id:readOnly,name:'Read only.txt',size:3,browseable:true,editable:false},{id:hidden,name:'Private.txt',browseable:false}];
  const response=data=>Response.json(data);
  const client=await openFinderClient(async(path,options={})=>{
    calls.push([path,options.method,options.body]);
    if(path==='/account/files/finder')return response({token:'fixture'});
    if(path==='/account/files')return response({folders:[],files:[],appContainers:[
      {client:'xid-fixture',name:'App',showInFiles:true,canBrowse:true,icon:'/public/app-icons/fixture?v=123'},
      {client:'other',name:'Hidden',showInFiles:false,canBrowse:true}]});
    if(path===base)return response({files,nextCursor:null});
    if(path===base+'/'+id+'?metadata=1')return response(files[0]);
    if(path===base+'/'+hidden+'?metadata=1')return response(files[2]);
    if(path===base+'/'+id&&!options.method)return new Response('abc');
    if(path===base+'/uploads')return response({id:'upload',chunkSize:3});
    return response({ok:true});
  },{});
  const listing=await client.list();
  assert.deepEqual(listing.folders.map(({id,icon})=>({id,icon})),[{id:app,icon:'/public/app-icons/fixture?v=123'}]);
  const folder=await client.list(app);
  assert.deepEqual(folder.files.map(entry=>entry.id),[app+':'+id,app+':'+readOnly]);
  const [editable,readonly]=folder.files;
  assert.equal(await (await client.download(editable.id)).text(),'abc');
  await assert.rejects(client.download(app+':'+hidden),{status:403});
  await assert.rejects(client.write.remove(readonly),{status:403});
  await assert.rejects(client.write.mkdir(app,'no'),{status:403});
  await assert.rejects(client.write.move(editable,undefined,'outside'),{status:403});
  await assert.rejects(client.write.move({...listing.folders[0],directory:true},undefined,'renamed'),{status:403});
  async function* content(){yield Buffer.from('new');}
  await assert.rejects(client.write.put(app,'new',undefined,3,content()),{status:403});
  await assert.rejects(client.write.put(app,editable.name,editable,3,content()),{status:403});
  await assert.rejects(client.write.put(app,readonly.name,readonly,3,content()),{status:403});
  await assert.rejects(client.write.move(readonly,app,'Renamed readonly.txt'),{status:403});
  await assert.rejects(client.write.move(editable,app,readonly.name,readonly),{status:403});
  assert.ok(!calls.some(([path])=>path===base+'/uploads'));
  await client.write.move(editable,app,'Renamed.txt');
  await client.write.remove(editable);
  assert.ok(calls.some(([path,method,body])=>path===base+'/'+id&&method==='PUT'&&body.name==='Renamed.txt'));
  assert.ok(calls.some(([path,method])=>path===base+'/'+id&&method==='DELETE'));
  await client.close();
  await assert.rejects(client.list(),{status:401});
});

test('saved account cookies are strictly first-party and never become a different account request',async()=>{
  const {accountCookies,createFinderAccounts,volumeLabel}=await import('./finder-accounts.mjs');
  const {EventEmitter}=await import('node:events');
  const secretA='A'.repeat(43),secretB='B'.repeat(43),secretC='C'.repeat(43);
  const make=(name,value)=>({name,value,domain:'id.xcenter.it',path:'/',secure:true,httpOnly:true});
  let cookies=[make('__Host-authnjs',secretA),make('__Host-authnjs-switcher',secretB+'.'+secretC+'.'+secretA)];
  const store=new EventEmitter();store.get=async()=>cookies;
  assert.deepEqual(accountCookies(cookies),[secretA,secretB,secretC]);
  assert.deepEqual(accountCookies([({...make('__Host-authnjs',secretA),domain:'other.test'}),({...make('__Host-authnjs-switcher',secretB),httpOnly:false})]),[]);
  const sent=[];
  const accounts=createFinderAccounts({cookies:store},async(url,{headers})=>{
    const token=headers.Cookie.split('=')[1];sent.push(token);
    const id=token===secretA?'owner-a':token===secretB?'owner-b':'owner-a';
    return Response.json({account:{id,profile:{username:id}}});
  });
  const discovered=await accounts.discover();
  assert.deepEqual(discovered.accounts.map(account=>account.id),['owner-a','owner-b']);
  assert.equal(volumeLabel('alice'),'alice');
  assert.equal(volumeLabel('.valid'),'X-Center-ID-.valid');
  const second=discovered.accounts[1];
  cookies=[make('__Host-authnjs',secretB),make('__Host-authnjs-switcher',secretA)];
  await second.request('/account/me');
  assert.equal(sent.at(-1),secretB);
  await assert.rejects(second.request('https://other.test/account/me'),{status:403});
  cookies=[make('__Host-authnjs',secretA)];
  await assert.rejects(second.request('/account/me'),{status:401});
});

test('developer record folders are scoped, paginated and revision-safe',async()=>{
  const {openFinderClient}=await import('./finder-client.mjs');
  let manage=true,data={hello:'world'},revision=1;
  const base='/account/file-containers/xid-fixture',app='app:xid-fixture',collection='collection:xid-fixture:records';
  const bytes=()=>Buffer.byteLength(JSON.stringify(data));
  const request=async(path,options={})=>{
    const url=new URL(path,'https://fixture.test'),p=url.pathname;
    if(p==='/account/files/finder')return Response.json({token:'mount',ok:true});
    if(p==='/account/files')return Response.json({folders:[],files:[],appContainers:[{client:'xid-fixture',name:'Fixture',showInFiles:true,canManage:manage,canBrowse:true}]});
    if(p==='/account/app-files/xid-fixture')return Response.json({files:[],nextCursor:null});
    if(!manage)throw Object.assign(new Error('denied'),{status:404});
    if(p===base)return Response.json({collections:[{collection:'records',bytes:1024}]});
    if(p===base+'/records')return Response.json({records:[{id:'one',revision,contentBytes:bytes(),sha256:'digest'}],nextCursor:null});
    if(p===base+'/records/one'&&options.method==='PUT'){
      assert.equal(options.body.revision,revision);data=options.body.data;revision++;return Response.json({ok:true});
    }
    if(p===base+'/records/one'&&options.method==='DELETE'){
      assert.equal(options.body.revision,revision);return Response.json({ok:true});
    }
    if(p===base+'/records/one')return Response.json({revision,data});
    throw new Error('Unexpected route');
  };
  const client=await openFinderClient(request,{});
  assert.deepEqual((await client.list(app)).folders.map(row=>row.id),[collection]);
  const file=(await client.list(collection)).files[0];
  assert.equal(file.name,'one.json');
  assert.equal(file.size,bytes());
  assert.deepEqual(await (await client.download(file.id,undefined,file)).json(),data);
  async function* text(content){yield Buffer.from(content);}
  await client.write.put(collection,'one.json',file,2,text('{}'));assert.deepEqual(data,{});
  await assert.rejects(client.download(file.id,undefined,file),{status:409});
  const updated=(await client.list(collection)).files[0];
  await assert.rejects(client.write.put(collection,'one.json',updated,3,text('bad')),{status:422});
  await assert.rejects(client.write.move(updated,undefined,'one.json'),{status:403});
  await client.write.remove(updated);
  manage=false;
  assert.deepEqual((await client.list(app)).folders,[]);
  await assert.rejects(client.list(collection),{status:403});
  await assert.rejects(client.download(file.id),{status:404});
  await client.close();
});

test('desktop preferences retain only supported flags and an approved update digest',async()=>{
  const {parseDesktopPreferences}=await import('./desktop-preferences.mjs');
  const defaults={autoCheck:true,autoDownload:true,requestedUpdate:null};
  assert.deepEqual(parseDesktopPreferences(null),{...defaults,runInBackground:true,finderEnabled:true});
  assert.equal(parseDesktopPreferences({requestedUpdate:'file:///tmp'}).requestedUpdate,null);
  assert.equal(parseDesktopPreferences({requestedUpdate:'a'.repeat(64)}).requestedUpdate,'a'.repeat(64));
  assert.deepEqual(parseDesktopPreferences({runInBackground:false,finderEnabled:false,extra:'anything'}),{...defaults,runInBackground:false,finderEnabled:false});
});

test('Finder listing bursts coalesce and failed or stale listings are never cached',async()=>{
  const {createListingCache}=await import('./finder-listing-cache.mjs');
  let requests=0,clock=0,release;
  const cache=createListingCache(async()=>{
    requests++;await new Promise(resolve=>{release=resolve;});return {folders:[],files:[{id:requests}]};
  },{now:()=>clock});
  const first=new AbortController();
  const abandoned=cache.get(undefined,first.signal);
  const joined=Array.from({length:25},()=>cache.get(undefined));
  await Promise.resolve();
  first.abort(new Error('Finder disconnected this request'));
  release();
  await assert.rejects(abandoned,/disconnected/);
  const results=await Promise.all(joined);
  assert.equal(requests,1);
  assert.equal(results[0].files[0].id,1);
  assert.equal((await cache.get(undefined)).files[0].id,1);
  cache.invalidate();
  const after=cache.get(undefined);await Promise.resolve();release();
  assert.equal((await after).files[0].id,2);
  let failures=0;
  const errors=createListingCache(async()=>{failures++;throw Object.assign(new Error('Busy'),{status:429});});
  await assert.rejects(errors.get('folder'),{status:429});
  await assert.rejects(errors.get('folder'),{status:429});
  assert.equal(failures,2);
});
test('read retry handles rate limits without retrying mutations',async()=>{
  const {createFinderAccounts}=await import('./finder-accounts.mjs');
  const cookie='A'.repeat(43);
  let calls=0;
  const store=createFinderAccounts({cookies:{get:async()=>[{name:'__Host-authnjs',value:cookie,domain:'id.xcenter.it',path:'/',secure:true,httpOnly:true}]}},
    async()=>{calls++;return new Response(calls===1?'busy':'{}',{status:calls===1?429:200});});
  assert.equal((await store.requestFor(cookie)('/account/files')).status,200);
  assert.equal(calls,2);
  let writes=0;
  const mutations=createFinderAccounts({cookies:{get:async()=>[{name:'__Host-authnjs',value:cookie,domain:'id.xcenter.it',path:'/',secure:true,httpOnly:true}]}},
    async()=>{writes++;return new Response('',{status:429});});
  await assert.rejects(mutations.requestFor(cookie)('/account/files',{method:'POST',body:{name:'test'}}),{status:429});
  assert.equal(writes,1);
});

test('folder icon sidecars are read-only, respect visibility, and never shadow real account files',async t=>{
  const app={id:'app:xid-test',name:'App',appContainer:true};
  const hidden={id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',name:'Hidden',secure:true,hidden:true};
  const collision={id:'app:xid-collision',name:'Collision',appContainer:true};
  const realFile={id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',name:'._Collision',size:4};
  let committed=0;
  const server=createServer(finderHandler({
    password:'fixture',
    list:async id=>id?{folders:[],files:[]}:{folders:[app,hidden,collision],files:[realFile]},
    download:async()=>new Response('real'),
    iconMetadata:async item=>item.appContainer?{folder:Buffer.from('meta'),resource:Buffer.from('icon')}:null,
    write:{put:async()=>{committed++;},move:async()=>{committed++;},remove:async()=>{committed++;}},
  })).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const auth='Basic '+Buffer.from('xcenter:fixture').toString('base64');
  const call=(path,method='GET',headers={},body)=>fetch(base+path,{method,headers:{authorization:auth,...headers},body});
  const root=await (await call('/','PROPFIND',{Depth:'1'})).text();
  assert.match(root,/._App/);assert.doesNotMatch(root,/Hidden/);
  assert.equal(await (await call('/._App')).text(),'meta');
  assert.equal(await (await call('/App/._Icon%0D')).text(),'icon');
  assert.equal((await call('/App/Icon%0D')).headers.get('content-length'),'0');
  assert.equal(await (await call('/._Collision')).text(),'real');
  assert.equal((await call('/._Hidden')).status,404);
  assert.equal((await call('/._App','PUT',{},'bad')).status,403);
  assert.equal((await call('/._App','DELETE')).status,204);
  assert.equal((await call('/App/._Icon%0D','DELETE')).status,204);
  assert.equal((await call('/App/._Icon%0D','PUT',{},'bad')).status,404);
  assert.equal((await call('/._Collision','MOVE',{Destination:base+'/._App'})).status,403);
  // A deleted virtual sidecar must remain absent during Finder's deletion preflight.
  const children=await (await call('/App','PROPFIND',{Depth:'1'})).text();
  assert.doesNotMatch(children,/\._Icon/);
  assert.equal((await call('/App/._Icon%0D')).status,404);
  assert.equal(committed,0);
});

test('volume icon sidecars are read-only and never shadow real root files',async t=>{
  let committed=0;
  let realVolumeIcon=false;
  const server=createServer(finderHandler({
    password:'fixture',
    list:async id=>id?{folders:[],files:[]}:{folders:[],files:realVolumeIcon?[{id:'cccccccc-cccc-4ccc-accc-cccccccccccc',name:'.VolumeIcon.icns',size:4}]:[]},
    download:async()=>new Response('real'),
    iconMetadata:async item=>item.root?{root:Buffer.from('root-meta'),volumeIcon:Buffer.from('icns-bytes')}:null,
    write:{put:async()=>{committed++;},move:async()=>{committed++;},remove:async()=>{committed++;}},
  })).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const auth='Basic '+Buffer.from('xcenter:fixture').toString('base64');
  const call=(path,method='GET',headers={},body)=>fetch(base+path,{method,headers:{authorization:auth,...headers},body});
  const listing=await (await call('/','PROPFIND',{Depth:'1'})).text();
  assert.match(listing,/\.VolumeIcon\.icns/);assert.match(listing,/\._\./);
  assert.equal(await (await call('/._.')).text(),'root-meta');
  assert.equal(await (await call('/.VolumeIcon.icns')).text(),'icns-bytes');
  assert.equal((await call('/.VolumeIcon.icns','PUT',{},'bad')).status,403);
  assert.equal((await call('/._.','PUT',{},'bad')).status,403);
  realVolumeIcon=true;
  assert.equal(await (await call('/.VolumeIcon.icns')).text(),'real');
  assert.equal(committed,0);
});

test('Finder sends the password manager cleanup receipt only after a completed secure-folder deletion',async()=>{
  const {openFinderClient}=await import('./finder-client.mjs');
  const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',receipt='r'.repeat(43);
  let allow=false;
  const notified=[];
  const client=await openFinderClient(async(path,options={})=>{
    if(path==='/account/files/finder'){
      if(options.body.action==='start')return Response.json({token:'mount'});
      if(options.body.action==='request')return Response.json({ticket:'approval',method:'passkey'});
      if(options.body.action==='status')return Response.json({approved:true});
      return Response.json({ok:true});
    }
    assert.equal(path,'/account/files/folders/'+id+'?recursive=1');
    assert.equal(options.confirmation,'approval');
    if(!allow)throw Object.assign(new Error('Denied'),{status:403});
    return Response.json({ok:true,credentialCleanup:receipt});
  },{showApproval:async()=>{},onCredentialsRemoved:received=>notified.push(received)});
  const item={id,directory:true,secure:true,revision:'fixture'};
  await assert.rejects(client.write.remove(item),/Denied/);
  assert.deepEqual(notified,[]);
  allow=true;
  await client.write.remove(item);
  assert.deepEqual(notified,[receipt]);
  await client.close();
});

test('hidden reveal acknowledges creation and removes only a tracked empty placeholder without recursive deletion',async()=>{
  const {openFinderClient}=await import('./finder-client.mjs');
  const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const calls=[];
  const client=await openFinderClient(async(path,options={})=>{
    if(path==='/account/files/finder'){
      const {action,phrase}=options.body;
      if(action==='start')return Response.json({token:'mount'});
      if(action==='reveal')return Response.json(phrase==='secret-phrase'?{folder:'hidden'}:{});
      return Response.json({});
    }
    calls.push([path,options.method,options.revision]);
    return Response.json({id});
  },{});
  assert.deepEqual(await client.write.mkdir(null,'secret-phrase'),{revealed:true});
  assert.deepEqual(calls,[]);
  await client.write.mkdir(null,'untitled folder');
  await client.write.move({id,directory:true,revision:'rev'},null,'secret-phrase',null);
  assert.deepEqual(calls,[['/account/files/folders','POST',undefined],['/account/files/folders/'+id,'DELETE','rev']]);
  await client.close();
});
