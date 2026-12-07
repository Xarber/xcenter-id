import {test} from 'node:test';
import {readFile,access} from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {photoRendition} from './photo-rendition.mjs';
const decoder=await access('/usr/bin/heif-thumbnailer').then(()=>true,()=>false);
test('runtime HEVC decoder returns bounded JPEG thumbnails and full previews',{skip:!decoder},async()=>{
  const input=await readFile(new URL('./fixtures/photo-heic.heic',import.meta.url));
  const original=Buffer.from(input);
  for(const full of [false,true]){
    const output=await photoRendition(input,full);
    const metadata=await sharp(output).metadata();
    assert.equal(metadata.format,'jpeg');
    assert.ok(Math.max(metadata.width,metadata.height)<=(full?2048:320));
  }
  assert.deepEqual(input,original);
});
