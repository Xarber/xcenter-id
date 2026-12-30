// SPDX-License-Identifier: AGPL-3.0-only
// Run with Node 24. This client cannot select arbitrary targets or existing data.
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync,rmSync} from 'node:fs';
import {Agent,request} from 'node:http';
import {tmpdir,availableParallelism} from 'node:os';
import {basename,dirname,resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import {largeRoutes,checkLargeResponse} from './large-account-capacity.mjs';
const args=process.argv.slice(2);
const smoke=args.includes('--smoke');
const listing=args.find(a=>a.startsWith('--listing='));
if(listing&&(args.filter(a=>a!=='--smoke').length!==1||!/^--listing=(legacy|indexed|uploaded|parallel)$/.test(listing)))
  throw Error('Use --listing=legacy, --listing=indexed, --listing=uploaded or --listing=parallel, optionally with --smoke.');
if(listing)args.splice(args.indexOf(listing),1,'dashboard');
const check=args.includes('--check');
const endurance=args.includes('--endurance');
const soak=args.includes('--soak')||endurance;
const only=args.filter(a=>!a.startsWith('--'));
const accountCases=['profile','devices','switcher','activity','apps','records','edit','dashboard'];
const cases=['dav','report','calendar','inbox','mailbox','search','files','write','mixed',...accountCases];
const large=args.includes('--large-accounts');
const bursts=args.includes('--bursts');
if(bursts&&(!large||check))throw Error('Use --bursts with --large-accounts and without warmed-run --check.');
if(large&&args.some(a=>!['--large-accounts','--smoke','--check','--stress','--bursts'].includes(a)))throw Error('Use --large-accounts alone or with --smoke, --stress, --bursts or --check.');
const admin=args.includes('--admin');
const transfers=args.includes('--transfers');
const media=args.includes('--media');
const documents=args.includes('--documents');
const permissions=args.includes('--permissions');
if(permissions&&args.some(a=>a!=='--permissions'&&a!=='--smoke'&&a!=='--check'))throw Error('Use --permissions alone or with --smoke or --check.');
const appWrites=args.includes('--app-writes');
if(appWrites&&args.some(a=>a!=='--app-writes'&&a!=='--smoke'&&a!=='--check'))throw Error('Use --app-writes alone or with --smoke or --check.');
const appRecords=args.includes('--app-records');
if(appRecords&&args.some(a=>a!=='--app-records'&&a!=='--smoke'&&a!=='--check'))throw Error('Use --app-records alone or with --smoke or --check.');
const pins=args.includes('--pins');
if(pins&&args.some(a=>a!=='--pins'&&a!=='--smoke'))throw Error('Use --pins alone or with --smoke.');
const directories=args.includes('--directories');
if(directories&&args.some(a=>a!=='--directories'&&a!=='--smoke'))throw Error('Use --directories alone or with --smoke.');
if(documents&&args.some(a=>a!=='--documents'&&a!=='--smoke'))throw Error('Use --documents alone or with --smoke.');
if(media&&args.some(a=>a!=='--media'&&a!=='--smoke'&&a!=='--check'))throw Error('Use --media alone or with --smoke or --check.');
if(transfers&&args.some(a=>a!=='--transfers'&&a!=='--smoke'))throw Error('Use --transfers alone or with --smoke.');
const sessionMode=large||permissions||pins||directories||documents||media||transfers||admin||args.includes('--sessions')||only.some(name=>accountCases.includes(name));
if(only.some(name=>!cases.includes(name))||args.some(a=>a.startsWith('--')&&!['--smoke','--stress','--sessions','--soak','--endurance','--admin','--transfers','--media','--documents','--directories','--pins','--app-records','--app-writes','--permissions','--large-accounts','--bursts','--check'].includes(a)))
  throw Error('Use --check, --smoke, --stress, --sessions, --admin, --transfers, --media, --documents, --directories, --pins, --app-records, --app-writes, --permissions, --large-accounts, --soak or --endurance and optional scenarios '+cases.join(', '));
if(check&&(smoke||admin||endurance||only.length))throw Error('Use --check with a complete series, optionally --sessions or --stress.');
const budgets=JSON.parse(readFileSync(new URL('../../../config/performance-budgets.json',import.meta.url),'utf8')).api.isolatedCapacity;
if(endurance&&(only.length!==1||['write','mixed'].includes(only[0])))throw Error('Choose a single non-growing workload such as dashboard for --endurance.');
const child=fork(new URL('./capacity-fixture.mjs',import.meta.url),[smoke?'smoke':'full',sessionMode?'sessions':'basic',large?'large':permissions?'permissions':admin?'admin':directories?'directory':appRecords?'app-records':appWrites?'app-writes':'basic',bursts?'bursts':'steady',listing?.slice(10)??''],{execArgv:[],stdio:['ignore','ignore','inherit','ipc']});
let work;
const agent=new Agent({keepAlive:true,maxSockets:160,maxFreeSockets:160,timeout:3000});
// Independent traffic should never queue behind the benchmark driver's pool.
const probeAgent=large?new Agent({keepAlive:true,maxSockets:1,timeout:3000}):null;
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
Object.assign(paths,{profile:'/account/me',devices:'/account/devices',apps:'/account/connected-apps',activity:'/account/activity',
  switcher:'/account/switcher',records:'/records',edit:'/edit'});
function workload(name,i){
  if(name==='dashboard')return ['profile','devices','files','apps','activity','records','mailbox','calendar','switcher','edit'][i%10];
  return name==='mixed'?['files','mailbox','dav','calendar','inbox','report','write','files'][i%8]:name;
}
const round=n=>Number(n.toFixed(2));
try{
  work=(await receive()).work;
  const {root,users,runKey,dimensions}=await receive();
  assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
  const {firstPage}=dimensions;
  delete dimensions.firstPage;
  const meta={node:process.version,platform:process.platform,arch:process.arch,processors:availableParallelism(),
    fixture:dimensions,sessionMode,soakSeconds:soak?8:0,setupSeconds:round((Date.now()-issued)/1000),results:[]};
  const recordRoutes=bursts?{treeAlbum:'/account/files',mailSearch:'/account/inbox?folder=INBOX&q=receipt',
    mailSort:'/account/inbox?folder=INBOX&sort=subject'}:large?largeRoutes:permissions?{
    allGrants:'/account/app-data-permissions',singleGrant:'/account/app-data-permissions?client=app-19',
    sharingSources:'/account/app-storage/'+dimensions.registration,appFolders:'/account/files'
  }:appWrites?{serviceWrite:'/v1/apps/capacity/data/feed/',userWrite:'/v1/apps/capacity/data/personal/'}:{appPage:'/v1/apps/capacity/data/posts',appShared:'/v1/apps/capacity/data/letters',
    appPublic:'/public/apps/capacity/data/posts',appPoint:'/public/apps/capacity/data/posts/'+dimensions.publicSample};
  const grouped=large||permissions||appRecords||appWrites;
  const scenarios=grouped?Object.keys(recordRoutes):only.length?only:
    admin||transfers||media||documents||directories||pins?[]:sessionMode?accountCases:cases.filter(n=>!accountCases.includes(n));
  if(grouped)Object.assign(paths,recordRoutes);
  const basic={dav:['PROPFIND',xml],report:['REPORT',report]};
  let number=0;
  async function send(name,i){
    const type=workload(name,i);
    // Cover every owner for every route, even with 32 owners and a ten-route mix.
    let n=listing?Math.floor(i/10)%dimensions.active:(i+Math.floor(i/dimensions.active)*7)%dimensions.active;
    if(large)n=type==='devices'?users.length-1:i%dimensions.large.owners;
    else if(['sharingSources','appShared','userWrite'].includes(type))n=0;
    const user=users[n];
    const headers={'x-fixture-user':String(n),'x-fixture-key':runKey};
    let method='GET',body,suffix='';
    if(type==='treeLeaf'||type==='treeAlbum')suffix='?folder='+(type==='treeLeaf'?user.leaf:user.album);
    if(basic[type]){
      [method,body]=basic[type];
      headers.authorization=user.basic;headers.depth='1';headers['content-type']='application/xml';
    }else if(appWrites){
      suffix='new-'+(++number);
      headers['content-type']='application/json';
      headers['if-match']='"0"';
      method='PUT';
      body=JSON.stringify({public:false,data:{note:suffix}});
    }else if(type==='edit'){
      method='POST';
    }else if(type==='write'){
      method='POST';body=JSON.stringify({name:user.username+'-add-'+(++number)+'.txt',content:'ZmlsZQ=='});
      headers['content-type']='application/json';headers.origin='https://capacity.invalid';
      headers['x-authnjs-request']='account-consent';
    }
    if(body)headers['content-length']=String(Buffer.byteLength(body));
    const received=await new Promise((resolve,reject)=>{
      const connection=large&&type==='devices'?probeAgent:agent;
      const req=request(root+paths[type]+suffix,{method,headers,agent:connection},res=>{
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
      if(large&&type!=='devices')checkLargeResponse(type,user,data,dimensions);
      if(type==='allGrants'||type==='singleGrant'){
        assert.equal(data.permissions.length,type==='singleGrant'?4:16);
        assert.ok(data.permissions.every(p=>p.enabled===(n%2===0)&&p.linked&&p.destinationIcon&&p.sourceIcon&&
          (type!=='singleGrant'||p.destination==='app-19')));
      }
      if(type==='appFolders'){
        assert.equal(data.appContainers.length,dimensions.linked);
        assert.equal(new Set(data.appContainers.map(row=>row.client)).size,dimensions.linked);
        assert.ok(data.appContainers.every(row=>row.icon&&row.records===1&&row.bytes>0&&row.showInFiles&&
          !row.canManage&&!row.canBrowse&&row.visibleBytes===0));
      }
      if(type==='sharingSources'){
        assert.equal(data.sources.length,4);
        assert.ok(data.sources.every((s,i)=>s.client==='app-'+i&&s.collections.length===4));
      }
      if(appWrites)assert.ok(data.id===suffix&&data.sha256?.length===64&&data.revision===1&&!data.public);
      if(type==='appPage'){
        const source=users[(n+users.length-1)%users.length].username;
        assert.equal(data.records.length,50);
        assert.equal(data.nextCursor,null);
        assert.equal(data.records.filter(r=>r.shared).length,10);
        assert.ok(data.records.every(r=>!r.public&&r.data.writer===(r.shared?source:user.username)&&r.sha256.length===64));
      }
      if(type==='appPublic'||type==='appShared'){
        assert.equal(data.records.length,100);
        assert.equal(data.nextCursor,type==='appShared'||dimensions.accounts>1000?firstPage[type].at(-1):null);
        assert.ok(data.records.every((r,i)=>r.public===(type==='appPublic')&&r.data.writer==='external'&&
          (type!=='appShared'||r.shared===true)&&r.id===firstPage[type][i]));
      }
      if(type==='appPoint')assert.ok(data.public&&data.id===dimensions.publicSample&&data.data.writer==='external');
      if(type==='profile'){
        assert.equal(data.account?.profile?.username,user.username);
        assert.equal(data.account?.emailCodeAddress,user.username+'@example.invalid');
        assert.equal(data.account?.passkeys?.[0]?.label,user.username+' key');
      }
      if(type==='devices')assert.ok(data.devices.length===2&&data.devices.filter(d=>d.current).length===1);
      if(type==='apps')assert.ok(data.apps.length===20&&data.apps.every(app=>app.label.startsWith(user.username+' app ')));
      if(type==='activity')assert.ok(data.events.length===20&&data.events.every(e=>e.subject===user.username));
      if(type==='switcher')assert.ok(data.accounts.length===1&&data.accounts[0].current&&data.accounts[0].username===user.username);
      if(type==='records')assert.ok(data.records.length===dimensions.records&&data.records.every(r=>r.value.user===user.username&&r.sha256.length===64));
      if(type==='edit')assert.ok(data.revision>1);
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
    if(record)await signal(bursts&&name.startsWith('mail')?'burst':'start');
    const start=performance.now();
    let done=false,elapsed;
    const pulses=[];
    const watch=async()=>{
      while(!done){
        await delay(5);
        if(done)break;
        const before=performance.now();
        await send('devices',0);
        pulses.push(performance.now()-before);
      }
    };
    const load=Promise.all(Array.from({length:concurrency},async()=>{
      while(soak&&record?performance.now()-start<8000:issued<size){
        const i=issued++,began=performance.now();
        try{
          const received=await send(name,i);
          bytes+=received;
        }
        catch(error){
          if(!record||error.code==='ERR_ASSERTION')throw error;
          counters.set(error.message,(counters.get(error.message)??0)+1);
          continue;
        }
        samples.push(performance.now()-began);
      }
    })).finally(()=>{done=true;elapsed=performance.now()-start;});
    await Promise.all([load,large&&record?watch():null]);
    if(!record)return;
    const resources=await signal('measure');
    if(appWrites)assert.ok(bytes>=samples.length*100,'Missing response bytes');
    samples.sort((a,b)=>a-b);
    const pct=p=>samples.length?round(samples[Math.ceil(p*samples.length)-1]):null;
    const result={name,concurrency,requests:issued,errors:issued-samples.length,failures:Object.fromEntries(counters),
      rps:round(samples.length*1000/elapsed),p50:pct(.50),p95:pct(.95),p99:pct(.99),elapsedMs:round(elapsed),receivedBytes:bytes,...resources};
    if(large)Object.assign(result,{otherReads:pulses.length,maxOtherReadMs:pulses.length?round(Math.max(...pulses)):null});
    meta.results.push(result);
    console.error(name,concurrency,'rps',result.rps,'p95',result.p95,'errors',result.errors,'rss',result.rssMiB);
    if(result.rssMiB>budgets.maxResidentMiB)throw Error('Fixture memory limit reached.');
    if(result.errors)process.exitCode=1;
  }
  if(pins){
    const {measurePins}=await import('./pin-capacity.mjs');
    await measurePins({root,runKey,signal,meta,maxResidentMiB:budgets.maxResidentMiB,pulse:()=>send('devices',dimensions.active-1)});
  }
  if(directories){
    const {measureDirectories}=await import('./directory-capacity.mjs');
    await measureDirectories({root,runKey,signal,meta,maxResidentMiB:budgets.maxResidentMiB,pulse:()=>send('devices',dimensions.active-1)});
  }
  if(documents){
    const {measureDocuments}=await import('./document-capacity.mjs');
    await measureDocuments({root,runKey,signal,small:smoke,meta,maxResidentMiB:budgets.maxResidentMiB,pulse:()=>send('devices',dimensions.active-1)});
  }
  if(media){
    const {measureMedia}=await import('./media-capacity.mjs');
    await measureMedia({root,runKey,signal,small:smoke,meta,maxResidentMiB:budgets.maxResidentMiB});
  }
  if(transfers){
    const {measureTransfers}=await import('./transfer-capacity.mjs');
    await measureTransfers({root,runKey,signal,small:smoke,meta,maxResidentMiB:budgets.maxResidentMiB});
  }
  if(admin){
    // Measure both search time and the cost to an unrelated signed-in user
    // during the search. No fixed production URL or admin access is used.
    for(const query of ['user','person','user0']){
      const start=performance.now(),pulses=[];
      let done=false;
      await signal('start');
      const search=fetch(root+'/account/admin/search?section=users&q='+query,{
        headers:{'x-fixture-user':'0','x-fixture-key':runKey},
      }).then(async res=>{
        assert.equal(res.status,200);
        const {groups:{users:found}}=await res.json();
        assert.equal(found.total,query==='user0'?1:dimensions.searchable);
        assert.equal(found.items.length,Math.min(found.total,10));
        assert.equal(found.items[0].username,'user0');
      }).finally(()=>{done=true;});
      const heartbeat=async()=>{
        do{
          await delay(5);
          const before=performance.now();
          await send('devices',1);
          pulses.push(performance.now()-before);
        }while(!done);
      };
      await Promise.all([search,heartbeat()]);
      const metrics=await signal('measure');
      const result={name:'admin-'+query,elapsedMs:round(performance.now()-start),
        concurrentReads:pulses.length,maxReadMs:round(Math.max(...pulses)),...metrics};
      meta.results.push(result);
      console.error(result.name,result.elapsedMs,'ms',result.concurrentReads,'reads max',result.maxReadMs);
    }
  }
  for(const name of scenarios){
    if(listing){
      for(let pass=0;pass<3;pass++){
        await run(name,smoke?8:128,dimensions.active*20,true);
        const result=meta.results.at(-1);
        result.pass=pass+1;
        assert.equal(result.indexedFiles,dimensions.files*dimensions.active);
      }
      continue;
    }
    if(large)agent.destroy();
    if(bursts){
      const size=smoke?8:args.includes('--stress')?128:32;
      await run(name,size,size,true);
      continue;
    }
    await run(name,4,dimensions.active,false);
    for(const level of endurance?Array(10).fill(64):smoke?[1,8]:args.includes('--stress')?[1,8,32,64,128]:[1,8,32]){
      const size=smoke?16:grouped?Math.max(96,level*3):Math.max(level*4,['mailbox','search','report','dav'].includes(name)?128:256);
      if(soak)await run(name,level,level*2,false);
      await run(name,level,size,true);
    }
  }
  if(check){
    const evaluated=meta.results.filter(r=>r.concurrency===budgets.concurrency);
    const violations=evaluated.filter(r=>r.errors>budgets.maximumErrors||!Number.isFinite(r.p95)||
      !(r.p95<=budgets.maxP95Ms[r.name])||
      (large&&(!Number.isFinite(r.maxOtherReadMs)||r.maxOtherReadMs>budgets.maxOtherReadMs))||
      r.rps<(budgets.minRequestsPerSecond[r.name]??0));
    const expected=media?['photoOverlap','photoGrid','photoReopen','photoFull']:scenarios;
    assert.deepEqual(evaluated.map(r=>r.name).sort(),[...expected].sort(),'Missing or duplicate capacity measurements.');
    meta.budget={concurrency:budgets.concurrency,assessed:evaluated.length,violations:violations.map(r=>r.name)};
    if(violations.length){
      process.exitCode=1;
      console.error('Capacity budget exceeded',meta.budget.violations);
    }
  }
  console.log(JSON.stringify(meta,null,2));
}finally{
  agent.destroy();
  probeAgent?.destroy();
  if(child.exitCode===null&&!child.signalCode){
    const exit=once(child,'exit');
    if(child.connected)child.send('stop');else child.kill();
    await exit;
  }
  if(work&&resolve(dirname(work))===resolve(tmpdir())&&/^xid-capacity-[A-Za-z0-9]{6}$/.test(basename(work)))rmSync(work,{recursive:true});
}
