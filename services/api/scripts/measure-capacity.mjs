// SPDX-License-Identifier: AGPL-3.0-only
// Run with Node 24. This client cannot select arbitrary targets or existing data.
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {rmSync} from 'node:fs';
import {Agent,request} from 'node:http';
import {tmpdir,availableParallelism} from 'node:os';
import {basename,dirname,resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
const args=process.argv.slice(2);
const smoke=args.includes('--smoke');
const only=args.filter(a=>!a.startsWith('--'));
const cases=['dav','report','calendar','inbox','mailbox','search','files','write','mixed'];
if(only.some(name=>!cases.includes(name))||args.some(a=>a.startsWith('--')&&!['--smoke','--stress'].includes(a)))
  throw Error('Use --smoke or --stress and optional scenario names '+cases.join(', '));
const child=fork(new URL('./capacity-fixture.mjs',import.meta.url),[smoke?'smoke':'full'],{execArgv:[],stdio:['ignore','ignore','inherit','ipc']});
let work;
const agent=new Agent({keepAlive:true,maxSockets:160,maxFreeSockets:160});
const messages=[],waiting=[];
let exited;
child.on('message',message=>{if(waiting.length)waiting.shift().resolve(message);else messages.push(message);});
child.on('exit',code=>{exited=Error('Fixture exited with status '+code);for(const w of waiting)w.reject(exited);});
const receive=()=>{
  if(exited)return Promise.reject(exited);
  if(messages.length)return Promise.resolve(messages.shift());
  const completion=Promise.withResolvers();waiting.push(completion);return completion.promise;
};
const signal=command=>{child.send(command);return receive();};
const issued=Date.now();
const counters=new Map();
const xml='<D:propfind xmlns:D="DAV:"><D:prop><D:displayname/><D:resourcetype/><D:current-user-privilege-set/></D:prop></D:propfind>';
const report='<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><D:getetag/><C:calendar-data/></D:prop></C:calendar-query>';
const paths={dav:'/dav/calendar/',report:'/dav/calendar/default/',calendar:'/calendar',inbox:'/inbox',mailbox:'/mailbox',search:'/mailbox?q=status',files:'/account/files',write:'/account/files'};
function workload(name,i){
  return name==='mixed'?['files','mailbox','dav','calendar','inbox','report','write','files'][i%8]:name;
}
const round=n=>Number(n.toFixed(2));
try{
  work=(await receive()).work;
  const {root,users,runKey,dimensions}=await receive();
  assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
  const meta={node:process.version,platform:process.platform,arch:process.arch,processors:availableParallelism(),
    fixture:dimensions,setupSeconds:round((Date.now()-issued)/1000),results:[]};
  const basic={dav:['PROPFIND',xml],report:['REPORT',report]};
  let number=0;
  async function send(name,i){
    const type=workload(name,i),n=(i+Math.floor(i/dimensions.active)*7)%dimensions.active;
    const user=users[n];
    const headers={'x-fixture-user':String(n),'x-fixture-key':runKey};
    let method='GET',body;
    if(basic[type]){
      [method,body]=basic[type];
      headers.authorization=user.basic;headers.depth='1';headers['content-type']='application/xml';
    }else if(type==='write'){
      method='POST';body=JSON.stringify({name:user.username+'-add-'+(++number)+'.txt',content:'ZmlsZQ=='});
      headers['content-type']='application/json';headers.origin='https://capacity.invalid';
      headers['x-authnjs-request']='account-consent';
    }
    if(body)headers['content-length']=String(Buffer.byteLength(body));
    const received=await new Promise((resolve,reject)=>{
      const req=request(root+paths[type],{method,headers,agent},res=>{
        let text='';
        res.setEncoding('utf8');
        res.on('data',chunk=>{text+=chunk;});
        res.on('end',()=>resolve({status:res.statusCode,text}));res.on('error',reject);
      });
      req.on('error',reject);
      req.setTimeout(30000,()=>req.destroy(Error('fixture timeout')));
      req.end(body);
    });
    const {status,text}=received;
    const expected=basic[type]?207:type==='write'?201:200;
    if(status!==expected)throw Error(type+' HTTP '+status);
    if(type==='dav')assert.ok(text.includes('/dav/calendar/default/'));
    if(type==='report')assert.equal(text.split('SUMMARY:'+user.username+' appointment ').length-1,dimensions.events);
    if(!basic[type]){
      const data=JSON.parse(text);
      if(type==='calendar')assert.ok(data.length===dimensions.events&&data.every(item=>item.title.startsWith(user.username+' appointment ')));
      if(type==='files')assert.ok(data.files.length>=dimensions.files&&data.files.every(item=>item.name.startsWith(user.username+'-')&&item.sha256?.length===64));
      if(type==='inbox')assert.equal(data.messages.length,dimensions.messages);
      if(type==='write')assert.ok(data.id);
      if(type==='mailbox'||type==='search')assert.ok(data.total===dimensions.messages&&data.messages.every(row=>row.subject.startsWith(user.username+' update ')));
    }
    return Buffer.byteLength(text);
  }
  async function run(name,concurrency,size,record){
    let issued=0,bytes=0;
    const samples=[];
    counters.clear();
    if(record)await signal('start');
    const start=performance.now();
    await Promise.all(Array.from({length:concurrency},async()=>{
      while(issued<size){
        const i=issued++,began=performance.now();
        try{bytes+=await send(name,i);}
        catch(error){
          if(!record||error.code==='ERR_ASSERTION')throw error;
          counters.set(error.message,(counters.get(error.message)??0)+1);
          continue;
        }
        samples.push(performance.now()-began);
      }
    }));
    const elapsed=performance.now()-start;
    if(!record)return;
    const resources=await signal('measure');
    samples.sort((a,b)=>a-b);
    const pct=p=>samples.length?round(samples[Math.ceil(p*samples.length)-1]):null;
    const result={name,concurrency,requests:size,errors:size-samples.length,failures:Object.fromEntries(counters),
      rps:round(samples.length*1000/elapsed),p50:pct(.50),p95:pct(.95),p99:pct(.99),elapsedMs:round(elapsed),receivedBytes:bytes,...resources};
    meta.results.push(result);
    console.error(name,concurrency,'rps',result.rps,'p95',result.p95,'errors',result.errors);
    if(result.errors)process.exitCode=1;
  }
  for(const name of (only.length?only:cases)){
    await run(name,4,dimensions.active,false);
    for(const level of smoke?[1,8]:args.includes('--stress')?[1,8,32,64,128]:[1,8,32]){
      const size=smoke?16:Math.max(level*4,['mailbox','search','report','dav'].includes(name)?128:256);
      await run(name,level,size,true);
    }
  }
  console.log(JSON.stringify(meta,null,2));
}finally{
  agent.destroy();
  if(child.exitCode===null&&!child.signalCode){
    const exit=once(child,'exit');
    if(child.connected)child.send('stop');else child.kill();
    await exit;
  }
  if(work&&resolve(dirname(work))===resolve(tmpdir())&&/^xid-capacity-[A-Za-z0-9]{6}$/.test(basename(work)))rmSync(work,{recursive:true});
}
