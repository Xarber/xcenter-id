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
