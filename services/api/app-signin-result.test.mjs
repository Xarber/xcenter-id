// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSamples} from './samples.mjs';
import {createConsentTest} from './velunivo-consent-preview.mjs';

const issuer='https://id.example.test';
const metadata={issuer,authorization_endpoint:issuer+'/auth',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks'};
const configurations=[
  ['hosted sample',issuer,'/samples/places-demo','places-demo'],
  ['external sample','https://notes.example.test','','notes-external'],
  ['consent preview','https://consent-test.xcenter.it','','consent-fixture'],
];
for(const [name,origin,base,id] of configurations)test(name+' returns to the app once on Cancel and never exchanges a code',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async input=>{
    requests.push(new URL(input).pathname);
    return Response.json(metadata);
  });
  const handler=id==='consent-fixture'?createConsentTest({issuer,clientId:id,secret:'fixture'}):
    createSamples({issuer,configuration:{clients:[{client_id:id,client_name:'Test',client_secret:'fixture',
      redirect_uris:[origin+base+'/callback']}]}});
  async function visit(path,cookie){
    const headers=new Headers();
    const res={
      setHeader:(key,value)=>headers.set(key,value),
      writeHead(status,values){
        this.status=status;
        for(const [key,value] of Object.entries(values))headers.set(key,value);
        return this;
      },
      end(body){this.body=body;},
    };
    await handler({method:'GET',headers:{cookie}},res,new URL(base+path,origin));
    return {status:res.status,headers,body:res.body};
  }
  const start=await visit('/start');
  assert.equal(start.status,303);
  const cookie=start.headers.get('set-cookie').split(';')[0];
  const state=new URL(start.headers.get('location')).searchParams.get('state');
  assert.ok(state);
  const cancel='/callback?'+new URLSearchParams({state,iss:issuer,error:'access_denied',error_description:'The user declined.'});
  for(const path of [cancel+'&state=another',cancel+'&code=mixed',cancel.replace(state,'other'),
    cancel.replace(encodeURIComponent(issuer),'other'),cancel+'&error=another',cancel+'&error_description=other']){
    assert.equal((await visit(path,cookie)).status,400);
  }
  const returned=await visit(cancel+'&returnTo=https://unrelated.example.test',cookie);
  assert.equal(returned.status,303);
  assert.equal(returned.headers.get('location'),base||'/');
  assert.match(returned.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await visit(cancel,cookie)).status,400);
  assert.equal((await visit('')).status,200);
  assert.deepEqual(requests,['/.well-known/openid-configuration']);
  const next=await visit('/start');
  const rejected='/callback?'+new URLSearchParams({
    state:new URL(next.headers.get('location')).searchParams.get('state'),iss:issuer,
    error:'access_denied',error_description:'App authorization changed.',
  });
  const failure=await visit(rejected,next.headers.get('set-cookie').split(';')[0]);
  assert.equal(failure.status,400);
  assert.match(failure.body,/Sign-in failed/);
});
