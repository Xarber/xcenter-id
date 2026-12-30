import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {openApplicationData} from './application-data.mjs';
import {DatabaseSync} from './fixtures/database.mjs';
import {openTracking} from './tracked-items.mjs';

test('existing shares gain a recipient index without replacing or duplicating relationships',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE tracked_shares(owner TEXT,item TEXT,friend TEXT,relation TEXT,PRIMARY KEY(owner,item,friend)) STRICT;
    INSERT INTO tracked_shares VALUES('first','tag','second','pair')`);
  for(let i=0;i<2;i++){
    openTracking({db,key:Buffer.alloc(32,7)});
    const query='SELECT owner,item,relation FROM tracked_shares WHERE friend=?';
    const plan=db.prepare('EXPLAIN QUERY PLAN '+query).all('second');
    assert.ok(plan.some(step=>step.detail.includes('SEARCH tracked_shares USING INDEX tracked_share_recipient')));
    assert.equal(db.prepare(query).get('second').relation,'pair');
    assert.equal(db.prepare(query).all('unrelated').length,0);
  }
});

test('tracking checks each grant, owner, history, sharing and unlink',async t=>{
  const scopes=new Set(['tracked_read']);
  const accounts={current:req=>({owner:req.headers.cookie,hash:'session'}),allowsMutation:()=>true,available:()=>true,
    nativeCurrent:()=>({hash:'session'}),sessionActive:(owner,hash)=>owner==='alice'&&hash==='session',username:id=>id,linkGrants:()=>[{client:'a'},{client:'b'}],linkedGrant:()=>true};
  let trust=true,relation='friend',sender='alice';
  const registry={crossReadAllowed:()=>trust,has:()=>true,brand:client=>({name:client,owner:'dev'}),access:()=>({allowed:true})};
  const data=openApplicationData({path:':memory:',key:Buffer.alloc(32,1),accounts,registry,
    friends:{list:owner=>[{id:relation,owner:owner==='alice'?'bob':sender}]},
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
  relation='new-friendship';
  assert.deepEqual((await call('bob')).items,[]);
  relation='friend';sender='other';
  assert.deepEqual((await call('bob')).items,[]);
  sender='alice';
  assert.deepEqual((await call('bob')).friends,[{id:'friend',name:'alice'}]);
  await call('bob',null,'?id='+id,404);
  await call('a',{action:'save',data:{name:'Bad',location:{latitude:100,longitude:10}}},'',422);
  const {ticket}=await call('alice',{action:'poll-ticket'});
  const poll=()=>call('alice',{action:'poll',ticket});
  await call('alice',{action:'alerts',id,low:false,mode:'once'});
  assert.deepEqual(await poll(),{pending:false});
  await call('alice',{action:'account-alert',kind:'friends',enabled:true});
  const view='?view=notifications';
  const values=await call('alice',undefined,view);
  assert.deepEqual(Object.keys(values).sort(),['owner','preferences','pushKey']);
  assert.deepEqual(values.preferences,{friends:true,apps:false});
  assert.equal(values.owner,'alice');
  assert.ok(values.pushKey);
  assert.deepEqual((await call('bob',undefined,view)).preferences,{friends:false,apps:false});
  await call('a',undefined,view,403);
  await call('alice',{action:'account-alert',kind:'friends',enabled:false,owner:'bob'},view,403);
  for(const action of ['subscribe','poll-ticket']){
    await call('alice',{action,owner:'bob'},'',403);
  }
  await call('alice',{action:'account-alert',kind:'friends',enabled:false},view,403);
  await call('alice',{action:'account-alert',kind:'friends',pending:1,owner:'alice'},view,422);
  await call('alice',{action:'remove',id,owner:'alice'},view,422);
  const updatePreference=enabled=>call('alice',{action:'account-alert',kind:'apps',enabled,owner:'alice'},view);
  assert.deepEqual((await updatePreference(true)).preferences,{friends:true,apps:true});
  assert.deepEqual((await updatePreference(false)).preferences,{friends:true,apps:false});
  data.notifyAccount('alice','apps');
  assert.deepEqual(await poll(),{pending:false});
  data.notifyAccount('alice','friends');
  assert.deepEqual(await call('alice',undefined,view),values);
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
  const {id:second}=await call('a',{action:'save',data:{name:'Spare'}},'',201);
  const {default:sharp}=await import('sharp');
  const photo=(await sharp({create:{width:50,height:18,channels:3,background:'blue'}}).jpeg().withMetadata().toBuffer()).toString('base64');
  const picture={action:'save',photo,id,revision:8,data:{}};
  await call('a',picture,'',403);
  await call('alice',{...picture,photo:'/9j/bad='},'',422);
  await call('alice',picture);
  const own=(await call('alice')).items.find(entry=>entry.id===id);
  const details=await sharp(Buffer.from(own.photo,'base64')).metadata();
  assert.equal(details.width,128);
  assert.equal(details.height,128);
  assert.equal(details.exif,undefined);
  assert.equal((await call('bob')).items[0].photo,own.photo);
  assert.equal((await call('a')).items.find(entry=>entry.id===id).photo,undefined);
  await call('a',{...update,revision:9});
  assert.equal((await call('bob')).items[0].photo,own.photo);
  await call('alice',{...picture,photo:null,revision:10});
  assert.equal((await call('bob')).items[0].photo,undefined);
  await call('alice',{...picture,revision:11});
  const remove={action:'remove',id,revision:12};
  await call('bob',remove,'',404);
  await call('a',remove,'',403);
  await call('b',remove,'',403);
  await call('alice',{...remove,revision:7},'',409);
  assert.equal((await call('bob')).items.length,1);
  assert.deepEqual(await call('alice',remove),{removed:id});
  assert.deepEqual((await call('alice')).items.map(item=>item.id),[second]);
  assert.equal((await call('bob')).items.length,0);
  await call('alice',null,'?id='+id,404);
  await call('alice',remove,'',404);
  data.revokeApp('alice','a');assert.equal(data.accountUsage('alice'),0);
  assert.equal((await call('bob')).items.length,0);
});

test('push validates destinations and sessions and sends no item data',async t=>{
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

test('the permission directory projects legacy source grants in both directions and separates read from updates',async t=>{
  let trusted=true,local=false;
  const clients=new Set(['a','b','c']);
  const enabled=new Set(['tracked_read','tracked_write']);
  const events=[];
  const data=openApplicationData({path:':memory:',key:Buffer.alloc(32,4),
    accounts:{
      current:req=>req.headers.cookie?{owner:req.headers.cookie}:undefined,allowsMutation:()=>true,
      linkGrants:()=>[...clients].map(client=>({client})),linkedGrant:(_,client)=>clients.has(client)
    },
    registry:{published:()=>[],brand:client=>({name:'App '+client,iconUrl:'/icon/'+client,local:client==='b'&&local}),
      access:()=>({allowed:true}),crossReadAllowed:()=>trusted},
    trackingScopes:async(_,client)=>client==='b'?['tracked_read','tracked_write','tracked_read_all'].map(scope=>({scope,enabled:enabled.has(scope)})):[],
    notify:(...args)=>events.push(args)
  });
  const server=createServer((req,res)=>data.handle(req,res,new URL(req.url,'http://localhost'))).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>{server.close();data.close();});
  const get=async(path,body,status=200,owner='alice',consent=true)=>{
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/account/'+path,{
      headers:{'content-type':'application/json',...owner&&{cookie:owner},...consent&&{'x-authnjs-request':'account-consent'}},
      method:body?(path==='tracked-items'?'POST':'PUT'):'GET',body:body&&JSON.stringify(body)});
    const result=await res.json();assert.equal(res.status,status,JSON.stringify(result));return result;
  };
  const path='app-data-permissions';
  const list=async(client,owner)=>(await get(path+'?client='+client,undefined,200,owner)).permissions;
  const read={source:'a',destination:'b',tracked:'tracked_read',enabled:true};
  const write={...read,tracked:'tracked_write',confirmed:true};
  await get(path+'?client=b',null,401,'');
  assert.deepEqual((await get(path)).permissions,[]);
  assert.equal((await list('b')).length,6);
  assert.equal((await list('b')).some(row=>row.source==='@dashboard'),true);
  assert.ok((await list('a')).every(row=>row.source==='a'&&!row.enabled&&row.destinationName==='App b'));
  await get(path,write,403);
  await get(path,{...read,destination:'c'},422);
  await get(path,{...read,collection:'secret'},422);
  await get(path,read,403,'alice',false);
  await get('tracked-items',{action:'grant',reader:'b',target:'a',mode:'read'});
  assert.deepEqual((await list('a')).map(r=>r.enabled),[true,false]);
  assert.ok((await list('a','bob')).every(r=>!r.enabled));
  await get(path,{...write,confirmed:false},422);
  enabled.delete('tracked_write');await get(path,write,403);enabled.add('tracked_write');
  await get(path,write);
  assert.ok((await list('b')).filter(r=>r.source==='a').every(r=>r.enabled));
  await get(path,{...write,enabled:false});
  assert.deepEqual(data.trackingTargets('alice','b').map(r=>r.mode),['read']);
  await get(path,write);
  await get(path,{...read,enabled:false});
  await get(path,{...write,enabled:false});
  assert.deepEqual(data.trackingTargets('alice','b'),[]);
  local=true;
  await get(path,read,422);
  await get(path,{...read,confirmUnsecure:true});
  enabled.add('tracked_read_all');
  assert.ok((await list('a'))[0].global);
  trusted=false;
  assert.equal((await list('a'))[0].blocked,'restricted');
  await get(path,{...read,enabled:false});
  assert.deepEqual(await list('a'),[]);
  trusted=true;clients.delete('a');
  await get(path,read,422);
  assert.ok(events.every(([owner,id,type])=>owner==='alice'&&id==='b'&&type==='permissions'));
  assert.equal(events.length,6);
});
