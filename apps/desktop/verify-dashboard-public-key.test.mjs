import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateKeyPairSync
} from 'node:crypto';

import {
  verifySameDashboardPublicKey
} from './verify-dashboard-public-key.mjs';

const keys=generateKeyPairSync('ed25519');

const pem=Buffer.from(
  keys.publicKey.export({
    format:'pem',
    type:'spki'
  })
);

test('identical public identities match',()=>{
  assert.equal(
    verifySameDashboardPublicKey(pem,pem),
    true
  );
});

test('Windows PEM line endings preserve key identity',()=>{
  const windows=Buffer.from(
    pem.toString('utf8')
      .replace(/\n/g,'\r\n')
  );

  assert.notDeepEqual(windows,pem);

  assert.equal(
    verifySameDashboardPublicKey(
      windows,pem
    ),
    true
  );
});

test('different public identities are refused',()=>{
  const other=Buffer.from(
    generateKeyPairSync('ed25519')
      .publicKey.export({
        format:'pem',
        type:'spki'
      })
  );

  assert.throws(
    ()=>verifySameDashboardPublicKey(
      pem,other
    ),
    /keys differ/
  );
});

test('private key input is refused',()=>{
  const privateBytes=Buffer.from(
    keys.privateKey.export({
      format:'pem',
      type:'pkcs8'
    })
  );

  assert.throws(
    ()=>verifySameDashboardPublicKey(
      privateBytes,pem
    )
  );
});

test('non Ed25519 keys are refused',()=>{
  const wrong=Buffer.from(
    generateKeyPairSync('x25519')
      .publicKey.export({
        format:'pem',
        type:'spki'
      })
  );

  assert.throws(
    ()=>verifySameDashboardPublicKey(
      wrong,wrong
    )
  );
});
