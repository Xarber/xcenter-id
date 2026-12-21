import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setAccountLanguage} from './account-locale.ts';
import {delimitedWorkbook,markdownSlide,offlineViewerAnswer,offlineViewerMiss,parseViewerRead,queuesTextEdits} from './offline-viewer-reads.ts';

const id='0f8fad5b-d9cb-469f-a165-70867728950e';
setAccountLanguage('en');

test('parses only file read routes',()=>{
  assert.deepEqual(parseViewerRead('files/'+id+'?text=1'),{id,query:'text=1'});
  assert.equal(parseViewerRead('files/'+id),null);
  assert.equal(parseViewerRead('friends'),null);
  assert.equal(parseViewerRead('files/../me?text=1'),null);
});

test('serves text with the verified checksum',()=>{
  assert.deepEqual(offlineViewerAnswer('text=1',{name:'a.md',sha256:'abc',text:'# Hi'}),{content:'# Hi',sha256:'abc'});
  assert.throws(()=>offlineViewerAnswer('text=1',{name:'a.bin',sha256:'abc'}),{message:offlineViewerMiss});
});

test('serves saved document pages, vectors, archives and app details',()=>{
  const pages=[{sheets:['A','B'],sheet:0,rows:[['1']],truncated:false},{sheets:['A','B'],sheet:1,rows:[['2']],truncated:false}];
  const copy={name:'book.xlsx',sha256:'x',preview:{type:'document',pages}};
  assert.equal(offlineViewerAnswer('document=1&page=1',copy),pages[1]);
  assert.throws(()=>offlineViewerAnswer('document=1&page=2',copy),{message:offlineViewerMiss});
  assert.throws(()=>offlineViewerAnswer('document=1&page=-1',copy),{message:offlineViewerMiss});
  const image={data:'AAAA',mime:'image/png',width:1,height:1};
  assert.equal(offlineViewerAnswer('vector=1',{name:'a.svg',sha256:'x',preview:{type:'vector',image}}),image);
  const entries=[{name:'a',size:1,compressedSize:1,method:'store',encrypted:false,directory:false,modified:null}];
  assert.deepEqual(offlineViewerAnswer('zip=1',{name:'a.zip',sha256:'x',preview:{type:'zip',entries,total:1}}),{entries,total:1});
  assert.equal(offlineViewerAnswer('zip=1',{name:'draft.docx',sha256:'x',preview:{type:'zip',entries,total:1,documentText:'hello'}}).documentText,'hello');
  const info={platform:'iOS',format:'IPA'};
  assert.equal(offlineViewerAnswer('appInfo=1',{name:'a.ipa',sha256:'x',preview:{type:'apps',info}}),info);
  assert.deepEqual(offlineViewerAnswer('thumbnail=1',{name:'a',sha256:'x',thumbnail:'/9j/AA'}),{preview:'/9j/AA'});
  assert.throws(()=>offlineViewerAnswer('audioMetadata=1',{name:'a.mp3',sha256:'x'}),{message:offlineViewerMiss});
});

test('builds worksheets from delimited text with server limits',()=>{
  const sheet=offlineViewerAnswer('document=1&page=0',{name:'people.csv',sha256:'x',text:'\ufeffname,note\n"Ann","said ""hi"", left"\nBob\n'});
  assert.deepEqual(sheet,{sheets:['people.csv'],sheet:0,truncated:false,rows:[['name','note'],['Ann','said "hi", left'],['Bob']]});
  assert.throws(()=>delimitedWorkbook('a.csv','"open',','),/Unterminated/);
  const tabbed=delimitedWorkbook('a.tsv','a\tb\r\nc\td','\t');
  assert.deepEqual(tabbed.rows,[['a','b'],['c','d']]);
  const big=delimitedWorkbook('big.csv',Array.from({length:250},(_,row)=>Array.from({length:50},(_,c)=>row+'-'+c).join(',')).join('\n'),',');
  assert.equal(big.rows.length,200);
  assert.equal(big.rows[0].length,40);
  assert.equal(big.truncated,true);
  assert.throws(()=>offlineViewerAnswer('document=1&page=1',{name:'people.csv',sha256:'x',text:'a'}),{message:offlineViewerMiss});
});

test('splits Markdown decks into slides',()=>{
  const text='# Title\n- one\n---\nSecond slide\n';
  assert.deepEqual(markdownSlide(text,0),{slide:0,count:2,paragraphs:['Title','- one'],aspect:16/9,rectangles:[]});
  assert.equal(offlineViewerAnswer('document=1&page=1',{name:'deck.slides.md',sha256:'x',text}).paragraphs[0],'Second slide');
  assert.equal(markdownSlide(text,2),null);
});

test('offline text edits follow the account API folder rules',()=>{
  assert.equal(queuesTextEdits('notes'),true);
  assert.equal(queuesTextEdits('spreadsheets','people.csv'),true);
  assert.equal(queuesTextEdits('spreadsheets','book.xlsx'),false);
  assert.equal(queuesTextEdits('regular'),false);
  assert.equal(queuesTextEdits(null),false);
  assert.equal(queuesTextEdits('library','notes.md'),false);
  assert.equal(queuesTextEdits('photos'),false);
});

test('does not show a stale vector rendering after an offline edit',()=>{
  const image={width:1,height:1,png:'x'};
  const copy={name:'a.svg',sha256:'x',text:'<svg/>',edited:true,preview:{type:'vector',image}};
  assert.throws(()=>offlineViewerAnswer('vector=1',copy),{message:'This preview updates after your offline edit syncs.'});
  assert.deepEqual(offlineViewerAnswer('text=1',copy),{content:'<svg/>',sha256:'x'});
});

test('offline viewer messages follow the account language',()=>{
  setAccountLanguage('it');
  try{assert.throws(()=>offlineViewerAnswer('text=1',{name:'a.bin',sha256:'abc'}),{message:/Scarica questo file/});}
  finally{setAccountLanguage('en');}
});
