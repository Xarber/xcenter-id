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

const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));

test('web, iOS, Android and desktop use the same release version',async()=>{
  const [{expo},dashboard,dashboardLock,desktop,desktopLock]=await Promise.all([
    json('../app.json'),
    json('../package.json'),
    json('../package-lock.json'),
    json('../../desktop/package.json'),
    json('../../desktop/package-lock.json'),
  ]);
  const {version}=model.currentRelease;
  for(const config of [expo,dashboard,dashboardLock,dashboardLock.packages[''],desktop,desktopLock,desktopLock.packages['']]){
    assert.equal(config.version,version);
  }
  assert.equal(Number(expo.ios.buildNumber),expo.android.versionCode);
  for(const platform of ['ios','android']){
    assert.equal(releaseModel(platform).currentRelease.version,version);
    assert.equal(releaseModel(platform).releaseAnnouncement(version).length,0);
  }
});

test('historical platform-only entries stay in the appropriate changelog',()=>{
  assert.equal(model.releaseByVersion('1.3.0'),undefined);
  assert.equal(releaseModel('ios').releaseByVersion('1.3.0')?.nativeOnly,true);
  assert.equal(releaseModel('android').releaseByVersion('1.3.5'),undefined);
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
