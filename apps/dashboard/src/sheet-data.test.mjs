import test from 'node:test';
import assert from 'node:assert/strict';
import {columnName,parseEditableSheet,previewSlides} from './sheet-data.ts';
import {localPreview} from './local-preview.ts';

test('offline spreadsheets keep quoted separators, newlines and formulas as literal text',()=>{
  assert.deepEqual(parseEditableSheet('"hello, ""me""",=A1\r\n"1\n2",3',','),[['hello, "me"','=A1'],['1\n2','3']]);
  assert.deepEqual([0,25,26,39].map(columnName),['A','Z','AA','AN']);
  assert.equal(parseEditableSheet('1,'.repeat(12),','),null);
  assert.equal(parseEditableSheet('"unfinished',','),null);
});
test('local documents require recognized text types with bounded previews',()=>{
  assert.equal(localPreview('spreadsheets','a.TSV',1),'text/tab-separated-values');
  assert.equal(localPreview('spreadsheets','a.csv',1),'text/csv');
  assert.equal(localPreview('spreadsheets','a.csv',1048577),null);
  assert.equal(localPreview('spreadsheets','a.xlsx',10),null);
  assert.equal(localPreview('presentations','a.slides.md',1),'text/markdown');
  assert.equal(localPreview('presentations','a.html',1),null);
  assert.deepEqual(previewSlides('First\r\n---\r\nSecond'),['First\r\n','\nSecond']);
  assert.equal(previewSlides('---\n'.repeat(201)),null);
});

import {serializeGrid,editSlides} from './sheet-data.ts';
test('grid edits keep blank final rows and escape embedded cells',()=>{
  const rows=[['a,b','quote"','a\nb'],['']];
  const result=serializeGrid('\ufeffa\r\n',',',rows);
  assert.equal(result,'\ufeff"a,b","quote""","a\nb"\r\n""\r\n');
  assert.deepEqual(parseEditableSheet(result.slice(1),','),rows);
  assert.deepEqual(parseEditableSheet(serializeGrid('x','\t',[['x'],['']]),'\t'),[['x'],['']]);
});
test('slide editing keeps blank slides, BOM and line endings when reordering',()=>{
  const source='\ufeff# Title\r\n---\r\n\r\n---\r\nText\r\n';
  const deck=editSlides(source);
  assert.deepEqual(deck.pages,['# Title','','Text\r\n']);
  assert.equal(deck.join(deck.pages),source);
  assert.deepEqual(editSlides(deck.join([...deck.pages].reverse())).pages,['Text\r\n','','# Title']);
  assert.equal(editSlides('---\n'.repeat(200)),null);
});

test('offline media distinguishes audio-only WebM and original photos without executing other files',()=>{
  for(const [kind,name,mime] of [
    ['photos','a.heif','image/heif'],['photos','a.tif','image/tiff'],['photos','a.BMP','image/bmp'],
    ['photos','a.webm','video/webm'],['recordings','a.webm','audio/webm'],
    ['recordings','a.caf','audio/x-caf'],['recordings','a.amr','audio/amr'],
    ['music','a.aiff','audio/aiff'],['music','a.m4b','audio/mp4'],['recordings','a.opus','audio/ogg']
  ])assert.equal(localPreview(kind,name,100),mime);
  assert.equal(localPreview('photos','a.svg',123),null);
  assert.equal(localPreview('notes','a.txt',-1),null);
});
