// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProviderDomain} from './file-provider-domain.mjs';
import {openProviderBroker} from './file-provider-broker.mjs';
import {providerDomainID} from './file-provider-host.mjs';

const file = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const secure = 'bbbbbbbb-bbbb-4bbb-abbb-bbbbbbbbbbbb';
const app = 'app:xid-fixture';
const folder = 'cccccccc-cccc-4ccc-accc-cccccccccccc';

test('File Provider scopes metadata, downloads and revision-checked writes to one account', async t => {
  let signedIn = true;
  let cachedFailure;
  let payload = 'test';
  let revision = 'r1';
  let filename = 'Example.txt';
  const client = {
    async list(id) {
      if (cachedFailure) throw Object.assign(new Error('unavailable'),{status:cachedFailure});
      assert.notEqual(id,secure);
      if (id) return {folders:[],files:[]};
      return {
        folders: [{id:app, name:'Fixture app', appContainer:true}, {id:secure, name:'Protected', secure:true}],
        files: filename ? [{id:file, revision, name:filename, size:Buffer.byteLength(payload)}] : [],
      };
    },
    async download(id) {
      assert.equal(id,file);
      return new Response(payload, {headers:{'Content-Length':String(Buffer.byteLength(payload))}});
    },
    write: {
      async put(parent,name,entry,size,stream) {
        assert.equal(parent,undefined);
        assert.equal(name,filename);
        assert.equal(entry.revision,revision);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const data = Buffer.concat(chunks);
        assert.equal(data.length,size);
        payload = data.toString('utf8');
        revision = 'r2';
      },
      async move(entry,parent,name) {
        assert.equal(entry.revision,revision);
        assert.equal(parent,undefined);
        filename = name;
      },
      async remove(entry) {
        assert.equal(entry.id,file);
        filename = undefined;
      },
    },
  };
  const makeDomain = name => createProviderDomain({client,authorized:async () => signedIn,name});
  const domain = makeDomain('fixture-a');
  const broker = await openProviderBroker(domain);
  const other = await openProviderBroker(makeDomain('fixture-b'));
  t.after(() => {broker.close();other.close();});
  const url = 'http://127.0.0.1:' + broker.port;
  const call = (path,options={}) => fetch(url + path,{...options,headers:{
    Authorization:'Bearer ' + broker.credential,...options.headers,
  }});

  assert.equal((await fetch(url+'/snapshot?id=root')).status,401);
  assert.equal((await fetch('http://127.0.0.1:'+other.port+'/snapshot?id=root',{headers:{
    Authorization:'Bearer ' + broker.credential,
  }})).status,401);
  assert.equal((await call('/snapshot?id=root',{headers:{Origin:'https://example.test'}})).status,401);
  const initial = await (await call('/snapshot?id=root')).json();
  assert.deepEqual(initial.items.map(item => item.name).sort(),['Example.txt','Fixture app']);
  assert.equal((await call('/snapshot?id='+secure)).status,503);
  assert.equal((await call('/content?id='+secure)).status,503);

  let item = initial.items.find(item => item.id === file);
  const versions = () => '&version='+encodeURIComponent(item.contentVersion)+'&metadata='+encodeURIComponent(item.metadataVersion);
  assert.equal(await (await call('/content?id='+file+versions())).text(),'test');
  assert.equal((await call('/item?id='+file+versions()+'&parent='+app+'&name=Misplaced.txt',{method:'PATCH'})).status,403);
  assert.equal((await call('/content?id='+file+'&version=stale&metadata=stale',{method:'PUT',body:'edit'})).status,409);
  item = await (await call('/content?id='+file+versions(),{method:'PUT',body:'valid edit'})).json();
  assert.equal(item.contentVersion,'r2');
  assert.equal(await (await call('/content?id='+file+versions())).text(),'valid edit');
  item = await (await call('/item?id='+file+versions()+'&parent=root&name=Renamed.txt',{method:'PATCH'})).json();
  assert.equal(item.name,'Renamed.txt');
  assert.equal((await call('/item?id='+file+versions(),{method:'DELETE'})).status,200);

  domain.invalidate();
  cachedFailure = 503;
  assert.equal((await call('/changes?id=root&anchor='+initial.anchor)).status,503);
  cachedFailure = undefined;
  const changes = await (await call('/changes?id=root&anchor='+initial.anchor)).json();
  assert.deepEqual(changes.deletions,[file]);
  assert.equal((await call('/changes?id=root&anchor=unknown')).status,410);
  signedIn = false;
  assert.equal((await call('/snapshot?id=root')).status,401);
});

test('File Provider creates real items and disallows deleting folders or creating app folders', async () => {
  const folders = [{id:app,name:'Fixture',manageable:true}];
  const client = {
    list: async id => id ? {folders:[],files:[]} : {folders,files:[]},
    write: {
      async mkdir(parent, name) {
        assert.equal(parent,undefined);
        folders.push({id:folder,name});
        return {id:folder};
      },
    },
  };
  const domain = createProviderDomain({client,authorized:()=>true,name:'account'});
  await domain.snapshot('root');
  const created = await domain.create('root','New folder',true,null,0);
  assert.equal(created.id,folder);
  await assert.rejects(domain.remove(folder,created.contentVersion,created.metadataVersion),{status:403});
  await assert.rejects(domain.create(app,'No collection',true,null,0),{status:403});
});

test('File Provider keeps stable IDs across listings and gives distinct names to colliding files', async () => {
  const client = {list:async () => ({
    folders:[{id:app,name:'EXAMPLE.TXT'}, {id:folder,name:'Folder'}],files:[{id:file,name:'Example.txt'}],
  })};
  const domain = createProviderDomain({client,authorized:()=>true,name:'account'});
  assert.equal(providerDomainID('id').length,68);
  assert.notEqual(providerDomainID('id'),providerDomainID('other-id'));
  const {items} = await domain.snapshot('root');
  assert.equal(new Set(items.map(item=>item.name.toLowerCase())).size,3);
  assert.deepEqual(items.map(item=>item.id).sort(),[app,file,folder].sort());
  domain.close();
  await assert.rejects(domain.snapshot('root'),{status:401});
});

test('File Provider advertises app creation and replacement only for the corresponding grants', async () => {
  const appFile=app+':'+file;
  let rootWritable=false,writable=false;
  const client={
    list:async id=>id===app?{
      folders:[],files:[{id:appFile,name:'App file.txt',editable:true,writable,revision:'r1'}],
    }:{folders:[{id:app,name:'Fixture',canUpload:rootWritable,canCreate:rootWritable}],files:[]},
    write:{},
  };
  const domain=createProviderDomain({client,authorized:()=>true,name:'account'});
  try{
    const first=await domain.snapshot('root');
    assert.equal(first.items[0].canCreate,false);
    const readOnly=await domain.snapshot(app);
    assert.equal(readOnly.items[0].canRename,true);
    assert.equal(readOnly.items[0].canReplace,false);
    assert.equal(readOnly.items[0].canReparent,false);

    rootWritable=true;
    writable=true;
    domain.invalidate();
    const rootChange=await domain.changes('root',first.anchor);
    assert.equal(rootChange.updates[0].canCreate,true);
    const itemChange=await domain.changes(app,readOnly.anchor);
    assert.equal(itemChange.updates[0].canReplace,true);
    assert.equal(itemChange.updates[0].canReparent,true);
  }finally{domain.close();}
});
