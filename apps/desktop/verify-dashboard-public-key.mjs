import assert from 'node:assert/strict';

import {
  createPublicKey
} from 'node:crypto';

import {
  readFileSync
} from 'node:fs';

import {
  pathToFileURL
} from 'node:url';

export function verifySameDashboardPublicKey(
  first,
  second
){
  function decode(bytes){
    assert.ok(
      Buffer.isBuffer(bytes)
    );

    assert.ok(
      bytes.length>0&&bytes.length<=16384
    );

    const pem=bytes.toString('utf8');

    assert.ok(
      pem.startsWith(
        '-----BEGIN PUBLIC KEY-----'
      )
    );

    assert.ok(
      !pem.includes('PRIVATE KEY')
    );

    const key=createPublicKey(bytes);

    assert.equal(
      key.asymmetricKeyType,
      'ed25519'
    );

    return key.export({
      format:'der',
      type:'spki'
    });
  }

  assert.ok(
    decode(first).equals(decode(second)),
    'Dashboard signing public keys differ'
  );

  return true;
}

if(
  process.argv[1]&&
  import.meta.url===
    pathToFileURL(process.argv[1]).href
){
  assert.equal(process.argv.length,4);

  verifySameDashboardPublicKey(
    readFileSync(process.argv[2]),
    readFileSync(process.argv[3])
  );

  console.log(
    'Permanent dashboard public identity matches.'
  );
}
