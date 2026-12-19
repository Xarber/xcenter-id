import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {openApplicationData} from './application-data.mjs';

test('tracking checks each grant, owner, history, sharing and unlink',async t=>{
  const scopes=new Set(['tracked_read']);
  const accounts={current:req=>({owner:req.headers.cookie,hash:'session'}),allowsMutation:()=>true,available:()=>true,
    nativeCurrent:()=>({hash:'session'}),sessionActive:(owner,hash)=>owner==='alice'&&hash==='session',username:id=>id,linkGrants:()=>[{client:'a'},{client:'b'}],linkedGrant:()=>true};
  let trust=true;
  const registry={crossReadAllowed:()=>trust,has:()=>true,brand:client=>({name:client,owner:'dev'}),access:()=>({allowed:true})};
  const data=openApplicationData({path:':memory:',key:Buffer.alloc(32,1),accounts,registry,
    friends:{list:owner=>[{id:'friend',owner:owner==='alice'?'bob':'alice'}]},
    trackingAccess:token=>({owner:'alice',client:token[0],scopes:token[0]==='a'?new Set(['tracked_own']):scopes})});
  const server=createServer((req,res)=>data.handle(req,res,new URL(req.url,'http://localhost'))).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>{server.close();data.close();});
  async function call(who,body,query='',expected=200){
    const app=who.length===1;
    const r=await fetch('http://127.0.0.1:'+server.address().port+(app?'/v1':'/account')+'/tracked-items'+query,{
      method:body?'POST':'GET',headers:{'content-type':'application/json','x-authnjs-request':'account-consent',
        ...app?{authorization:'Bearer '+who.repeat(25)}:{cookie:who}},body:body?JSON.stringify(body):undefined});
    const result=await r.json();assert.equal(r.status,expected,JSON.stringify(result));return result;
  }
  const {id}=await call('a',{action:'save',data:{name:'Keys',battery:65}},'',201);
  const update={action:'save',id,revision:1,data:{battery:15}};
  assert.equal((await call('b')).items.length,0);
  const grant=mode=>call('alice',{action:'grant',reader:'b',target:'a',mode});
  await grant('read');assert.equal((await call('b')).items.length,1);
  await call('b',update,'',404);scopes.add('tracked_write');await call('b',update,'',404);
  await grant('write');await call('b',update);await call('b',update,'',409);
  await grant('off');assert.equal((await call('b')).items.length,0);
  scopes.add('tracked_write_all');await call('b',{...update,revision:2},'',404);
  scopes.add('tracked_read_all');await call('b',{...update,revision:2});
  trust=false;
  await call('b',{...update,revision:3},'',404);
  assert.deepEqual((await call('b')).items,[]);
  trust=true;
  const {history}=await call('b',null,'?id='+id);
  assert.deepEqual(history.map(r=>r.actor),['b','b','a']);assert.equal(history[0].client,'a');
  assert.equal((await call('bob')).items.length,0);
  await call('alice',{action:'share',id,enabled:true,friend:'friend'});
  assert.equal((await call('bob')).items[0].from,'alice');
  await call('bob',null,'?id='+id,404);
  await call('a',{action:'save',data:{name:'Bad',location:{latitude:100,longitude:10}}},'',422);
  const {ticket}=await call('alice',{action:'poll-ticket'});
  const poll=()=>call('alice',{action:'poll',ticket});
  await call('alice',{action:'alerts',id,low:false,mode:'once'});
  assert.deepEqual(await poll(),{pending:false});
  await call('alice',{action:'account-alert',kind:'friends',enabled:true});
  data.notifyAccount('alice','apps');
  assert.deepEqual(await poll(),{pending:false});
  data.notifyAccount('alice','friends');
  assert.deepEqual(await poll(),{pending:true});
  await call('a',{...update,revision:3});
  await call('alice',{action:'alerts',id,low:true,mode:'once',lowOnly:true});
  const settings=(await call('alice')).items.find(entry=>entry.id===id).alerts;
  assert.equal(settings.left_count,0);
  assert.equal(settings.low,1);
  await call('alice',{action:'alerts',id,low:false,mode:'once',lowOnly:true});
  await call('a',{...update,revision:4});
  assert.deepEqual(await poll(),{pending:true});
  await call('a',{...update,revision:5});
  assert.deepEqual(await poll(),{pending:false});
  await call('alice',{action:'alerts',id,low:true,mode:'off'});
  await call('a',{...update,revision:6,data:{battery:75}});
  await call('a',{...update,revision:7});
  assert.deepEqual(await poll(),{pending:true});
  await call('alice',{action:'poll-ticket'});
  await call('alice',{action:'poll',ticket},'',401);
  assert.ok(data.accountUsage('alice')>0);
  data.revokeApp('alice','a');assert.equal(data.accountUsage('alice'),0);
  assert.equal((await call('bob')).items.length,0);
});

test('push validates destinations and sessions and sends no item data',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {itemPush}=await import('./item-push.mjs');
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const push=itemPush(db,Buffer.alloc(32,3));
  assert.equal(push.subscribe('owner','session','https://invalid.example/path'),false);
  assert.ok(push.subscribe('owner','session','https://web.push.apple.com/example'));
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:201}));
  assert.ok(await push.send('owner',()=>true));
  const options=mock.mock.calls[0].arguments[1];
  assert.match(options.headers.Authorization,/^vapid t=/);
  assert.equal(options.body,undefined);
  assert.equal(options.redirect,'error');
  assert.equal(await push.send('owner',()=>false),false);
  assert.equal(await push.send('owner',()=>true),false);
  assert.equal(mock.mock.callCount(),1);
});
