import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {createAccountFiles} from './account-files.mjs';
import {exportLibraryArchive,importLibraryArchive} from './library-archive.mjs';

test('library archive round trips original bytes and favorites under fresh account IDs',async t=>{
  const origin='https://id.example.test';
  const accounts={current:req=>({owner:req.headers.authorization}),storageCapacity:()=>1024*1024};
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),origin,accounts});
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port+'/account/files';
  const request=(owner,path='',method='GET',body)=>fetch(endpoint+path,{method,headers:{
    origin,authorization:owner,'x-authnjs-request':'account-consent','content-type':'application/json',
  },body:body===undefined?undefined:JSON.stringify(body)});
  const bytes=Buffer.from('Original café text\n');
  const outgoing=exportLibraryArchive('Journal','notes',[{name:'first.txt',data:bytes,favorite:true}]);

  const upload=await request('first','/uploads','POST',{name:'archive.library',size:outgoing.length});
  assert.equal(upload.status,201);
  const {id}=await upload.json();
  assert.equal((await request('first','/uploads/'+id,'PUT',{position:0,content:outgoing.toString('base64')})).status,200);
  const committed=await request('first','/uploads/'+id,'POST',{});
  assert.equal(committed.status,201);
  const imported=await committed.json();
  assert.equal(imported.imported,1);
  assert.notEqual(imported.id,id);
  assert.deepEqual(await (await request('first','/uploads/'+id)).json(),{id,committed:true,folder:imported.id});
  assert.equal((await request('second','/uploads/'+id)).status,404);
  assert.equal((await (await request('first','/uploads/'+id,'POST',{})).json()).id,imported.id);
  assert.equal((await request('second','/uploads/'+id,'POST',{})).status,404);
  assert.equal((await request('second','/folders/'+imported.id+'?libraryArchive=1')).status,404);

  const listing=await (await request('first','?folder='+imported.id)).json();
  assert.equal(listing.files.length,1);
  assert.equal(listing.files[0].favorite,true);
  assert.deepEqual(Buffer.from(await (await request('first','/'+listing.files[0].id)).arrayBuffer()),bytes);
  const download=await request('first','/folders/'+imported.id+'?libraryArchive=1');
  assert.match(download.headers.get('content-disposition'),/archive\.library/);
  assert.equal(outgoing.includes(Buffer.from('Journal')),false);
  const restored=importLibraryArchive(Buffer.from(await download.arrayBuffer()));
  assert.deepEqual(restored.files,[{name:'first.txt',data:bytes,favorite:true}]);

  const file=listing.files[0].id;
  const text=await (await request('first','/'+file+'?text=1')).json();
  assert.equal(text.content,bytes.toString());
  const patch={text:'Edited by the first session',baseSha256:text.sha256,queuedOwner:'first',queuedFolder:imported.id};
  const replay=changes=>request('first','/'+file,'PATCH',{...patch,...changes});
  assert.equal((await replay({queuedOwner:'second'})).status,403);
  assert.equal((await replay({queuedFolder:'other'})).status,409);
  const edited=await replay({});
  assert.equal((await replay({})).status,200);
  assert.equal((await replay({text:'stale'})).status,409);
  assert.equal(edited.status,200);
  assert.equal((await request('first','/'+file,'PATCH',{text:'Stale overwrite',baseSha256:text.sha256})).status,409);
  assert.equal((await request('second','/'+file+'?text=1')).status,404);
  assert.equal(await (await request('first','/'+file)).text(),'Edited by the first session');

  const invalid=Buffer.from(outgoing);
  invalid[invalid.indexOf(bytes)]^=1;
  assert.equal((await request('second','','POST',{name:'archive.library',content:invalid.toString('base64')})).status,422);
  assert.deepEqual((await (await request('second')).json()).folders,[]);
});

test('Finder imports by final filename and scopes retries to the active mount',async t=>{
  const origin='https://id.example.test';
  const accounts={current:()=>({owner:'owner',hash:'session'}),allowsMutation:req=>req.headers.origin===origin,storageCapacity:()=>1024*1024};
  const handle=createAccountFiles({database:':memory:',key:randomBytes(32),origin,accounts});
  const server=createServer((req,res)=>void handle(req,res,new URL(req.url,origin).pathname)).listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port+'/account/files';
  const call=(path,body,token)=>fetch(endpoint+path,{method:body?'POST':'GET',headers:{
    origin,cookie:'fixture=owner','x-authnjs-request':'account-consent','content-type':'application/json',
    ...(token?{'x-xid-finder-mount':token}:{})
  },body:body&&JSON.stringify(body)});
  const start=async()=>(await (await call('/finder',{action:'start'})).json()).token;
  const token=await start();
  assert.ok(token);
  const bytes=exportLibraryArchive('Original','notes',[{name:'item.txt',data:Buffer.from('Hello'),favorite:true}]);
  const name='Note Librarx.library';
  const {id}=await (await call('/uploads',{name,size:bytes.length},token)).json();
  const path='/uploads/'+id;
  const upload=new Request(endpoint+path,{method:'PUT',headers:{origin,cookie:'fixture=owner',
    'x-authnjs-request':'account-consent','content-type':'application/json','x-xid-finder-mount':token},
    body:JSON.stringify({position:0,content:bytes.toString('base64')})});
  assert.equal((await fetch(upload)).status,200);
  const result=await call(path,{},token);
  assert.equal(result.status,201);
  assert.equal((await result.json()).id,id);
  assert.equal((await call(path,{},token)).status,200);
  assert.equal((await call(path,{},await start())).status,404);
  const listing=await (await call('',null,token)).json();
  assert.deepEqual(listing.files,[]);
  assert.deepEqual(listing.folders.map(f=>f.name),['Note Librarx']);
  assert.equal((await call('',{name,content:bytes.toString('base64')})).status,409);
  assert.equal((await call('',{name:'.library',content:bytes.toString('base64')})).status,422);
});
