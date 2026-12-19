import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,utimes,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sweepMediaTemp} from './temp-sweep.mjs';

test('Media temp sweep removes only old leftover processing directories',async()=>{
  const root=await mkdtemp(join(tmpdir(),'xid-sweep-test-'));
  const old=new Date(Date.now()-60*60_000);
  for(const name of ['xid-media-old123','xid-heic-old123','xid-audio-metadata-old123','xid-media-new123','other-old','xid-media-old-backup']){
    await mkdir(join(root,name));
    await writeFile(join(root,name,'original'),'decrypted');
    if(name.includes('old'))await utimes(join(root,name),old,old);
  }
  const target=await mkdtemp(join(tmpdir(),'xid-sweep-target-'));
  await symlink(target,join(root,'xid-media-link12'));
  await writeFile(join(root,'xid-media-file12'),'not a directory');
  await utimes(join(root,'xid-media-file12'),old,old);
  await mkdir(join(root,'xid-media-'));
  await utimes(join(root,'xid-media-'),old,old);

  const removed=await sweepMediaTemp({directory:root});
  assert.deepEqual(removed.sort(),['xid-audio-metadata-old123','xid-heic-old123','xid-media-old123']);
  assert.deepEqual((await readdir(root)).sort(),['other-old','xid-media-','xid-media-file12','xid-media-link12','xid-media-new123','xid-media-old-backup']);
  assert.deepEqual(await readdir(target),[]);
  assert.deepEqual(await sweepMediaTemp({directory:join(root,'missing')}),[]);
  assert.deepEqual(await sweepMediaTemp({directory:root,uid:-1,now:Date.now()+3600_000}),[]);
});
