import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signalRevokedCredentials,signalAcceptedLoginCredentials} from './passkey-signals.ts';
test('revocation signals every distinct ID and reports unsupported or rejected requests without blocking account actions',async()=>{
  const calls=[];
  const manager={signalUnknownCredential:async value=>{calls.push(value);if(value.credentialId==='rejected')throw Error('unsupported');}};
  assert.equal(await signalRevokedCredentials(undefined,'id.example',[]),true);
  assert.equal(await signalRevokedCredentials(undefined,'id.example',['a']),false);
  assert.equal(await signalRevokedCredentials(manager,'id.example',['a','a','rejected']),false);
  assert.deepEqual(calls,[{rpId:'id.example',credentialId:'a'},{rpId:'id.example',credentialId:'rejected'}]);
});
test('accepted credentials are reconciled only for the authenticated account login handle',async()=>{
  const calls=[];
  const manager={signalAllAcceptedCredentials:async value=>calls.push(value)};
  const account={id:'account-id',passkeys:[{id:'login-a'},{id:'login-b'}]};
  assert.equal(await signalAcceptedLoginCredentials(manager,'id.example',account,'folder-key'),false);
  assert.equal(await signalAcceptedLoginCredentials(manager,'id.example',{id:'account-id'},'login-a'),false);
  assert.equal(calls.length,0);
  assert.equal(await signalAcceptedLoginCredentials(manager,'id.example',account,'login-a'),true);
  assert.deepEqual(calls,[{rpId:'id.example',userId:Buffer.from(account.id).toString('base64url'),allAcceptedCredentialIds:['login-a','login-b']}]);
});
