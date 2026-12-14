// SPDX-License-Identifier: AGPL-3.0-only
import sharp from 'sharp';
import {readZipDirectory} from './libraries.mjs';
import {previewModel} from './model-library.mjs';
import {vectorPreview} from './vector-library.mjs';
import {presentationPreview,workbookPreview} from './office-library.mjs';
import {readAudioMetadata} from './audio-metadata.mjs';

function escape(value){
  return String(value).slice(0,30).replace(/[\x00-\x1f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
export async function thumbnail(bytes,name,kind,mime){
  const raster=input=>sharp(input,{limitInputPixels:4000000}).resize(128,128,{fit:'contain',background:'#eef3ff'}).flatten({background:'white'}).jpeg().toBuffer();
  if(kind==='vector')return raster(Buffer.from((await vectorPreview(bytes,true)).data,'base64'));
  if(kind==='music'||kind==='recordings'){
    const audio=await readAudioMetadata(bytes,mime,true,false);
    return audio.artwork?raster(Buffer.from(audio.artwork,'base64')):null;
  }
  let lines=[],drawing='';
  if(kind==='notes'||kind==='code')lines=bytes.subarray(0,2048).toString().split(/\r?\n/);
  else if(kind==='zip')lines=readZipDirectory(bytes).entries?.map(entry=>entry.name)??[];
  else if(kind==='spreadsheets')lines=workbookPreview(bytes,name,0).rows.slice(0,10).map(row=>row.join('  '));
  else if(kind==='presentations')lines=(await presentationPreview(bytes,0,name)).paragraphs;
  else if(kind==='models'){
    const {triangles}=previewModel(bytes,name);
    drawing=triangles.slice(0,1500).map(face=>'<polygon fill="#96b9f1" stroke="#324d76" stroke-width=".5" points="'+
      face.map(([x,y,z])=>(64+40*x-18*z)+','+(64-40*y+12*z)).join(' ')+'"/>').join('');
  }
  if(!drawing&&!lines.length)return null;
  const text=lines.slice(0,9).map((line,i)=>'<text x="7" y="'+(18+i*13)+'" font-size="9" fill="#192b4d">'+escape(line)+'</text>').join('');
  return raster(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#eef3ff"/>'+drawing+text+'</svg>'));
}
