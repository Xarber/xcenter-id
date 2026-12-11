import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {detectLibraryFile} from './libraries.mjs';
import {sanitizeVector,vectorLimit,vectorPreview} from './vector-library.mjs';

const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 32"><circle cx="3" cy="3" r="2"/></svg>';

test('Vector files have safe scalable and native raster renditions', async()=>{
  const input=Buffer.from(svg);
  assert.equal(detectLibraryFile(input,'picture.svg').kind,'vector');
  assert.equal(detectLibraryFile(input,'picture.svg','code').kind,'code');
  const sanitized=sanitizeVector(gzipSync(input));
  assert.equal(sanitized.width,512);
  assert.equal(sanitized.height,1024);
  assert.match(sanitized.svg,/<circle/);
  const output=await vectorPreview(input,true);
  assert.equal(output.mime,'image/png');
  assert.equal(Buffer.from(output.data,'base64').subarray(1,4).toString(),'PNG');
});

test('Vector rendering refuses active elements, external references and oversized compressed XML',()=>{
  for(const payload of [
    svg.replace('<circle','<image href="https://invalid.example/asset"'),
    svg.replace('<circle','<circle fill="url(https://invalid.example/paint)"'),
    svg.replace('<circle','<circle onload="void 0"'),
    svg.replace('<circle','<script'),
    '<!DOCTYPE svg [<!ENTITY x "x">]>'+svg,
  ])assert.throws(()=>sanitizeVector(Buffer.from(payload)));
  assert.throws(()=>sanitizeVector(gzipSync(Buffer.alloc(vectorLimit+1,32))));
});
