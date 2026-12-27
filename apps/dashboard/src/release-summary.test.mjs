import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {summarizeReleaseRange} from './release-summary.ts';

test('summary covers every skipped release, including a fixes-only release',()=>{
  const result=summarizeReleaseRange([
    {version:'3.0.0',title:'New files',features:[['storage','Files','Details']],fixes:[]},
    {version:'2.0.1',title:'Maintenance',features:[],fixes:['Fix scrolling. Follow-up details.']},
    {version:'2.0.0',title:'Devices',features:[['key','Device sign-in','Details']],fixes:[]}
  ]);
  assert.deepEqual(result.map(item=>item.version),['3.0.0','2.0.1','2.0.0']);
  assert.deepEqual(result.flatMap(item=>item.features),['Files','Device sign-in']);
  assert.deepEqual(result[1].fixes,['Fix scrolling.']);
});

import {oneLine,releaseHighlight,summaryInput} from './release-summary.ts';
test('one line prioritizes highlights across skipped versions and retains full model input',()=>{
  const releases=['Mail','Files','Contacts','Calendar'].map(title=>({version:title,title,features:[['key',title]],fixes:[]}));
  assert.equal(releaseHighlight(releases),'You can now explore Mail, explore Files, and explore Contacts.');
  assert.match(summaryInput(releases),/Calendar/);
  assert.equal(oneLine('• Mail\n   Files'),'Mail Files');
  assert.ok(oneLine('words '.repeat(60)).length<=180);
});

test('the offline 1.11 summary explains the changes in one sentence',()=>{
  const releases=JSON.parse(readFileSync(new URL('./release-history.json',import.meta.url),'utf8'));
  const entry=releases.find(r=>r.version==='1.11.0');
  assert.match(releaseHighlight([entry]),/^You can now use one app password.*offline.*summaries\.$/);
  assert.match(summaryInput([entry]),/revocable app password/);
});

import {summaryBatches} from './release-summary.ts';
test('large skipped release notes stay complete and respect the browser input budget',()=>{
  const text='a'.repeat(4499)+'🌐'+'b'.repeat(4501)+'\nSkipped version\n'+'Detail '.repeat(1300);
  const chunks=summaryBatches(text);
  assert.ok(chunks.every(part=>part.length<=4500&&part.isWellFormed()));
  assert.equal(chunks.join(''),text);
});

test('the 1.12 fallback combines the three mini-app highlights without truncation',()=>{
  const releases=JSON.parse(readFileSync(new URL('./release-history.json',import.meta.url),'utf8'));
  const entry=releases.find(r=>r.version==='1.12.0');
  assert.equal(releaseHighlight([entry]),'You can now see your items on one map, schedule repeating events, and link contacts to friends.');
});

import {releaseText} from './account-locale.ts';
test('recent release strings, model input and the no-model summary follow the selected language',()=>{
  const entries=JSON.parse(readFileSync(new URL('./release-history.json',import.meta.url),'utf8'));
  const r=entries.filter(row=>['1.13.0','1.14.0','1.15.0','1.15.1','1.15.2'].includes(row.version));
  assert.ok(r.length);
  for(const locale of ['it-IT','es','fr-FR','de','pt-BR']){
    for(const entry of r){
      const labels=[entry.title,...entry.fixes,...entry.features.flatMap(row=>row.slice(1))];
      for(const label of labels){
        const translated=releaseText(label,locale);
        assert.notEqual(translated,label,locale+' '+label);
        assert.equal(releaseText(label,'en-US'),label);
      }
      assert.ok(summaryInput([entry],locale).includes(releaseText(entry.features[0][1],locale)));
      assert.notEqual(releaseHighlight([entry],locale),releaseHighlight([entry],'en'));
    }
    const combined=releaseHighlight(r,locale);
    assert.ok(combined.length>0&&combined.length<=180);
    if(r.length>1)assert.notEqual(combined,releaseHighlight(r.slice(0,1),locale));
    assert.equal(releaseText('Older text',locale),'Older text');
  }
});

test('reminders and offline drafts are included even when an update was skipped',()=>{
  const history=JSON.parse(readFileSync(new URL('./release-history.json',import.meta.url),'utf8'));
  const r=history.filter(entry=>['1.14.0','1.15.0'].includes(entry.version));
  assert.equal(r.length,2);
  assert.match(releaseHighlight(r,'en'),/reminders.*offline.*drafts.*files faster/);
  assert.match(releaseHighlight(r.slice(0,1),'it'),/promemoria.*offline.*bozze/);
  const statement=summaryInput(r,'en');
  assert.match(statement,/reminders above each day/);
  assert.match(statement,/without sending/);
});
