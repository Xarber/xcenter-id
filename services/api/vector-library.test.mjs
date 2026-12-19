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

test('static EPS paths and ASCII DXF lines and circles share the SVG sanitizer',async()=>{
  const header='%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 100 50\n';
  const eps=Buffer.from(header+'1 0 0 setrgbcolor newpath 0 0 moveto 10 5 lineto 0 25 lineto closepath fill showpage');
  assert.equal(detectLibraryFile(eps,'art.eps').kind,'vector');
  assert.match(Buffer.from((await vectorPreview(eps,false)).data,'base64').toString(),/#ff0000/);
  const dxf=Buffer.from('0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n0\n20\n0\n11\n15\n21\n10\n0\nCIRCLE\n10\n2\n20\n3\n40\n1\n0\nENDSEC\n0\nEOF\n');
  assert.equal(detectLibraryFile(dxf,'draft.dxf').kind,'vector');
  assert.equal((await vectorPreview(dxf,true)).mime,'image/png');
  await assert.rejects(vectorPreview(Buffer.from(dxf.toString().replace('CIRCLE','INSERT')),false));
  for(const command of ['show','run','1 2 add','3e400 0 moveto','0 0 moveto 1 1 lineto stroke exec'])
    await assert.rejects(vectorPreview(Buffer.from(header+command),true));
});
