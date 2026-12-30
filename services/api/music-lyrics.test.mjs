import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from './fixtures/database.mjs';
import {openLyrics,parseLyrics} from './music-lyrics.mjs';

test('Enhanced LRC keeps actual word and line times without inventing timestamps',()=>{
  const lyric=parseLyrics('[offset:+100]\n[00:02.00]<00:02.10>first <00:02.65>second\n[00:04.00]Loose words','lrc');
  assert.equal(lyric.timing,'word');
  assert.equal(lyric.lines[0].start,2.1);
  assert.deepEqual(lyric.lines[0].tokens.map(({text,start})=>({text,start:Number(start.toFixed(2))})),[
    {text:'first ',start:2.2},{text:'second',start:2.75},
  ]);
  assert.equal(lyric.lines[1].tokens,undefined);
  assert.deepEqual(parseLyrics('Привет\nمرحبا','text'),{
    timing:'plain',lines:[{text:'Привет',start:null},{text:'مرحبا',start:null}],
  });
});

test('TTML honors timed spans, explicit line ends and XML limits',()=>{
  const source='<tt><body><div><p begin="2s" end="3.5s"><span begin="2.1s" end="2.5s">Hey</span> '+
    '<span begin="2.5s" end="3s">there</span></p></div></body></tt>';
  const {lines,timing}=parseLyrics(source,'ttml');
  assert.equal(timing,'word');
  assert.deepEqual(lines[0],{start:2,end:3.5,text:'Hey there',tokens:[
    {start:2.1,end:2.5,text:'Hey'},{start:2.5,end:3,text:'there'},
  ]});
  assert.throws(()=>parseLyrics('<!DOCTYPE tt [<!ENTITY x "x">]>'+source,'ttml'));
});

test('Imported lyrics only match the account and audio content digest',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE user_files(id TEXT PRIMARY KEY); INSERT INTO user_files VALUES(\'track\');');
  const storage=openLyrics(db,Buffer.alloc(32,8));
  const content=parseLyrics('Private lyrics','text');
  storage.write('account','track','digest',content);
  const raw=()=>db.prepare('SELECT digest FROM imported_lyrics WHERE owner=?').get('account').digest;
  assert.match(raw(),/^v1:[A-Za-z0-9_-]{43}$/);
  const storedIndex=raw();
  db.exec("INSERT INTO user_files VALUES('second')");
  storage.write('other','second','digest',content);
  assert.notEqual(storedIndex,db.prepare("SELECT digest FROM imported_lyrics WHERE owner='other'").get().digest);
  // An old row remains usable. A normal edit upgrades just its lookup value.
  db.exec("UPDATE imported_lyrics SET digest='digest' WHERE owner='account'");
  assert.deepEqual(storage.read('account','track','digest'),content);
  assert.equal(raw(),'digest');
  storage.write('account','track','digest',content);
  assert.equal(raw(),storedIndex);
  assert.deepEqual(storage.read('account','track','digest'),content);
  assert.equal(storage.read('account','track','new audio'),null);
  assert.equal(storage.read('other','track','digest'),null);
  db.exec('DELETE FROM user_files');
  assert.equal(storage.read('account','track','digest'),null);
});

test('TTML keeps translations, romanization and timed backing vocals separate from the sung line',()=>{
  const {lines}=parseLyrics(`<tt xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
    <body><p begin="2s" end="4s" ttm:agent="singer"><span begin="2s">مرحبا</span><span ttm:role="x-bg"
      begin="3s" end="3.7s">(ah)</span><span ttm:role="x-translation" xml:lang="en">Hello</span><span
      ttm:role="x-roman">Marhaban</span></p></body></tt>`,'ttml');
  assert.deepEqual(lines[0],{text:'مرحبا',start:2,end:4,speaker:'singer',
    tokens:[{text:'مرحبا',start:2}],supplemental:[
      {kind:'background',text:'(ah)',start:3,end:3.7},
      {kind:'translation',language:'en',text:'Hello'},
      {kind:'romanization',text:'Marhaban'},
    ]});
});
