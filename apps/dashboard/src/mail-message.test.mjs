// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mailboxLabel,mailCommands,mailListPerson,mailSelection} from './mail-message.ts';
import {setAccountLanguage} from './account-locale.ts';

const folders=['INBOX','Archive','Trash','Drafts','Sent','*','Friends'].map(name=>({name}));
const messages=[{id:'one',flags:['\\Flagged']},{id:'two',flags:['\\Seen']}];
const commands=(ids,folder='INBOX',single=false)=>mailCommands(mailSelection(messages,ids,folder),folders,folder,single);
const choices=cmd=>cmd.choices.map(item=>item.change);
test('selection follows the visible page and supports mixed flags and read states',()=>{
  const selected=mailSelection(messages,['old','two','one','one'],'INBOX');
  assert.equal(selected.all,true);
  assert.deepEqual(selected.ids,['one','two']);
  assert.deepEqual(commands(['old']),[]);
  const items=commands(['one','two']);
  assert.deepEqual(items.map(item=>item.id),['readState','flagState','archive','move','trash']);
  assert.deepEqual(choices(items[0]),[{action:'read',enabled:true},{action:'read',enabled:false}]);
  assert.deepEqual(choices(items[1]),[{action:'flagged',enabled:true},{action:'flagged',enabled:false}]);
  assert.deepEqual(commands(['one']).map(item=>item.id),['read','unflag','archive','move','trash']);
  assert.deepEqual(commands(['two']).map(item=>item.id),['unread','flag','archive','move','trash']);
});
test('only Trash exposes permanent deletion and folder moves use original names',()=>{
  for(const folder of folders.map(row=>row.name)){
    const items=commands(['one'],folder,true);
    assert.deepEqual(choices(items.at(-1)),[folder==='Trash'?'delete':{action:'move',folder:'Trash'}]);
    const destinations=choices(items.find(item=>item.id==='move')).map(c=>c.folder);
    assert.deepEqual(destinations,['INBOX','Archive','Trash','Friends'].filter(name=>name!==folder));
    assert.deepEqual(choices(items[2]),[{action:'move',folder:['Archive','Trash'].includes(folder)?'INBOX':'Archive'}]);
  }
});
test('built-in folder names follow the current language without changing custom folder names',t=>{
  t.after(()=>setAccountLanguage('system'));
  for(const [language,inbox] of Object.entries({en:'Inbox',it:'Posta in arrivo',es:'Bandeja de entrada',fr:'Boîte de réception',de:'Posteingang',pt:'Caixa de entrada'})){
    setAccountLanguage(language);
    assert.equal(mailboxLabel('INBOX'),inbox);
    assert.equal(mailboxLabel('Inbox'), 'Inbox');
    assert.equal(mailboxLabel('constructor'),'constructor');
    const move=commands(['one'],'Friends').find(item=>item.id==='move');
    assert.equal(move.choices[0].label,inbox);
    assert.equal(move.choices[0].change.folder,'INBOX');
  }
});

test('draft rows name the recipient, even when none is set, without reusing the author badge',()=>{
  const row={from:'Demo <demo@example.test>',folder:'Drafts',to:'',badges:{verified:true,admin:true}};
  assert.equal(mailListPerson(row,'en').name,'No recipient');
  assert.equal(mailListPerson(row,'it').name,'Nessun destinatario');
  const sent=mailListPerson({...row,folder:'Sent',to:'Mina <mina@example.test>'});
  assert.equal(sent.name,'Mina');
  assert.equal(sent.verified,false);
  assert.equal(sent.admin,false);
  assert.equal(mailListPerson({...row,folder:'INBOX'}).name,'Demo');
  assert.equal(mailListPerson({...row,folder:'INBOX',from:''},'en').name,'Unknown sender');
});
