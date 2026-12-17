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
