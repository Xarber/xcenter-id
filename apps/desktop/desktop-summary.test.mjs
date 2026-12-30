// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDesktopSummary} from './desktop-summary.mjs';

function environment(generate){
  const sender={mainFrame:{url:'https://id.xcenter.it/changelog'},getURL:()=>sender.mainFrame.url};
  const event={sender,senderFrame:sender.mainFrame};
  const owner={isDestroyed:()=>false,webContents:sender};
  return {event,api:createDesktopSummary({binary:'helper',currentWindow:()=>owner,generate})};
}

test('the summary bridge accepts only the dashboard top frame with a bounded release batch',async()=>{
  const id=randomUUID(),requests=[];
  const {event,api}=environment(async(binary,request)=>{requests.push(request);return 'A local result.';});
  for(const caller of [{...event,sender:{}},{...event,senderFrame:{...event.senderFrame}},{...event,senderFrame:null}]){
    assert.equal(await api.generate(caller,id,'Update','en'),null);
  }
  for(const [request,notes,language] of [[id,'','en'],[id,'x'.repeat(1401),'it'],[id,'Valid','other'],['invalid','Valid','en'],[id,{},'en']]){
    assert.equal(await api.generate(event,request,notes,language),null);
  }
  assert.equal(await api.generate(event,id,'Example','it'),'A local result.');
  event.senderFrame.url='https://invalid.example/';
  assert.equal(await api.generate(event,id,'Example','it'),null);
  assert.deepEqual(requests,[{notes:'Example',language:'it'}]);
});

test('one helper at a time, canceled on navigation or by the active summary only',async()=>{
  const id=randomUUID(),jobs=[];
  const {event,api}=environment(async(_binary,_request,signal)=>{
    const task=Promise.withResolvers();
    jobs.push({task,signal});
    return task.promise;
  });
  const result=api.generate(event,id,'Update','en');
  await assert.rejects(api.generate(event,randomUUID(),'Other','en'),/busy/);
  api.cancel(event,randomUUID());
  api.cancel({...event,sender:{}},id);
  assert.equal(jobs[0].signal.aborted,false);
  api.cancel(event,id);
  assert.ok(jobs[0].signal.aborted);
  const next=api.generate(event,randomUUID(),'Other','en');
  jobs[0].task.resolve('Too late.');
  assert.equal(await result,null);
  api.stop(event.sender);
  assert.ok(jobs[1].signal.aborted);
  jobs[1].task.resolve('Moved away.');
  assert.equal(await next,null);
});

test('an absent local helper never produces substitute text',async()=>{
  const {event,api}=environment();
  assert.equal(await api.generate(event,randomUUID(),'Example','fr'),null);
});
