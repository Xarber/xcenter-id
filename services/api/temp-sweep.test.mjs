import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,utimes,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sweepMediaTemp} from './temp-sweep.mjs';

test('Media temp sweep removes only old leftover processing directories',async()=>{
  const root=await mkdtemp(join(tmpdir(),'xid-sweep-test-'));
  const old=new Date(Date.now()-60*60_000);
  for(const name of ['xid-media-old','xid-heic-old','xid-audio-metadata-old','xid-media-new','other-old']){
    await mkdir(join(root,name));
    await writeFile(join(root,name,'original'),'decrypted');
    if(name.endsWith('old'))await utimes(join(root,name),old,old);
  }
  const target=await mkdtemp(join(tmpdir(),'xid-sweep-target-'));
  await symlink(target,join(root,'xid-media-link'));
  await writeFile(join(root,'xid-media-file'),'not a directory');
  await utimes(join(root,'xid-media-file'),old,old);
  await mkdir(join(root,'xid-media-'));
  await utimes(join(root,'xid-media-'),old,old);

  const removed=await sweepMediaTemp({directory:root});
  assert.deepEqual(removed.sort(),['xid-audio-metadata-old','xid-heic-old','xid-media-old']);
  assert.deepEqual((await readdir(root)).sort(),['other-old','xid-media-','xid-media-file','xid-media-link','xid-media-new']);
  assert.deepEqual(await readdir(target),[]);
  assert.deepEqual(await sweepMediaTemp({directory:join(root,'missing')}),[]);
  assert.deepEqual(await sweepMediaTemp({directory:root,uid:-1,now:Date.now()+3600_000}),[]);
});
