import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {thumbnail} from './library-thumbnail.mjs';

test('code, notes and CSV thumbnails rasterize content as bounded JPEG pixels',async()=>{
  for(const [name,kind] of [['test.ts','code'],['note.txt','notes'],['book.csv','spreadsheets']]){
    const image=await thumbnail(Buffer.from('a,b\n1,2\n</text>,<image/>'),name,kind,'text/plain');
    const info=await sharp(image).metadata();
    assert.deepEqual([info.format,info.width,info.height],['jpeg',128,128]);
  }
});

test('PDF thumbnails render the first page within the JPEG bounds',async t=>{
  const {spawnSync}=await import('node:child_process');
  const tool=process.platform==='linux'?'/usr/bin/pdftoppm':'pdftoppm';
  if(spawnSync(tool,['-v']).error?.code==='ENOENT')return t.skip('Poppler not installed');
  const drawing='1 0 0 rg 0 0 100 100 re f';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 4 0 R >>',
    '<< /Length '+drawing.length+' >>\nstream\n'+drawing+'\nendstream'];
  let pdf='%PDF-1.4\n',xref='xref\n0 5\n0000000000 65535 f \n';
  objects.forEach((value,i)=>{
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';
    pdf+=(i+1)+' 0 obj\n'+value+'\nendobj\n';
  });
  pdf+=xref+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n';
  const image=await thumbnail(Buffer.from(pdf),'sample.pdf','pdfs','application/pdf');
  const info=await sharp(image).metadata();
  assert.deepEqual([info.format,info.width,info.height],['jpeg',128,128]);
  const pixel=await sharp(image).resize(1,1).raw().toBuffer();
  assert.ok(pixel[0]>230&&pixel[1]<20&&pixel[2]<20);
});
