// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const callers=['desktop-preview.yml','desktop-release.yml'];

// Each caller has its own counter. Count both at the original dispatch time
// so that retrying an older job cannot jump past a later dispatch.
export function previewOrder(env,read){
  const {GITHUB_REF:ref,GITHUB_REPOSITORY:repo,GITHUB_RUN_ID:id}=env;
  assert.equal(ref,'refs/heads/testing');
  assert.equal(env.GITHUB_EVENT_NAME,'workflow_dispatch');
  assert.match(repo,/^[\w.-]+\/[\w.-]+$/);
  assert.match(id,/^[1-9]\d*$/);
  const api='repos/'+repo+'/actions/';
  const current=read(api+'runs/'+id);
  assert.equal(String(current.id),id);
  assert.equal(String(current.run_number),env.GITHUB_RUN_NUMBER);
  assert.equal(current.head_sha,env.GITHUB_SHA);
  assert.equal(current.head_branch,'testing');
  assert.equal(current.event,'workflow_dispatch');
  assert.equal(env.GITHUB_WORKFLOW_REF,repo+'/'+current.path+'@'+ref);
  const caller=callers.find(name=>current.path==='.github/workflows/'+name);
  assert.ok(caller,'Unexpected preview caller');
  const peer=callers.find(name=>name!==caller);
  const cutoff=Date.parse(current.created_at);
  assert.ok(Number.isFinite(cutoff));
  const query=new URLSearchParams({created:'<='+current.created_at,per_page:'20',exclude_pull_requests:'true'});
  const {workflow_runs:runs}=read(api+'workflows/'+peer+'/runs?'+query);
  let prior=0;
  for(const run of [current,...runs]){
    assert.ok(Number.isSafeInteger(run.id)&&run.id>0);
    assert.ok(Number.isSafeInteger(run.run_number)&&run.run_number>0);
    if(run===current)continue;
    assert.equal(run.path,'.github/workflows/'+peer);
    const time=Date.parse(run.created_at);
    assert.ok(Number.isFinite(time)&&time<=cutoff);
    // Break ties deterministically for simultaneous dispatches. Only metadata
    // is read, never code, build artifacts, credentials or other job outputs.
    if(time<cutoff||run.id<current.id)prior=Math.max(prior,run.run_number);
  }
  assert.ok(prior,'Cannot establish the other preview counter. Check workflow history.');
  return String(current.run_number+prior);
}

if(import.meta.main){
  const number=previewOrder(process.env,path=>JSON.parse(execFileSync('gh',['api',path],{
    encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024
  })));
  console.log('order='+number);
}
