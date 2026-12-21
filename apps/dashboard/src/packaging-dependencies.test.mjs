// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

test('Expo Xcode project tools can still round-trip Apple property lists',()=>{
  const require=createRequire(import.meta.url);
  const xcode=createRequire(require.resolve('xcode'));
  const plist=xcode('simple-plist');
  const record={CFBundleDisplayName:'Demo & Test',NSExtension:{NSExtensionAttributes:{Enabled:true}},CFBundleURLSchemes:['sample'],Count:2};
  assert.deepEqual(plist.parse(plist.stringify(record)),record);
  assert.deepEqual(plist.parse(plist.bplistCreator(record)),record);
});
