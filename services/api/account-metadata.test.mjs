import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

test('account metadata keeps old labels readable and binds ciphertext to each record',()=>{
  const m=accountMetadata(randomBytes(32));
  const args=['passkey','alice','id','My device'];
  const sealed=m.label(...args);
  assert.ok(!sealed.includes('My device'));
  assert.notEqual(sealed,m.label(...args));
  assert.equal(m.readLabel(...args),'My device');
  assert.equal(m.readLabel('passkey','alice','id',sealed),'My device');
  for(const binding of [['passkey','bob','id'],['device','alice','id'],['passkey','alice','other']]){
    assert.throws(()=>m.readLabel(...binding,sealed));
  }
  assert.throws(()=>accountMetadata(null).readLabel('passkey','alice','id',sealed));
  const [subject,detail]=m.activity('alice','login',10,'My phone',{app:'Example'});
  assert.equal(subject,null);
  assert.ok(!detail.includes('My phone')&&!detail.includes('Example'));
  const row={subject,detail,kind:'login',created:10};
  assert.deepEqual(m.readActivity('alice',row),{...row,subject:'My phone',detail:{app:'Example'}});
  assert.throws(()=>m.readActivity('alice',{...row,created:11}));
  assert.throws(()=>m.readActivity('alice',{...row,kind:'other'}));
  assert.throws(()=>m.readActivity('bob',row));
  assert.equal(m.readActivity('alice',{...row,detail:'{"legacy":true}'}).detail.legacy,true);
});
