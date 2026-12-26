// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createDocumentRenderer,documentLimit,documentRequest,supportsDocument} from './document-renderer.mjs';

const sheet={kind:'spreadsheets',name:'table.csv'};
const table=Buffer.from('name,number\nvalue,3');
const checkTable=value=>assert.deepEqual(value.rows,[['name','number'],['value','3']]);

test('document query limits match the server routes and reject unsupported types and unsafe page numbers',async()=>{
  const render=createDocumentRenderer({idleMs:10});
  const q=new URLSearchParams('document=1&page=2');
  assert.equal(documentRequest(q,'notes'),null);
  assert.equal(documentRequest(q,'vector'),null);
  assert.equal(documentRequest(new URLSearchParams('vector=1&raster=1'),'vector').options.raster,true);
  assert.equal(documentRequest(q,sheet.kind).options.page,2);
  assert.equal(supportsDocument('constructor'),false);
  assert.equal(documentLimit('unknown'),0);
  await assert.rejects(render(table,{...sheet,kind:'notes'}),/Unsupported/);
  await assert.rejects(render(Buffer.alloc(documentLimit('vector')+1),{kind:'vector',name:'art.svg'}),/Unsupported/);
  for(const page of [-1,NaN,1.5,Infinity])await assert.rejects(render(table,{...sheet,page}),/Unsupported/);
});

test('parsers render all four families, preserve caller buffers and recover after errors and idle release',async()=>{
  const render=createDocumentRenderer({idleMs:30});
  const original=Buffer.concat([Buffer.from('not visible'),table,Buffer.from('not visible')]);
  const before=Buffer.from(original);
  const slice=original.subarray(11,-11);
  const response=new EventEmitter();
  const values=await Promise.all([
    render(slice,sheet,response),
    render(Buffer.from('# First\n---\n# Second\nDetails'),{kind:'presentations',name:'demo.slides.md',page:1})
  ]);
  assert.equal(response.listenerCount('close'),0);
  checkTable(values[0]);
  assert.deepEqual(original,before);
  assert.deepEqual(values[1].paragraphs,['Second','Details']);
  const obj=Buffer.from('v 0 0 0\nv 4 0 0\nv 0 2 0\nf -3 -2 -1\n');
  assert.deepEqual((await render(obj,{kind:'models',name:'part.obj'})).dimensions,[4,2,0]);
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 32"><circle cx="3" cy="3" r="2"/></svg>');
  const image=await render(svg,{kind:'vector',name:'circle.svg',raster:true});
  assert.equal(image.mime,'image/png');
  const thumb=await render(slice,{...sheet,thumb:true,mime:'text/csv'});
  assert.ok(Buffer.isBuffer(thumb));
  assert.equal(thumb.subarray(0,2).toString('hex'),'ffd8');
  await assert.rejects(render(Buffer.from('a,"private-cell'),sheet),{message:'Document unavailable.'});
  await delay(55);
  checkTable(await render(slice,sheet));
});

test('aborted, timed out and over-capacity requests never return bytes or leave dead workers in the pool',async()=>{
  const render=createDocumentRenderer({idleMs:30});
  await assert.rejects(render(table,sheet,{destroyed:true}),/unavailable/);
  const response=new EventEmitter();
  const first=render(table,sheet,response);
  const second=render(table,sheet);
  await assert.rejects(render(table,sheet),/busy/);
  response.emit('close');
  await assert.rejects(first,/unavailable/);
  assert.equal(response.listenerCount('close'),0);
  checkTable(await second);
  checkTable(await render(table,sheet));
  const timeout=createDocumentRenderer({timeoutMs:1});
  await assert.rejects(timeout(table,sheet,response),/unavailable/);
  assert.equal(response.listenerCount('close'),0);
});
