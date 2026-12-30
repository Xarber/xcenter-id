import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reference, sdkRevision, sdkSource } from './sdk-reference.ts';
import { exampleFor, languages, parseLanguage } from './sdk-reference-languages.ts';

const byId = new Map(reference.map(entry=>[entry.id,entry]));

test('all SDK pages have an exact-language example or an explicit availability explanation', () => {
  for (const entry of reference) {
    let supported=0;
    for (const language of Object.keys(languages)) {
      const view=exampleFor(entry,language);
      if ('unavailable' in view) {
        assert.ok(view.unavailable.trim(),entry.id);
        assert.doesNotMatch(view.unavailable,/This platform uses a different/,entry.id+' '+language);
        continue;
      }
      supported++;
      assert.ok(view.signature.trim()&&view.example.trim(),entry.id);
      for(const arg of view.args)assert.ok(arg.every(text=>text.trim()),entry.id);
      assert.equal(new Set(view.args.map(([name])=>name)).size,view.args.length,entry.id);
      if(language==='swift'||language==='kotlin'||language==='dart')
        assert.doesNotMatch(view.example,/from ["']@xcenter-id\/|window\.location|=>\s*\{/,entry.id);
    }
    assert.ok(supported>0,entry.id);
  }
});

test('file writes switch both argument type and call syntax across every language', () => {
  const upload=byId.get('upload-file');
  assert.match(exampleFor(upload,'javascript').example,/user\.files\.upload\(/);
  assert.match(exampleFor(upload,'typescript').example,/user\.files\.upload\(/);
  assert.match(exampleFor(upload,'swift').signature,/content: Data/);
  assert.match(exampleFor(upload,'swift').example,/try await user\.uploadFile\(name:/);
  assert.match(exampleFor(upload,'kotlin').signature,/content: ByteArray/);
  assert.match(exampleFor(upload,'kotlin').example,/withContext\(Dispatchers\.IO\)/);
  assert.match(exampleFor(upload,'dart').signature,/Uint8List content/);
  assert.match(exampleFor(upload,'dart').example,/Uint8List\.fromList/);
});

test('language values are controlled and a platform-only guide never displays the wrong snippet', () => {
  assert.equal(parseLanguage('kotlin'),'kotlin');
  assert.equal(parseLanguage('toString'),undefined);
  assert.equal(parseLanguage('swift><'),undefined);
  const handoff=byId.get('native-backend-handoff');
  assert.match(exampleFor(handoff,'swift').example,/authorizeWithPickup/);
  assert.ok('unavailable' in exampleFor(handoff,'dart'));
  assert.match(exampleFor(byId.get('user-records-put'),'typescript').example,/RecordWrite<Note>/);
});

test('shared sign-in uses an optional profile label on every platform and no shared token',()=>{
  const entry=byId.get('sign-in-groups');
  for(const language of Object.keys(languages)){
    const view=exampleFor(entry,language);
    assert.match(view.example,/getSignInGroup\(/);
    assert.equal(view.args.length,1);
    assert.doesNotMatch(view.example,/token|secret|group_id/i);
  }
  assert.equal(JSON.parse(byId.get('user-info').output).xcenter_sign_in_group,'Studio apps');
});

test('installation and source links select the same reviewed SDK and pack the matching adapter',()=>{
  assert.match(sdkRevision,/^[a-f0-9]{40}$/);
  assert.ok(sdkSource.endsWith('/tree/'+sdkRevision));
  for (const [language,adapter] of [['javascript','server'],['typescript','expo']]) {
    const {example}=exampleFor(byId.get('install'),language);
    assert.ok(example.includes('checkout --detach '+sdkRevision));
    assert.ok(example.includes('/packages/client)'));
    assert.ok(example.includes('/packages/'+adapter+')'));
    assert.doesNotMatch(example,/\d+\.\d+\.\d+\.tgz/);
  }
});

test('the card distinguishes a first link from a no-navigation return on all adapters',()=>{
  const discovery=byId.get('account-suggestion'),resume=byId.get('use-account');
  assert.match(discovery.description,/Link app/);
  assert.match(discovery.description,/Use this account/);
  assert.equal(discovery.related,resume.id);
  assert.match(resume.variants,/Review access/);
  for (const language of Object.keys(languages)) {
    const offer=exampleFor(discovery,language);
    const apply=exampleFor(resume,language);
    assert.ok(!('unavailable' in offer||'unavailable' in apply),language);
    assert.match(offer.example,/suggestion|accountSuggestion/);
    assert.match(apply.example,/useAccount|signIn\(/);
    assert.doesNotMatch(apply.example,/window\.open|location\.|promptAsync|redirect\(/);
    const begin=exampleFor(byId.get('begin-sign-in'),language);
    for(const field of ['accountChoice','requestAccountHint'])assert.ok(begin.args.some(([name])=>name.startsWith(field)),language+' '+field);
  }
  assert.ok(byId.get('web-account-overview').args.some(([name])=>name==='xcenter-account-applied'));
});
