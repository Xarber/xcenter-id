// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {isAuthorization} from './authorization-route.ts';
import {nativeSessionCancellation,parseNativeCallback,canceledNativeSession} from './native-callback.ts';

const challenge='c'.repeat(43),state='s'.repeat(43);
const native='/native-session?'+new URLSearchParams({challenge,state});
const app='/interaction/abc123456789';
const entry=(next,page='/signin')=>page+'?'+new URLSearchParams({continue:next});

test('exported first paint and app agree on authorization routes before session restoration',()=>{
  const directory=mkdtempSync(join(tmpdir(),'xid-authorization-'));
  try{
    const index=join(directory,'index.html');
    writeFileSync(index,'<html><head></head><body><div id="root"></div></body></html>');
    execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/prepare-web.mjs',import.meta.url)),directory]);
    const source=readFileSync(index,'utf8').match(/<div id="root"><\/div><script>([\s\S]*?)<\/script>/)?.[1];
    assert.ok(source);
    function check(path,expected){
      const location=new URL(path,'https://identity.example.test');
      const target=location.pathname==='/native-session'?location.pathname+location.search:location.searchParams.get('continue')??'';
      assert.equal(isAuthorization(location.pathname,target),expected,path);
      let shown;
      const document={createElement:()=>({setAttribute(){}}),getElementById:()=>({replaceChildren(status){shown=status;}})};
      runInNewContext(source,{location,document,URLSearchParams});
      assert.equal(!!shown,expected,path);
      if(shown)assert.equal(shown.textContent,'Loading authorization…');
    }
    for(const path of [entry(app),entry(app,'/signup'),entry(app,'/dashboard'),entry(app,'/profile'),
      entry(app,'/'),entry('/app-approval/'+state),entry('/account-approval/'+state),native,entry(native)])check(path,true);
    for(const path of ['/dashboard','/signin','/signup',entry('/files'),entry('/interaction/short'),entry('//app.example.test/'),
      entry(app+'?url=https://other.example.test'),entry(app,'/files'),native+'&callback_scheme=other'])check(path,false);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('first-party session cancellation is bound to the calling scheme and state, with no code to redeem',()=>{
  for(const scheme of ['authnjs-dashboard','xcenter-id']){
    const result=nativeSessionCancellation(native+(scheme==='xcenter-id'?'&callback_scheme='+scheme:''));
    assert.equal(result,scheme+'://session?error=access_denied&state='+state);
    const valid=(url,nonce=state)=>canceledNativeSession(parseNativeCallback(url,'session',scheme),nonce);
    assert.equal(valid(result),true);
    assert.equal(valid(result,'other'),false);
    for(const other of [result+'&state=other',result+'&code=value',result+'&access_token=other',result.replace('session','reauth'),
      result.replace('access_denied','invalid_scope'),result.replace(scheme,'unknown')])assert.equal(valid(other),false);
  }
  for(const invalid of [null,app,native+'&state=duplicate',native+'&callback_scheme=other',native+'#redirect'])
    assert.equal(nativeSessionCancellation(invalid),null);
});
