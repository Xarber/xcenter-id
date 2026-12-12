import assert from 'node:assert/strict';
import test from 'node:test';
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
