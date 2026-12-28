// SPDX-License-Identifier: AGPL-3.0-only
// Start a local Expo web dev server on port 8137 before running this check.
// Exercises changelog summaries for skipped releases with no browser model,
// an unavailable model, a failing model, a working model and the What's new
// dialog. Loopback fixture, disposable profiles, external hosts unresolvable.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {summaryPlan} from '../src/release-summary.ts';

const history=JSON.parse(await readFile(new URL('../src/release-history.json',import.meta.url),'utf8'));
const skipped=history.slice(0,history.findIndex(release=>release.version==='1.10.0')).filter(release=>!release.nativeOnly);
assert.ok(skipped.some(release=>release.version==='1.10.2'&&release.fixes.length));
const planned=summaryPlan(skipped,'en').parts;
// Runs in the page before the dashboard. `scenario` selects the browser model.
async function exercise(scenario){
  const calls={availability:0,create:0,summarize:0,destroy:0,input:[]};
  const errors=[];
  window.addEventListener('error',event=>errors.push(String(event.error?.stack||event.message).slice(0,600)));
  window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason?.stack||event.reason).slice(0,600)));
  const availability={unavailable:'unavailable',hang:'hang',broken:'available',model:'available','dialog-model':'available','dialog-downloadable':'downloadable'}[scenario];
  // Headless Chrome may ship its own Summarizer. 'none' removes it; 'native' keeps it.
  if(scenario!=='native')delete globalThis.LanguageModel;
  if(['none','prompt'].includes(scenario))delete globalThis.Summarizer;
  if(scenario==='prompt')globalThis.LanguageModel={
    async availability(){calls.availability++;return 'available';},
    async create({expectedOutputs}){
      if(expectedOutputs[0].languages[0]!=='en')throw Error('Missing output language');
      calls.create++;
      let used=false;
      return {
        async prompt(input){
          if(used||calls.create!==calls.destroy+1)throw Error('Mixed release contexts');
          used=true;
          calls.input.push(input.split('\n\nIn your own words')[0]);
          return 'Generated part '+calls.create+'.';
        },
        destroy(){calls.destroy++;},
      };
    },
  };
  if(scenario==='native'){
    const real=globalThis.Summarizer;
    if(real)for(const name of ['availability','create'])real[name]=new Proxy(real[name],{apply(fn,self,args){calls[name]++;return Reflect.apply(fn,self,args);}});
  }
  if(availability)globalThis.Summarizer={
    async availability(){calls.availability++;return availability==='hang'?new Promise(()=>{}):availability;},
    async create(){
      calls.create++;
      return {
        async summarize(input){
          calls.summarize++;
          calls.input.push(input);
          if(scenario==='broken'&&calls.summarize===1)throw Error('model failed');
          return ' • Generated part '+calls.summarize+'.\n';
        },
        destroy(){calls.destroy++;},
      };
    },
  };
  localStorage.setItem('xid.release-summary.v6.en.invalid','Obsolete preset');
  const account={id:'12345678-1234-4234-8234-123456789019',profile:{username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false},passkeys:[],emails:[]};
  const transport=window.fetch.bind(window);
  window.fetch=async (url,options)=>{
    const target=new URL(url.url||url,location.origin);
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    const path=target.pathname.slice(9);
    if(path==='me')return Response.json({account,sessionExpiresAt:Date.now()+180000});
    if(path==='file-container-preferences')return Response.json({showAll:true,developerRecords:false});
    return Response.json({accounts:[],entries:[],sources:[],friends:[],apps:[],events:[],items:[],ok:true,devices:[],requests:[],contacts:[],messages:[],folders:[],grants:[],collections:[],linked:[],sessions:[],outgoing:[],incoming:[],aliases:[],clients:[],total:0});
  };
  localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
  localStorage.setItem('authnjs.dashboard.lastRelease','1.10.0');
  const wait=async(name,fn)=>{
    for(let i=0;i<220;i++){
      if(errors.length)throw Error(name+' · '+errors.join(' '));
      const value=fn();
      if(value)return value;
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    throw Error(name+' | '+(document.querySelector('.xc-changelog section')?.outerHTML??document.body?.innerText).slice(0,900));
  };
  const settle=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const finished=()=>document.querySelector('.xc-local-summary:not([data-state="busy"]):not([data-state="idle"])');
  const lines=()=>[...document.querySelectorAll('.xc-summary-result p')].map(p=>p.textContent.trim());
  if(scenario.startsWith('dialog')){
    const dialog=await wait('release dialog',()=>document.querySelector('dialog.xc-release-dialog[open]'));
    const control=await wait('dialog summary',finished);
    const more=control.querySelector('button[aria-expanded]');
    const initial=lines().length;
    more?.click();
    await settle(180);
    return {calls,initial,summary:lines(),rows:dialog.querySelectorAll('.xc-whats-new-highlights li').length,
      text:dialog.innerText,allButton:[...dialog.querySelectorAll('button')].some(b=>b.textContent.trim()==='Read all changes'),
      headings:[...dialog.querySelectorAll('h3')].map(h=>h.textContent.trim()),more:dialog.querySelector('.xc-release-more')?.textContent.trim()??''};
  }
  await wait('changes heading',()=>document.querySelector('h1')?.textContent==='Changes since 1.10.0');
  await settle(250);
  const versions=[...document.querySelectorAll('.xc-release-entry h1')].map(h=>h.textContent.split(' · ')[0]);
  const button=await wait('summarize button',()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Summarize on this device'));
  button.click();
  const control=await wait('model completed',finished);
  const summary=lines(),status=control.dataset.state,text=control.innerText;
  const retry=control.querySelector('button');
  if(scenario==='broken'){
    retry.click();
    await wait('retry succeeded',()=>document.querySelector('[data-state=ready] .xc-summary-result'));
  }
  return {calls,versions,status,summary,text,again:lines(),retry:!!retry};
}

async function run(scenario,page){
  const result=Promise.withResolvers();
  const server=createServer(async(req,res)=>{
    try{
      if(req.url==='/result'){
        let message='';
        for await(const part of req)message+=part;
        if(message.startsWith('ok '))result.resolve(JSON.parse(message.slice(3)));else result.reject(Error(scenario+': '+message));
        return res.end();
      }
      const url=new URL(req.url,'http://127.0.0.1:8137');
      if(url.origin!=='http://127.0.0.1:8137')return res.writeHead(400).end();
      const html=url.pathname===new URL(page,url.origin).pathname;
      const upstream=await fetch(html?url.origin:url,{redirect:'error'});
      res.setHeader('content-type',upstream.headers.get('content-type')||'application/octet-stream');
      if(!html)return res.end(Buffer.from(await upstream.arrayBuffer()));
      const script='<script>const post=body=>fetch("/result",{method:"POST",body});('+exercise+')('+JSON.stringify(scenario)+').then(value=>post("ok "+JSON.stringify(value)),error=>post(String(error)))</script>';
      res.end((await upstream.text()).replace('</head>',()=>script+'</head>'));
    }catch{res.writeHead(502).end();}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const profile=await mkdtemp(join(tmpdir(),'xid-summary-'));
  const chrome=spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
    ['--headless','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+page],{stdio:'ignore'});
  chrome.once('error',result.reject);
  const timer=setTimeout(()=>result.reject(Error(scenario+': browser timeout')),60000);
  try{return await result.promise;}
  finally{
    clearTimeout(timer);
    chrome.kill();
    server.close();
    server.closeAllConnections();
    if(chrome.exitCode===null&&chrome.pid)await once(chrome,'exit');
    await rm(profile,{recursive:true,force:true,maxRetries:3});
  }
}

const changes='/changelog?changes=1&since=1.10.0';
if(process.argv.includes('--native')){
  const {calls,status,summary}=await run('native',changes);
  console.log(JSON.stringify({calls,status,summary}));
  process.exit(0);
}
const ok=name=>console.log('ok · '+name);
for(const scenario of ['none','unavailable','hang','broken']){
  const result=await run(scenario,changes);
  assert.deepEqual(result.versions,skipped.map(release=>release.version));
  assert.deepEqual(result.summary,[]);
  assert.doesNotMatch(result.text,/Obsolete preset|You can now/);
  assert.ok(result.retry);
  assert.equal(result.status,['none','unavailable'].includes(scenario)?'unavailable':'failed');
  if(scenario==='broken')assert.equal(result.again.length,planned.length);
  else assert.equal(result.calls.create,0);
  assert.equal(result.calls.destroy,result.calls.create);
  ok(scenario+' · complete release history, no substitute and retry available');
}
for(const scenario of ['model','prompt','dialog-model']){
  const r=await run(scenario,scenario==='dialog-model'?'/dashboard':changes);
  assert.deepEqual(r.calls.input,planned.map(part=>part.notes));
  assert.deepEqual(r.summary,planned.map((_,index)=>'Generated part '+(index+1)+'.'));
  assert.equal(r.calls.destroy,scenario==='prompt'?planned.length:1);
  if(scenario==='dialog-model'){
    assert.equal(r.initial,1);
    assert.match(r.text,/AI summaries can miss details/);
    assert.ok(r.rows>0&&r.rows<=3&&r.allButton);
    assert.deepEqual(r.headings,['Highlights','On-device summary']);
    const omitted=skipped.flatMap(release=>[...release.features,...release.fixes]).length-r.rows;
    assert.equal(r.more,omitted+' more changes are in the full changelog.');
  }
  ok(scenario+' · every change processed, complete result readable and model released');
}
const noDownload=await run('dialog-downloadable','/dashboard');
assert.equal(noDownload.calls.create,0);
assert.deepEqual(noDownload.summary,[]);
assert.match(noDownload.text,/On-device AI/);
assert.ok(noDownload.allButton);
ok('no automatic downloads or preset fallback');
