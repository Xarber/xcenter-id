// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unzipSync} from 'fflate';
import {changedPage,officeCopyBytes,readOfficeCopy,officeSource,uploadOfficeCopy} from './office-copy.ts';

const row={sheet:0,sheets:['A" & B','Two'],rows:[['Tea','4']],truncated:false};
const page={slide:0,count:1,aspect:1.75,rectangles:[],paragraphs:['Project','Status']};
const book={type:'spreadsheets',pages:[row]};
const parse=bytes=>new TextDecoder().decode(unzipSync(bytes)['content.xml']);

test('reads every sheet and serializes edits as inert text in a separate package',async()=>{
  const copy=await readOfficeCopy('spreadsheets','test.xlsx',async query=>({...row,sheet:Number(query.split('=').pop())}));
  const changed=changedPage(copy,1,{...copy.pages[1],rows:[['=1+2','<b> & "hello"','a  b\tc\nd']]});
  assert.equal(copy.pages[1].rows[0][0],'Tea');
  const bytes=officeCopyBytes(changed);
  const pkg=unzipSync(bytes);
  const mime='application/vnd.oasis.opendocument.spreadsheet';
  assert.equal(new TextDecoder().decode(bytes.subarray(30,38+mime.length)),'mimetype'+mime);
  assert.deepEqual(Object.keys(pkg),['mimetype','content.xml','META-INF/manifest.xml']);
  const xml=parse(bytes);
  assert.match(xml,/A&quot; &amp; B/);
  assert.match(xml,/&lt;b&gt; &amp; &quot;hello&quot;/);
  assert.match(xml,/<text:p>=1\+2</);
  assert.match(xml,/<text:s text:c="2"\/>b<text:tab\/>c<\/text:p><text:p>d/);
  assert.doesNotMatch(xml,/table:formula|<script/);
});
test('retains the heading and notes, restricts image sources and style attributes',async()=>{
  const deck=await readOfficeCopy('presentations','slide.ppt',async()=>page);
  assert.equal(deck.pages[0].rectangles[0].text,'Project');
  deck.pages[0].rectangles[0].fill='#000" bad="yes';
  deck.pages[0].speakerNotes=['A & B'];
  const bytes=officeCopyBytes(deck);
  const xml=parse(bytes);
  assert.ok(xml.includes('xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"'));
  assert.match(xml,/<presentation:notes>.*A &amp; B/);
  assert.doesNotMatch(xml,/bad=/);
  deck.pages[0].rectangles[0].preview='file:///not-allowed';
  assert.throws(()=>officeCopyBytes(deck),/image/);
});
test('does not silently drop missing pages, truncated cells, excessive columns, notes or text',async()=>{
  await assert.rejects(readOfficeCopy('spreadsheets','few.xls',async()=>row),/incomplete/);
  await assert.rejects(readOfficeCopy('spreadsheets','many.xls',async()=>({...row,sheets:['A'],truncated:true})),/incomplete/);
  assert.throws(()=>changedPage(book,0,page),/mismatch/);
  for(const rows of [[['c'.repeat(2001)]],[Array(41).fill('')],Array(201).fill([''])]){
    assert.throws(()=>officeCopyBytes(changedPage(book,0,{...row,rows})));
  }
  assert.throws(()=>officeCopyBytes({type:'presentations',pages:[{...page,speakerNotes:Array(51).fill('Note')}]}),/page/);
  assert.throws(()=>officeCopyBytes({type:'presentations',pages:[{...page,rectangles:[{text:'a\n'.repeat(25)}]}]}),/text/);
});
test('transfer can read precise byte ranges and waits for commit, failure or interruption',async()=>{
  const bytes=new Uint8Array(30000).map((_,i)=>i);
  const file=officeSource('sheet.ods',bytes);
  assert.deepEqual(new Uint8Array(Buffer.from(await file.read(327,25998),'base64')),bytes.slice(327,327+25998));
  await assert.rejects(uploadOfficeCopy(file,f=>f.dispose()),/interrupted/);
  await assert.rejects(uploadOfficeCopy(file,(f,done,fail)=>{fail(Error('quota'));f.dispose();}),/quota/);
  assert.equal(await uploadOfficeCopy(file,(f,done)=>{done();f.dispose();}),'saved');
});
