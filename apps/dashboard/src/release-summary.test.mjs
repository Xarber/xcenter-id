// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {summaryPlan,generateSummary,withDeadline} from './release-summary.ts';
import {releaseText} from './account-locale.ts';

const examples=[
  {version:'3.0.0',title:'New files',features:[['storage','Files','Keep a photo.']],fixes:[]},
  {version:'2.0.1',title:'Maintenance',features:[],fixes:['Fix scrolling. Follow-up details.']},
  {version:'2.0.0',title:'Devices',features:[['key','Device sign-in','Phone confirmation.']],fixes:[]},
];
const plan=summaryPlan(examples,'en');
const history=JSON.parse(readFileSync(new URL('./release-history.json',import.meta.url),'utf8'));

function storage(){
  return {value:null,async read(){return this.value;},async write(value){this.value=value;}};
}
function model(){
  const stats={opened:0,closed:0,work:[],busy:0};
  const open=async()=>{stats.opened++;return {
    async generate(notes,language){
      assert.equal(stats.busy++,0);
      await new Promise(resolve=>setImmediate(resolve));
      stats.busy--;
      stats.work.push({notes,language});
      return ' • Generated paragraph '+stats.work.length+'.\n';
    },
    close(){stats.closed++;},
  };};
  return {stats,open};
}

test('every release and every sentence of a fix reaches a fresh bounded prompt',()=>{
  assert.deepEqual(plan.parts.map(p=>p.version),examples.map(x=>x.version));
  assert.equal(plan.parts[1].notes,'Fix scrolling. Follow-up details.');
  const source='a'.repeat(1399)+'🌐'+'b'.repeat(1800);
  const versions=[{version:'1',title:'Version',features:[],fixes:[source,...Array.from({length:13},(_,i)=>'Change '+i+'.')]}];
  const {parts}=summaryPlan(versions);
  assert.ok(parts.every(part=>part.notes.length<=1400&&part.notes.isWellFormed()&&part.notes.split('\n').length<=4));
  assert.equal(parts.map(p=>p.notes).join('').replaceAll('\n',''),versions[0].fixes.join(''));
  assert.equal(summaryPlan([{version:'1',title:'Old update',fixes:[],features:[]}]).parts[0].notes,'Old update');
});

test('exact boundaries never generate blank prompts and five changes share two groups',()=>{
  const partsFor=fixes=>summaryPlan([{version:'1',title:'Test',features:[],fixes}]).parts.map(p=>p.notes);
  const full='x'.repeat(1400);
  assert.deepEqual(partsFor([full,full]),[full,full]);
  assert.deepEqual(partsFor(['a','b','c','d','e']),['a\nb\nc','d\ne']);
  assert.deepEqual(partsFor(['a','b','c','d','e','f','g','h','i']),['a\nb\nc\nd','e\nf\ng','h\ni']);
});

test('detailed updates give the local model paired changes without separating the final fix',()=>{
  const recent=history.filter(row=>['1.17.0','1.16.0','1.15.2'].includes(row.version));
  const {parts}=summaryPlan(recent,'en');
  assert.equal(parts.length,6);
  assert.deepEqual(parts.map(p=>p.version),recent.flatMap(row=>[row.version,row.version]));
  assert.ok(parts.every(p=>p.notes.split('\n').length===2));
  assert.match(parts[2].notes,/more of each subject/);
  assert.match(parts[4].notes,/reminders above/);
  const five={...recent[0],fixes:[...recent[0].fixes,'One other fix.']};
  assert.deepEqual(summaryPlan([five],'en').parts.map(p=>p.notes.split('\n').length),[2,3]);
});

test('the real release archive preserves features, details, fixes and order across a long gap',()=>{
  const included=history.filter(row=>!row.legacy);
  const {parts}=summaryPlan(included,'en');
  assert.deepEqual([...new Set(parts.map(p=>p.version))],[...new Set(included.map(r=>r.version))]);
  const all=parts.map(p=>p.notes).join('\n');
  for(const entry of included)for(const text of [...entry.features.flatMap(row=>row.slice(1)),...entry.fixes]){
    assert.ok(all.includes(text.trim()),entry.version+' '+text);
  }
  assert.match(all,/revocable app password/);
  assert.match(all,/reminders above each day/);
  assert.match(all,/without sending/);
});

test('release strings and model input follow the selected language',()=>{
  const recent=history.filter(row=>['1.13.0','1.14.0','1.15.0','1.15.1','1.15.2','1.16.0','1.17.0','1.18.0','1.19.0','1.20.0'].includes(row.version));
  assert.equal(recent.length,10);
  for(const locale of ['it-IT','es','fr-FR','de','pt-BR']){
    const localized=summaryPlan(recent,locale);
    assert.equal(localized.language,locale.split('-')[0]);
    for(const entry of recent){
      for(const label of [entry.title,...entry.fixes,...entry.features.flatMap(row=>row.slice(1))]){
        const translated=releaseText(label,locale);
        assert.notEqual(translated,label,locale+' '+label);
        assert.equal(releaseText(label,'en-US'),label);
        if(label!==entry.title)assert.ok(localized.parts.some(p=>p.version===entry.version&&p.notes.includes(translated)));
      }
    }
    assert.equal(releaseText('Older text',locale),'Older text');
  }
});

test('generate sequentially, keep all results and only reuse an exact local result',async()=>{
  const {stats,open}=model(),cache=storage(),progress=[];
  const run=p=>generateSummary(p,open,cache,new AbortController().signal,n=>progress.push(n));
  cache.value='old fixed text';
  const first=await run(plan);
  assert.deepEqual(first,{status:'ready',paragraphs:['Generated paragraph 1.','Generated paragraph 2.','Generated paragraph 3.']});
  assert.deepEqual(stats.work.map(x=>x.notes),plan.parts.map(p=>p.notes));
  assert.deepEqual(progress,[1,2,3]);
  assert.deepEqual(await run(plan),first);
  assert.equal(stats.opened,1);
  for(const change of [plan.parts.slice(0,2),[{...plan.parts[0],notes:'Changed.'}],plan.parts]){
    assert.equal((await run({...plan,parts:change})).status,'ready');
  }
  assert.equal((await run({...plan,language:'it'})).status,'ready');
  assert.equal(stats.opened,5);
  assert.equal(stats.closed,5);
});

test('an absent, echoing, failed or incomplete local model never yields a preset or partial cache',async()=>{
  for(const output of ['unavailable','missing','echo','partial','broken','blank']){
    const cache=storage();
    let closed=0,part=0;
    const run=async()=>output==='missing'?null:{
      async generate(notes){
        if(output==='unavailable')return null;
        if(output==='echo')return notes;
        if(output==='blank')return ' ';
        if(output==='partial'&&++part===1)return 'First paragraph.';
        throw Error('failed');
      },
      close(){closed++;},
    };
    const result=await generateSummary(plan,run,cache,new AbortController().signal,()=>{});
    assert.deepEqual(result,{status:['unavailable','missing'].includes(output)?'unavailable':'failed'});
    assert.equal(cache.value,null);
    assert.equal(closed,output==='missing'?0:1);
  }
});

test('cancellation stops subsequent requests, releases the model and never caches interim output',async()=>{
  const task=new AbortController(),{stats,open}=model(),cache=storage();
  await generateSummary(plan,open,cache,task.signal,()=>task.abort());
  assert.equal(stats.work.length,1);
  assert.equal(stats.closed,1);
  assert.equal(cache.value,null);
  const other=new AbortController();
  other.abort();
  await generateSummary(plan,open,cache,other.signal,()=>{});
  assert.equal(stats.opened,1);
});

test('a late-created model is discarded and storage failure does not hide genuine results',async()=>{
  const late=Promise.withResolvers(),signal=new AbortController().signal;
  let closed=0;
  await assert.rejects(withDeadline(late.promise,signal,5,()=>closed++));
  late.resolve({});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(closed,1);
  const {open}=model();
  const fail=async()=>{throw Error('disabled');};
  assert.equal((await generateSummary(plan,open,{read:fail,write:fail},signal,()=>{})).status,'ready');
});
