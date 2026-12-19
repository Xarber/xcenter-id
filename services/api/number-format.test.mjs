import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatSpreadsheetNumber as format,generalNumber} from './number-format.mjs';
import {workbookPreview} from './office-library.mjs';

test('Spreadsheet number formats show dates, times and elapsed durations',()=>{
  assert.equal(format(46375,'yyyy-mm-dd'),'2026-12-19');
  assert.equal(format(46375,'dddd d mmmm yy'),'Saturday 19 December 26');
  assert.equal(format(46375,'mmm-yy'),'Dec-26');
  assert.equal(format(46375.75,'h:mm AM/PM'),'6:00 PM');
  assert.equal(format(46375.0006944,'hh:mm:ss'),'00:01:00');
  assert.equal(format(0.5,'mm:ss'),'00:00');
  assert.equal(format(1.5,'[h]:mm:ss'),'36:00:00');
  assert.equal(format(61,'yyyy-mm-dd'),'1900-03-01');
  assert.equal(format(59,'yyyy-mm-dd'),'1900-02-28');
  assert.equal(format(0,'yyyy-mm-dd',{date1904:true}),'1904-01-01');
  assert.equal(format(-1,'yyyy-mm-dd'),null);
});

test('Spreadsheet number formats show grouping, decimals, percentages and sections',()=>{
  assert.equal(format(1234567.891,'#,##0.00'),'1,234,567.89');
  assert.equal(format(0.5,'#.00'),'.50');
  assert.equal(format(3,'000'),'003');
  assert.equal(format(1.5,'0.0#'),'1.5');
  assert.equal(format(1.257,'0.0#'),'1.26');
  assert.equal(format(0.255,'0.0%'),'25.5%');
  assert.equal(format(1234567,'#,##0,"K"'),'1,235K');
  assert.equal(format(-1234,'#,##0 ;(#,##0)'),'(1,234)');
  assert.equal(format(1234,'#,##0 ;(#,##0)'),'1,234 ');
  assert.equal(format(-42.5,'[$€-x-euro]\\ #,##0.00'),'-€ 42.50');
  assert.equal(format(-42.5,'[Red]0.00'),'-42.50');
  assert.equal(format(0,'0.00;-0.00;"zero"'),'zero');
  assert.equal(format(12345,'0.00E+00'),'1.23E+04');
  assert.equal(format(0.000123,'0.0E+0'),'1.2E-4');
  assert.equal(format(-0.001,'0.00'),'0.00');
});

test('Spreadsheet formats match spreadsheet rounding, exponents and empty sections',()=>{
  assert.equal(format(1.005,'0.00'),'1.01');
  assert.equal(format(2.675,'0.00'),'2.68');
  assert.equal(format(12345,'##0.0E+0'),'12.3E+3');
  assert.equal(format(123456,'##0.0E+0'),'123.5E+3');
  assert.equal(format(999.96,'##0.0E+0'),'1.0E+3');
  assert.equal(format(12345,'00.00E+00'),'12.35E+03');
  assert.equal(format(9.996,'0.00E+00'),'1.00E+01');
  assert.equal(format(-5,'0;;'),'');
  assert.equal(format(0,'0;;'),'');
  assert.equal(format(5,';;;'),'');
  assert.equal(format(5,'0;;'),'5');
  assert.equal(format(1234567,'0.0,'),'1234.6');
  assert.equal(format(1e21,'0'),'1000000000000000000000');
  assert.equal(format(5,'General" kg"'),'5 kg');
  assert.equal(format(-5,'General;"("General")"'),'(5)');
  // Serial 60 is 29 February 1900, which never existed; 61 is 1 March.
  assert.equal(format(60,'yyyy-mm-dd'),null);
  assert.equal(format(60.5,'yyyy-mm-dd'),null);
});

test('Unsupported spreadsheet formats leave the value unchanged',()=>{
  assert.equal(format(5,'[>100]0;0.0'),null);
  assert.equal(format(0.25,'# ?/?'),null);
  assert.equal(format(5,'@'),null);
  assert.equal(format(5,'000-0000'),null);
  assert.equal(format(Infinity,'0'),null);
  assert.equal(generalNumber(0.1+0.2),'0.3');
  assert.equal(format(1e21,'General'),'1E+21');
});

test('XLSX previews apply cell number formats from a LibreOffice workbook',()=>{
  const {rows}=workbookPreview(readFileSync(new URL('./fixtures/number-formats.xlsx',import.meta.url)),'number-formats.xlsx',0);
  assert.deepEqual(rows,[['date','2026-12-19'],['long','5 March 2026'],['time','14:05'],['pct','25.5%'],
    ['thou','1,234,567.89'],['eur','-€ 42.50'],['plain','0.3']]);
});

test('Random format codes never throw',()=>{
  const alphabet='0#?.,%E+-;"\\[]$hmsdyAMP/@_* -:General';
  let seed=11;
  const random=limit=>{seed=(seed*1103515245+12345)%2147483648;return seed%limit;};
  for(let round=0;round<3000;round++){
    const code=Array.from({length:1+random(24)},()=>alphabet[random(alphabet.length)]).join('');
    for(const value of [0,-1.5,12345.678,46375.25]){
      const result=format(value,code);
      assert.ok(result===null||typeof result==='string');
    }
  }
});
