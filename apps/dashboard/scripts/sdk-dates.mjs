// SPDX-License-Identifier: AGPL-3.0-only
// Run from the repository root with full history on Node 24.
import {execFileSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const path='apps/dashboard/src/sdk-reference.ts';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
if(git('rev-parse','--is-shallow-repository').trim()!=='false')throw Error('Full history required');
const entries=new Map();
let current;
function record(source,date){
  const js=stripTypeScriptTypes(source).replace(/^export /gm,'');
  current=runInNewContext(js+'\n;reference',Object.create(null),{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});
  for(const entry of current){
    const value=JSON.stringify(entry),last=entries.get(entry.id);
    if(last?.value!==value)entries.set(entry.id,{added:last?.added??date,updated:date,value});
  }
}
for(const line of git('log','--reverse','--format=%H %cs','--',path).trim().split('\n')){
  const [ref,date]=line.split(' ');
  record(git('show',ref+':'+path),date);
}
record(readFileSync(path,'utf8'),new Date().toISOString().slice(0,10));
writeFileSync(path.replace('reference.ts','dates.json'),JSON.stringify(Object.fromEntries(current.map(({id})=>{
  const {added,updated}=entries.get(id);return [id,{added,updated}];
})),null,2)+'\n');
