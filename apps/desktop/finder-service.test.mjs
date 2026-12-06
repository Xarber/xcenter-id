// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,stat,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {removeFinderShortcuts} from './finder-service.mjs';

test('shortcut migration removes managed aliases and preserves replaced entries and symlinks', async t => {
  const parent = await mkdtemp(join(tmpdir(),'xid-shortcuts-'));
  t.after(() => rm(parent,{recursive:true,force:true}));
  const root = join(parent,'X-Center ID');
  const account = join(root,'fixture');
  const shortcut = join(account,'Account files');
  const notes = join(account,'notes.txt');
  const outside = join(parent,'outside');
  await mkdir(account,{recursive:true});
  await mkdir(outside);
  await writeFile(shortcut,'managed shortcut');
  await writeFile(notes,'saved user data');
  await symlink(outside,join(root,'external'));
  const entry = async (path, content) => ({
    inode:String((await stat(path,{bigint:true})).ino),
    hash:createHash('sha256').update(content).digest('hex'),
  });
  const files = {'Account files':await entry(shortcut,'managed shortcut'), 'notes.txt':await entry(notes,'old contents')};
  await writeFile(join(parent,'.managed-finder.json'),JSON.stringify({
    version:1,groups:{fixture:{files}, external:{files}},
  }));
  await removeFinderShortcuts(root);
  await assert.rejects(readFile(shortcut),{code:'ENOENT'});
  assert.equal(await readFile(notes,'utf8'),'saved user data');
  assert.equal((await stat(join(root,'external'))).isDirectory(),true);
  await removeFinderShortcuts(root);
});
