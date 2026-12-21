// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';

const require=createRequire(import.meta.url);
const builder=createRequire(require.resolve('app-builder-lib'));
const universal=createRequire(builder.resolve('@electron/universal'));

test('desktop package allowlist works with the patched glob and version parsers',()=>{
  const {FileMatcher}=require('app-builder-lib/out/fileMatcher');
  const {build,devDependencies}=require('./package.json');
  const root=import.meta.dirname;
  const filter=new FileMatcher(root,path.join(root,'dist'),s=>s,build.files).createFilter();
  const includes=file=>filter(path.join(root,file),{isDirectory:()=>false});
  for(const name of build.files)assert.ok(includes(name),name);
  assert.equal(includes('local-settings.json'),false);
  assert.equal(includes('main.mjs.bak'),false);
  const versions=builder('semver');
  assert.ok(versions.valid(devDependencies.electron));
  const {minimatch}=universal('minimatch');
  assert.equal(minimatch('Contents/Resources/test.node','*.node',{matchBase:true}),true);
  assert.equal(minimatch('Contents/Resources/test.node.bak','*.node',{matchBase:true}),false);
});
