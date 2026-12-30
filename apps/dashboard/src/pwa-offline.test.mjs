import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

test('offline worker falls back for account pages without caching authenticated responses', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'xcenter-pwa-'));
  try {
    writeFileSync(join(directory,'index.html'), '<html><head></head><body></body></html>');
    copyFileSync(new URL('../public/offline.html', import.meta.url), join(directory,'offline.html'));
    execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/prepare-web.mjs', import.meta.url)), directory]);

    const listeners = new Map();
    const origin = 'https://identity.example.test';
    const offlinePage = new Response('Offline fallback');
    const publicShell = new Response('Public app shell');
    let online = false, missing = false, calls = 0;
    runInNewContext(readFileSync(join(directory, 'service-worker.js'), 'utf8'), {
      URL, Response,
      self:{location:{origin}, addEventListener:(event,handler)=>listeners.set(event,handler)},
      fetch: async () => {
        calls++; if (!online) throw new TypeError('Network unavailable');
        return new Response('Online account page');
      },
      caches:{open:async()=>({match:async path=>path==='/offline.html'?offlinePage:path==='/'&&!missing?publicShell:undefined})},
    });

    function navigate(path, mode='navigate', method='GET') {
      let response;
      listeners.get('fetch')({
        request:{url:new URL(path,origin).href,method,mode},
        respondWith:value=>{ response=value; },
      });
      return response;
    }

    assert.equal(await navigate('/permissions/xid-test?view=detail'), publicShell);
    assert.equal(await navigate('/docs/sdk/upload-file'), publicShell);
    assert.equal(await navigate('/offline-downloads'), publicShell);
    assert.equal(await navigate('/files'), publicShell);
    assert.equal(navigate('/offline-downloads?session=private'), undefined);
    assert.equal(await navigate('/profile'),publicShell);
    assert.equal(navigate('/profile','cors'), undefined);
    assert.equal(navigate('/profile','navigate','POST'), undefined);
    assert.equal(navigate('/account/me'), undefined);
    assert.equal(navigate('/interaction/consent'), undefined);
    assert.equal(navigate('https://other.example.test/profile'), undefined);
    online = true;
    for(const route of ['/', '/dashboard','/profile','/devices','/security','/permissions','/apps','/files?folder=abc','/storage','/mail','/calendar','/contacts','/friends','/settings','/admin','/support','/developer']){
      assert.equal(await navigate(route), publicShell,route);
    }
    for(const route of ['/signin','/signup','/?continue=/profile','/profile?request=x','/dashboard?addAccount=1']){
      assert.equal(navigate(route),undefined,route);
    }
    assert.equal(calls,0);
    missing=true;
    online=false;
    assert.equal(await navigate('/profile'),offlinePage);
    online=true;
    assert.equal(await (await navigate('/profile')).text(), 'Online account page');
  } finally {
    rmSync(directory, { recursive:true, force:true });
  }
});

test('upgrade activates only after a complete export and never refreshes open editors',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'xid-upgrade-'));
  try {
    const revision='12'.repeat(20);
    writeFileSync(join(directory,'index.html'),'<html><head></head><body>New version</body></html>');
    writeFileSync(join(directory,'offline.html'),'Offline');
    execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/prepare-web.mjs',import.meta.url)),directory],
      {env:{...process.env,GITHUB_SHA:revision}});
    const html=readFileSync(join(directory,'index.html'),'utf8');
    assert.match(html,new RegExp('xid-web-revision" content="'+revision+'"'));
    const listeners=new Map(),dropped=[];
    const origin='https://identity.example.test';
    const current='authnjs-static-current';
    const notes=readFileSync(join(directory,'assets/xid-update.json'),'utf8');
    assert.match(JSON.parse(notes).version,/^\d+\.\d+\.\d+/);
    let claimed=0,activated=0,partial=true,staleNotes=false;
    const cache={
      async addAll(requests){
        for(const request of requests) {
          assert.equal(request.credentials,'omit');
          assert.equal(request.cache,'reload');
          assert.equal(request.redirect,'error');
          assert.equal(new URL(request.url).origin,origin);
        }
        assert.deepEqual(Array.from(requests,r=>new URL(r.url).pathname).sort(),['/','/assets/xid-update.json','/offline.html']);
      },
      match:async path=>new Response(path==='/assets/xid-update.json'?(staleNotes?'{}':notes):
        path!=='/'?'Offline':partial?'Old version':html)
    };
    runInNewContext(readFileSync(join(directory,'service-worker.js'),'utf8'),{
      URL, Request,Response,
      self:{location:{origin},crypto:globalThis.crypto,addEventListener:(type,fn)=>listeners.set(type,fn),
        clients:{matchAll:async()=>[{},{}],claim:async()=>claimed++},skipWaiting:async()=>activated++},
      caches:{open:async()=>cache,keys:async()=>['uncorrelated','authnjs-static-older',current],delete:async key=>dropped.push(key)}
    });
    function start(type){let promise;listeners.get(type)({waitUntil:value=>promise=value});return promise;}
    await assert.rejects(start('install'),/Inconsistent/);
    assert.equal(activated,0);
    assert.match(dropped.shift(),/^authnjs-static-[0-9a-f]{20}$/);
    partial=false;
    staleNotes=true;
    await assert.rejects(start('install'),/Inconsistent/);
    assert.equal(activated,0);
    assert.match(dropped.shift(),/^authnjs-static-[0-9a-f]{20}$/);
    staleNotes=false;
    await start('install'); assert.equal(activated,1);
    await start('activate');assert.equal(claimed,1);
    assert.deepEqual(dropped,['authnjs-static-older']);
    let reply;
    listeners.get('message')({data:{type:'xid-check-shell'},ports:[{postMessage:value=>reply=value}]});
    assert.ok(html.includes('xid-shell" content="'+reply.shell+'"'));
    assert.match(reply.version,/^\d+\.\d+\.\d+/);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
