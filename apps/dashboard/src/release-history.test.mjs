import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

const source=await readFile(new URL('./release-info.ts',import.meta.url),'utf8');
const releases=JSON.parse(await readFile(new URL('./release-history.json',import.meta.url),'utf8'));
const moduleSource=stripTypeScriptTypes(source.replace(/^import .*?;\n/gm,'').replace(/^export /gm,''));
const releaseModel=OS=>runInNewContext(moduleSource+'\n({currentRelease,releaseByVersion,releaseId,releaseOverview,releaseAnnouncement})',{releases,Platform:{OS}});
const model=releaseModel('web');

test('web-only updates do not change the native app release or show a native announcement',()=>{
  assert.equal(model.currentRelease.version,'1.4.0');
  for(const platform of ['ios','android']){
    const native=releaseModel(platform);
    assert.equal(native.currentRelease.version,'1.3.0');
    assert.equal(native.releaseByVersion('1.4.0'),undefined);
    assert.equal(native.releaseAnnouncement('1.3.0').length,0);
  }
});

test('every legacy milestone has a full version entry and three or fewer archive highlights',()=>{
  assert.equal(new Set(releases.map(model.releaseId)).size,releases.length);
  for(const release of releases.filter(release=>!release.nativeOnly)){
    assert.equal(model.releaseByVersion(model.releaseId(release)),release);
    assert.ok(model.releaseOverview(release).length<=3);
    assert.ok(release.features.every(row=>row.length===3&&row.every(Boolean)));
  }
  assert.ok(model.releaseByVersion('0.10.0').features.length>3);
});

test('same marketing version suppresses the announcement and skipped versions contribute highlights',()=>{
  assert.equal(model.releaseAnnouncement(model.currentRelease.version).length,0);
  assert.equal(model.releaseAnnouncement('0.11.0').length,3);
  const freshOverview=model.releaseAnnouncement(null);
  assert.ok(freshOverview.length>=1&&freshOverview.length<=3);
  assert.equal(JSON.stringify(freshOverview),JSON.stringify(model.releaseOverview(model.currentRelease)));
});
