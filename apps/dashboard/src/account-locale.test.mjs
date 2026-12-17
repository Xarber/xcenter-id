import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountMessage } from './account-locale.ts';

test('uses regional language catalogs and falls back to English', () => {
  assert.equal(accountMessage('birthday','Birthday','it-IT'),'Data di nascita');
  assert.equal(accountMessage('mail','Mail','pt-BR'),'E-mail');
  assert.equal(accountMessage('olderEmail','Load older email','it-IT'),'Carica email precedenti');
  assert.equal(accountMessage('confirmEmailDeletion','Confirm permanent deletion','fr-CA'),'Confirmer la suppression définitive');
  assert.equal(accountMessage('greeting','Hello, {name}','it-IT'),'Ciao, {name}');
  assert.equal(accountMessage('verifiedOther','','de-DE'),'{count} bestätigte E-Mail-Adressen');
  assert.equal(accountMessage('files','Files','ja-JP'),'Files');
  assert.equal(accountMessage('untranslated','Fallback','fr-FR'),'Fallback');
});

test('tracking access and update diagnostics use the selected language',()=>{
  for(const locale of ['it','es','fr','de','pt']){
    assert.notEqual(accountMessage('readUpdate','',locale),'Read and update');
    assert.notEqual(accountMessage('updateDiagnostics','',locale),'Update diagnostics');
    assert.notEqual(accountMessage('lowBattery','',locale),'Low battery (20%)');
  }
});
