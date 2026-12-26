// SPDX-License-Identifier: AGPL-3.0-only
// Run from a full checkout with both API and dashboard dependencies.
import assert from 'node:assert/strict';
import {officeCopyBytes} from '../src/office-copy.ts';
import {presentationPreview,workbookPreview} from '../../../services/api/office-library.mjs';

const rows=[[' =1+1','    a\tb  ','Hello\nworld','<Name> & "text"'],[' ','ééèあ']];
const book=Buffer.from(officeCopyBytes({type:'spreadsheets',pages:[0,1].map(sheet=>({
  sheet,sheets:['North & south','<Totals>'],rows,truncated:false,
}))}));
for(const sheet of [0,1]){
  const page=workbookPreview(book,'Edited.ods',sheet);
  assert.deepEqual(page.rows,rows);
  assert.deepEqual(page.sheets,['North & south','<Totals>']);
  assert.equal(page.formulas,undefined);
}
const preview='iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEElEQVQImWNoPPIcjhhwcgD3phoR63XyfgAAAABJRU5ErkJggg==';
const slides=[0,1].map(slide=>({slide,count:2,paragraphs:[],aspect:4/3,background:'#223344',
  speakerNotes:['Notes '+slide,'ü  你好'],rectangles:[
    {x:.1,y:.3,w:.45,h:.2,text:'Slide '+(slide+1)+'\nA  B',ink:'#0000ff',fill:'#ffffff',bold:true,align:'center',font:.061},
    {x:.7,y:.1,w:.2,h:.2,preview},
  ]}));
const deck=Buffer.from(officeCopyBytes({type:'presentations',pages:slides}));
for(const expected of slides){
  const slide=await presentationPreview(deck,expected.slide,'Edited.odp');
  assert.equal(slide.count,2);
  assert.equal(slide.aspect,expected.aspect);
  assert.equal(slide.background,expected.background);
  assert.deepEqual(slide.speakerNotes,expected.speakerNotes);
  assert.equal(slide.rectangles.length,2);
  const [box,image]=slide.rectangles;
  for(const key of ['text','ink','fill','bold','align'])assert.equal(box[key],expected.rectangles[0][key],key);
  for(const key of ['x','y','w','h','font'])assert.ok(Math.abs(box[key]-expected.rectangles[0][key])<.0001,key);
  assert.ok(image.preview?.startsWith('iVBORw0KGgo'));
}
console.log('Reopened both sheets and both slides, including displayed values, line breaks, positions, color, images and notes.');

// Opt in with --libreoffice when an existing system installation is available.
// The files below contain only the synthetic fixtures in this script.
if(process.argv.includes('--libreoffice')){
  const {mkdtempSync,writeFileSync,readFileSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  const {execFileSync}=await import('node:child_process');
  const dir=mkdtempSync(join(tmpdir(),'xid-office-test-'));
  try{
    writeFileSync(join(dir,'Book.ods'),book);
    writeFileSync(join(dir,'Slides.odp'),deck);
    const convert=(ext,...sources)=>execFileSync('soffice',[
      '-env:UserInstallation='+pathToFileURL(join(dir,'lo')).href,'--headless','--convert-to',ext,...sources
    ],{cwd:dir,timeout:30000});
    convert('pdf','Book.ods','Slides.odp');
    const text=file=>execFileSync('pdftotext',['-layout',join(dir,file),'-'],{encoding:'utf8'}).split('\f');
    const pages=text('Slides.pdf');
    assert.match(pages[0],/Slide 1/);
    assert.match(pages[1],/Slide 2/);
    const tables=text('Book.pdf');
    assert.match(tables[0],/=1\+1/);
    assert.match(tables[1],/<Totals>/);
    convert('ppt','Slides.odp');
    convert('xls','Book.ods');
    const replay=await presentationPreview(readFileSync(join(dir,'Slides.ppt')),1,'Slides.ppt');
    assert.equal(replay.count,2);
    // PPT stores the page size in whole master units.
    assert.ok(Math.abs(replay.aspect-4/3) < .001);
    if(process.env.DEBUG_OFFICE)console.log(JSON.stringify(replay).slice(0,800));
    assert.ok(replay.paragraphs.includes('Slide 2'));
    assert.deepEqual(replay.speakerNotes,slides[1].speakerNotes);
    const first=await presentationPreview(readFileSync(join(dir,'Slides.ppt')),0,'Slides.ppt');
    assert.deepEqual(first.speakerNotes,slides[0].speakerNotes);
    assert.ok(replay.rectangles.some(r=>r.text?.includes('Slide 2')));
    assert.equal(workbookPreview(readFileSync(join(dir,'Book.xls')),'Book.xls',1).rows[0][3],rows[0][3]);
    console.log('LibreOffice rendered both pages of each copy and the API read the converted XLS and PPT.');
  }finally{rmSync(dir,{recursive:true,force:true});}
}
