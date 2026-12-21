// SPDX-License-Identifier: AGPL-3.0-only
import {execFile} from 'node:child_process';
import sharp from 'sharp';
import {appPackageDetails,readZipDirectory} from './libraries.mjs';
import {previewModel} from './model-library.mjs';
import {vectorPreview} from './vector-library.mjs';
import {presentationPreview,workbookPreview} from './office-library.mjs';
import {readAudioMetadata} from './audio-metadata.mjs';

// Pipe the original and the first page directly. No user paths or document
// names reach the command line, and no document is written to the filesystem.
function firstPage(bytes){
  if(bytes.length>16*1024*1024)return null;
  const linux=process.platform==='linux';
  const args=['-f','1','-l','1','-singlefile','-scale-to','128','-png','-'];
  return new Promise((resolve,reject)=>{
    const child=execFile(linux?'/bin/sh':'pdftoppm',
      linux?['-c','ulimit -v 524288 && ulimit -t 6 && exec /usr/bin/pdftoppm "$@"','pdf',...args]:args,
      {encoding:'buffer',timeout:8000,killSignal:'SIGKILL',maxBuffer:256*1024,env:{PATH:linux?'/usr/bin:/bin':process.env.PATH,HOME:'/nonexistent'}},
      (error,stdout)=>error?reject(error):resolve(stdout));
    child.stdin.on('error',reject);
    child.stdin.end(bytes);
  });
}

function escape(value){
  return String(value).slice(0,30).replace(/[\x00-\x1f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
const safeColor=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
function slideThumbnail(page){
  const w=Math.min(512,512*page.aspect),h=w/page.aspect;
  const canvas=[`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">`,
    `<rect width="100%" height="100%" fill="${safeColor(page.background,'#ffffff')}"/>`];
  // Everything in the SVG is numeric, escaped text, allowlisted colors or
  // a local PNG previously re-encoded by the slide reader.
  for(const box of page.rectangles.slice(0,240)){
    const x=box.x*w,y=box.y*h,width=box.w*w,height=box.h*h;
    if(![x,y,width,height].every(Number.isFinite))continue;
    if(box.fill||box.cell)canvas.push(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${safeColor(box.fill,'none')}" stroke="${box.cell?'#9baac0':'none'}"/>`);
    if(box.preview&&/^iVBORw0KGgo[a-zA-Z0-9+/]+=*$/.test(box.preview)){
      canvas.push(`<image x="${x}" y="${y}" width="${width}" height="${height}" xlink:href="data:image/png;base64,${box.preview}"/>`);
    }else if(box.text){
      const size=Math.max(2,Math.min(height,h*(box.font||.05)));
      const lines=box.text.split('\n').slice(0,Math.min(6,Math.ceil(height/size)));
      for(const [i,line] of lines.entries())canvas.push(`<text x="${x+2}" y="${y+size*(i+1)}" font-size="${size}" fill="${safeColor(box.ink,'#162338')}">${escape(line)}</text>`);
    }
  }
  canvas.push('</svg>');
  return Buffer.from(canvas.join(''));
}

export async function thumbnail(bytes,name,kind,mime){
  const raster=input=>sharp(input,{limitInputPixels:4000000}).resize(128,128,{fit:'contain',background:'#eef3ff'}).flatten({background:'white'}).jpeg().toBuffer();
  if(kind==='pdfs'){
    const page=await firstPage(bytes);
    return page?raster(page):null;
  }
  if(kind==='vector')return raster(Buffer.from((await vectorPreview(bytes,true)).data,'base64'));
  if(kind==='music'||kind==='recordings'){
    const audio=await readAudioMetadata(bytes,mime,true,false);
    return audio.artwork?raster(Buffer.from(audio.artwork,'base64')):null;
  }
  let lines=[],drawing='';
  if(kind==='notes'||kind==='code')lines=bytes.subarray(0,2048).toString().split(/\r?\n/);
  else if(kind==='zip')lines=readZipDirectory(bytes).entries?.map(entry=>entry.name)??[];
  else if(kind==='spreadsheets')lines=workbookPreview(bytes,name,0).rows.slice(0,10).map(row=>row.join('  '));
  else if(kind==='presentations'){
    const page=await presentationPreview(bytes,0,name);
    if(page.rectangles.length)return raster(slideThumbnail(page));
    lines=page.paragraphs;
  }else if(kind==='apps'){
    const details=await appPackageDetails(bytes.subarray(0,65536),name,()=>bytes,(offset,size)=>bytes.subarray(offset,offset+size));
    if(details?.icon)return raster(Buffer.from(details.icon,'base64'));
    if(details)lines=[details.name||name,details.platform,details.format,details.version].filter(Boolean);
  }
  else if(kind==='models'){
    const {triangles}=previewModel(bytes,name);
    drawing=triangles.slice(0,1500).map(face=>'<polygon fill="#96b9f1" stroke="#324d76" stroke-width=".5" points="'+
      face.map(([x,y,z])=>(64+40*x-18*z)+','+(64-40*y+12*z)).join(' ')+'"/>').join('');
  }
  if(!drawing&&!lines.length)return null;
  const text=lines.slice(0,9).map((line,i)=>'<text x="7" y="'+(18+i*13)+'" font-size="9" fill="#192b4d">'+escape(line)+'</text>').join('');
  return raster(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#eef3ff"/>'+drawing+text+'</svg>'));
}
