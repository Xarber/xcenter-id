// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';

test('preparing the iOS share extension twice preserves the final template and rejects partial output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'xid-share-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const scripts = ['sharing', 'share-presentation', 'share-providers', 'share-bookmarks', 'direct-share-upload']
    .map(step => 'scripts/prepare-ios-' + step + '.mjs');
  const extension = 'node_modules/expo-sharing/plugin/template-files/ios/ShareIntoViewController.swift';
  const receiver = 'node_modules/expo-sharing/ios/SharingModule.swift';
  for (const path of [...scripts, extension, receiver, 'modules/xid-file-drop/ios/XIDShareGroup.swift']) {
    mkdirSync(dirname(join(dir, path)), {recursive:true});
    copyFileSync(new URL('../' + path, import.meta.url), join(dir, path));
  }
  const prepare = () => scripts.forEach(script =>
    execFileSync(process.execPath, [script], {cwd:dir, stdio:'pipe'}));
  const read = path => readFileSync(join(dir, path), 'utf8');
  prepare();
  const initial = [extension, receiver].map(read);
  assert.match(initial[0], /XID_DIRECT_SHARE_UPLOAD_V1/);
  prepare();
  assert.deepEqual([extension, receiver].map(read), initial);
  writeFileSync(join(dir, extension), initial[0].replace('private func xidPrepareBookmark(', ''));
  assert.throws(prepare, /Incomplete direct share template/);
});
