// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialSessionView,nextSessionView} from './session-view.ts';

test('refresh keeps the tree, switching or signing out starts a new generation',()=>{
  const first=nextSessionView(initialSessionView,'synthetic-a');
  assert.equal(first.generation,1);
  assert.equal(nextSessionView(first,'synthetic-a'),first);
  const second=nextSessionView(first,'synthetic-b');
  const out=nextSessionView(second,null);
  assert.equal(second.generation,2);
  assert.equal(out.token,null);
  assert.equal(nextSessionView(out,'synthetic-a').generation,4);
});

test('native siblings have distinct keys and never use a bearer token as a key',()=>{
  const sources=['App','NativeSections'].map(name=>readFileSync(new URL('./'+name+'.tsx',import.meta.url),'utf8'));
  for(const source of sources)assert.doesNotMatch(source,/\bkey\s*=\s*\{[^}]*\btoken\b/);
  const keys=['IncomingFileShare','Tabs.Host'].map(name=>sources[0].split('<'+name)[1].trimStart().split(/\s/)[0]);
  assert.match(keys[0],/^key=.*generation/);
  assert.match(keys[1],/^key=.*generation/);
  assert.notEqual(keys[0],keys[1]);
});
