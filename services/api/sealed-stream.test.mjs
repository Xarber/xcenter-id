// SPDX-License-Identifier: AGPL-3.0-only
import {Decrypter} from 'age-encryption';
import {test} from 'node:test';
import {randomBytes,hkdfSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,statSync} from 'node:fs';
import assert from 'node:assert/strict';
import {encryptedStream,exportIdentity} from './sealed-stream.mjs';

test('a scoped age identity recovers empty and multi-chunk service exports',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-export-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const config=join(dir,'config'),target=join(dir,'identity');
  const profile=randomBytes(32);
  writeFileSync(config,JSON.stringify({profileKey:profile.toString('hex')}),{mode:0o600});
  const run=()=>spawnSync(process.execPath,[fileURLToPath(new URL('./recover-service-key.mjs',import.meta.url)),'some-app',target],{
    env:{...process.env,AUTHNJS_OIDC_CONFIG:config},encoding:'utf8'
  });
  const result=run();
  assert.equal(result.status,0);
  assert.equal(result.stdout,'');
  assert.equal(result.stderr,'');
  assert.equal(statSync(target).mode&0o777,0o600);
  assert.notEqual(run().status,0);
  const decrypt=new Decrypter();
  decrypt.addIdentity(readFileSync(target,'utf8').trim());
  const key=Buffer.from(hkdfSync('sha256',profile,'','xcenter.appdata.v1',32));
  const recipient=await exportIdentity(key,'service','some-app');
  for(const payload of [Buffer.alloc(0),randomBytes(65536),randomBytes(2**20+37)]){
    const stream=await encryptedStream(recipient,[payload.subarray(0,100),payload.subarray(100)]);
    const packed=Buffer.from(await new Response(stream).arrayBuffer());
    assert.equal(packed.length,stream.size(payload.length));
    assert.deepEqual(Buffer.from(await decrypt.decrypt(packed)),payload);
    packed[packed.length-1]^=1;
    await assert.rejects(decrypt.decrypt(packed));
  }
  await assert.rejects(exportIdentity(key,'archive','some-app'));
  await assert.rejects(exportIdentity(key,'service','bad/name'));
});
