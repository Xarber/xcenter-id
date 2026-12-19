import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {Readable} from 'node:stream';
import {createServer} from 'node:http';
import {openDavAccounts,createDavRoutes,testDavConnection,parseDavEndpoint} from './dav-accounts.mjs';
import {createDelegatedDavRoutes} from './dav-delegated.mjs';

const settings={kind:'carddav',label:'Fixture addresses',endpoint:'https://contacts.example.test/addressbook/',
  username:'fixture',password:'synthetic password',enabled:true};
const typeResponse=Buffer.from('<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">'+
  '<d:response><d:propstat><d:prop><d:resourcetype><d:collection/><c:addressbook/></d:resourcetype></d:prop>'+
  '<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>');

test('DAV connection tests pin DNS, require certificate validation and refuse redirects',async()=>{
  assert.equal(parseDavEndpoint('http://contacts.example.test/'),null);
  assert.equal(parseDavEndpoint('https://person@contacts.example.test/'),null);
  let requests=0;
  let status=207;
  const request=(url,options,respond)=>{
    requests++;
    assert.equal(url.hostname,'contacts.example.test');
    assert.equal(options.rejectUnauthorized,true);
    assert.equal(options.method,'PROPFIND');
    assert.equal(options.headers.Authorization,'Basic '+Buffer.from('fixture:synthetic password').toString('base64'));
    options.lookup(url.hostname,{},(error,address,family)=>{
      assert.ifError(error);
      assert.equal(address,'93.184.216.34');
      assert.equal(family,4);
    });
    const output=Object.assign(Readable.from([typeResponse]),{statusCode:status,headers:{}});
    const req=new EventEmitter();
    req.end=()=>respond(output);
    return req;
  };
  assert.equal(await testDavConnection(settings,{request,resolve:async()=>[{address:'93.184.216.34',family:4}]}),true);
  await assert.rejects(testDavConnection(settings,{request,resolve:async()=>[{address:'10.0.0.1',family:4}]}),/public address/);
  await assert.rejects(testDavConnection(settings,{request,resolve:async()=>[{address:'::ffff:127.0.0.1',family:6}]}),/public address/);
  status=302;
  await assert.rejects(testDavConnection(settings,{request,resolve:async()=>[{address:'93.184.216.34',family:4}]}),/did not accept/);
  assert.equal(requests,2);
});

test('DAV collections enforce per-app scope, separate write grants and revision conditions',async t=>{
  const store=openDavAccounts(':memory:',Buffer.alloc(32,7));
  const owner='fixture-owner',client='fixture-client';
  const token='x'.repeat(32);
  let linkage='first',confirmed=false;
  let scopes=new Set(['contacts_read','contacts_write']);
  const accounts={current:req=>req.headers.cookie==='owner'?{owner}:null,
    allowsMutation:()=>true,linkedGrant:()=>linkage,recentlyConfirmed:()=>confirmed};
  const permission={client,name:'Fixture',canRead:true,canWrite:true};
  const routes=createDavRoutes({accounts,store,linkedApps:async()=>[permission],appPermissions:async()=>permission,testConnection:async()=>true});
  const writes=[];
  const delegated=createDelegatedDavRoutes({accounts,store,authorize:async value=>
    value===token?{owner,client,grant:linkage,scopes}:null,transport:async(_account,operation)=>{
    if(!await operation.stillAllowed())return {status:403,headers:{},body:Buffer.alloc(0)};
    if(operation.method==='PROPFIND')return {status:207,headers:{},body:Buffer.from(
      '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/addressbook/alice.vcf</d:href>'+
      '<d:propstat><d:prop><d:getetag>"first"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>'+
      '</d:response><d:response><d:href>https://unrelated.example.test/addressbook/bob.vcf</d:href></d:response></d:multistatus>')};
    if(operation.method==='PUT'){writes.push(operation);return {status:201,headers:{etag:'"new"'},body:Buffer.alloc(0)};}
    return {status:412,headers:{},body:Buffer.alloc(0)};
  }});
  const server=createServer((req,res)=>{
    const work=req.url.startsWith('/v1/')?delegated:routes;
    void work(req,res,new URL(req.url,'http://fixture.test').pathname).catch(error=>res.writeHead(500).end(error.message));
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();store.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const request=(path,method='GET',body,headers={})=>fetch(origin+path,{
    method,headers:{'Content-Type':'application/json','X-AuthNJS-Request':'account-consent',...headers},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  const base='/account/dav-accounts', auth={cookie:'owner'}, delegatedAuth={authorization:'Bearer '+token};
  const created=await request(base,'POST',settings,auth);
  assert.equal(created.status,201);
  const entry=await created.json();
  assert.equal(entry.password,undefined);
  assert.equal((await request(base)).status,401);
  assert.equal((await request(base+'/'+entry.id+'/test','POST',{},auth)).status,200);

  const collection='/v1/dav/collections/'+entry.id+'/resources';
  assert.equal((await request(collection,'GET',undefined,delegatedAuth)).status,404);
  const grants=base+'/'+entry.id+'/grants';
  assert.equal((await request(grants,'PUT',{client,read:true,write:true},auth)).status,403);
  confirmed=true;
  assert.equal((await request(grants,'PUT',{client,read:true,write:true},auth)).status,200);
  assert.deepEqual((await (await request(collection,'GET',undefined,delegatedAuth)).json()).resources,[{name:'alice.vcf',etag:'"first"'}]);
  const content='BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Fixture\r\nEND:VCARD\r\n';
  assert.equal((await request(collection+'/new.vcf','PUT',{content},delegatedAuth)).status,428);
  assert.equal((await request(collection+'/new.vcf','PUT',{content},{...delegatedAuth,'If-None-Match':'*'})).status,200);
  assert.equal(writes[0].headers['If-None-Match'],'*');
  assert.equal((await request(collection+'/alice.vcf','DELETE',undefined,{...delegatedAuth,'If-Match':'"first"'})).status,409);
  scopes=new Set(['contacts_read']);
  assert.equal((await request(collection+'/new.vcf','PUT',{content},{...delegatedAuth,'If-None-Match':'*'})).status,404);
  linkage='replacement';
  assert.equal((await request(collection,'GET',undefined,delegatedAuth)).status,404);
  assert.equal((await request(base+'/'+entry.id,'DELETE',{},auth)).status,200);
});
