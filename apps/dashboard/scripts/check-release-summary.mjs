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
import {releaseHighlight} from '../src/release-summary.ts';

const history=JSON.parse(await readFile(new URL('../src/release-history.json',import.meta.url),'utf8'));
const skipped=history.slice(0,history.findIndex(release=>release.version==='1.10.0')).filter(release=>!release.nativeOnly);
assert.ok(skipped.some(release=>release.version==='1.10.2'&&release.fixes.length));
const fallback=releaseHighlight(skipped);
const misleading=/unavailable in this browser|did not respond/i;

// Runs in the page before the dashboard. `scenario` selects the browser model.
async function exercise(scenario){
  const calls={availability:0,create:0,summarize:0,destroy:0};
  const errors=[];
  window.addEventListener('error',event=>errors.push(String(event.error?.stack||event.message).slice(0,600)));
  window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason?.stack||event.reason).slice(0,600)));
  const availability={unavailable:'unavailable',hang:'hang',broken:'available',model:'available','dialog-model':'available','dialog-downloadable':'downloadable'}[scenario];
  // Headless Chrome may ship its own Summarizer. 'none' removes it; 'native' keeps it.
  if(scenario==='none')delete globalThis.Summarizer;
  if(scenario==='native'){
    const real=globalThis.Summarizer;
    if(real)for(const name of ['availability','create'])real[name]=new Proxy(real[name],{apply(fn,self,args){calls[name]++;return Reflect.apply(fn,self,args);}});
  }
  if(availability)globalThis.Summarizer={
    async availability(){calls.availability++;return availability==='hang'?new Promise(()=>{}):availability;},
    async create(){
      calls.create++;
      return {
        async summarize(){calls.summarize++;if(scenario==='broken')throw Error('model failed');return ' • Model sentence about Internet Accounts and offline use.\n';},
        destroy(){calls.destroy++;},
      };
    },
  };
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
  if(scenario.startsWith('dialog')){
    const dialog=await wait('release dialog',()=>document.querySelector('dialog.xc-release-dialog[open]'));
    const aside=dialog.querySelector('.xc-whats-new-summary');
    await wait('dialog summary',()=>aside.querySelector('p')?.textContent.trim());
    await settle(400);
    return {calls,rows:dialog.querySelectorAll('.xc-whats-new-highlights li').length,summary:aside.querySelector('p').textContent.trim(),
      text:dialog.innerText,allButton:[...dialog.querySelectorAll('button')].some(b=>b.textContent.trim()==='Read all changes'),
      headings:[...dialog.querySelectorAll('h3')].map(h=>h.textContent.trim()),more:dialog.querySelector('.xc-release-more')?.textContent.trim()??''};
  }
  await wait('changes heading',()=>document.querySelector('h1')?.textContent==='Changes since 1.10.0');
  const versions=[...document.querySelectorAll('.xc-release-entry h1')].map(h=>h.textContent.split(' · ')[0]);
  // The changelog can re-render once after startup; always use the current button.
  const button=()=>[...document.querySelectorAll('button')].find(b=>['Summarize on this device','Summarizing…'].includes(b.textContent.trim()));
  await wait('summarize button',()=>button()&&!button().disabled);
  await settle(1200);
  button().click();
  const read=()=>{
    const label=[...document.querySelectorAll('strong')].find(el=>el.textContent==='Changelog summary');
    return label?.closest('div')?.querySelectorAll('p')[1]?.textContent.trim();
  };
  await wait('summary shown',()=>read()&&(scenario==='native'||!button().disabled)&&(availability!=='available'||calls.summarize>0||calls.create>0));
  await settle(300);
  const first=read(),summarizeCalls=calls.summarize,busy=!!button()?.disabled;
  button().click();
  await settle(500);
  return {calls,versions,busy,summary:first,again:read(),repeatCalls:calls.summarize-summarizeCalls,text:document.body.innerText,
    intro:[...document.querySelectorAll('section p')].find(p=>p.textContent.startsWith('Includes'))?.textContent??''};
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
  // Diagnostic only: reports what this Chrome's own model does. Not an assertion.
  const {calls,busy,summary}=await run('native',changes);
  console.log(JSON.stringify({calls,stillSummarizing:busy,summary,usedReleaseNotes:summary===fallback}));
  process.exit(0);
}
const ok=name=>console.log('ok · '+name);

let r=await run('none',changes);
assert.deepEqual(r.versions,skipped.map(release=>release.version));ok('skipped range lists every release since 1.10.0');
assert.equal(r.summary,fallback);ok('no browser model shows the release-notes sentence');
assert.doesNotMatch(r.text,misleading);ok('no misleading model message without a model');
assert.doesNotMatch(r.intro,/download/);ok('no model download notice without a model');

r=await run('unavailable',changes);
assert.equal(r.summary,fallback);assert.equal(r.calls.create,0);ok('unavailable model keeps the release-notes sentence');
assert.doesNotMatch(r.text,misleading);ok('unavailable model shows no unavailable message beside a summary');

r=await run('hang',changes);
assert.equal(r.summary,fallback);assert.equal(r.calls.create,0);assert.equal(r.busy,false);ok('a model that never answers stops summarizing and keeps the release-notes sentence');

r=await run('broken',changes);
assert.equal(r.summary,fallback);ok('failing model falls back to the release-notes sentence');
assert.doesNotMatch(r.text,misleading);ok('failing model shows no error beside a usable summary');
assert.equal(r.calls.destroy,r.calls.create);ok('failing model session is released');

r=await run('model',changes);
assert.equal(r.summary,'Model sentence about Internet Accounts and offline use.');ok('working model summary is one clean sentence');
assert.equal(r.again,r.summary);assert.equal(r.repeatCalls,0);ok('repeat summary reuses the cached result');
assert.equal(r.calls.destroy,r.calls.create);ok('model session is released');

r=await run('dialog-model','/dashboard');
assert.ok(r.rows>0&&r.allButton);ok('What’s new dialog lists changes and links all changes');
assert.deepEqual(r.headings,['Highlights','Summary changelog']);ok('dialog labels partial highlights before the summary changelog');
const omitted=skipped.flatMap(release=>[...release.features,...release.fixes]).length-r.rows;
assert.equal(r.more,omitted+' more changes are in the full changelog.');ok('dialog counts omitted features and fixes');
assert.equal(r.summary,'Model sentence about Internet Accounts and offline use.');ok('dialog summarizes skipped releases with an available model');
assert.doesNotMatch(r.text,misleading);

r=await run('dialog-downloadable','/dashboard');
assert.equal(r.summary,fallback);assert.equal(r.calls.create,0);ok('dialog does not download a model and keeps the release-notes sentence');
assert.doesNotMatch(r.text,misleading);

console.log('Chrome passed skipped-release summaries without, with unavailable, failing and working browser models, and in the What’s new dialog.');
