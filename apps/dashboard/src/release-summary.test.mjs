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
