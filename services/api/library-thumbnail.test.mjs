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
