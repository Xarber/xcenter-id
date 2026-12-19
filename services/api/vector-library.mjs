// SPDX-License-Identifier: AGPL-3.0-only
import {SaxesParser} from 'saxes';
import {gunzipSync} from 'node:zlib';
import {drawingFormat,drawingSvg} from './drawing-preview.mjs';
import sharp from 'sharp';

export const vectorLimit=1024*1024;
const ns='http://www.w3.org/2000/svg';
const tags=new Set('svg g defs title desc rect circle ellipse line polyline polygon path text tspan linearGradient radialGradient stop clipPath'.split(' '));
const geometry=new Set('x y x1 y1 x2 y2 cx cy r rx ry width height d points viewBox transform gradientTransform offset fx fy clipPathUnits'.split(' '));
const presentation=new Set('id fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray opacity text-anchor font-family font-size font-weight stop-color stop-opacity gradientUnits preserveAspectRatio clip-path'.split(' '));
const localUrl=/^url\(#[A-Za-z_][\w.-]*\)$/;
const escape=value=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));

export function isVectorHeader(bytes,name){
  const drawing=drawingFormat(bytes);
  if(drawing)return name.toLowerCase().endsWith('.'+drawing);
  if(/\.svgz$/i.test(name))return bytes[0]===0x1f&&bytes[1]===0x8b;
  return /\.svg(?:\.xml)?$/i.test(name)&&/<svg(?:\s|>)/.test(bytes.subarray(0,8192).toString('utf8'));
}

export function sanitizeVector(input){
  if(input.length>vectorLimit)throw new Error('Vector preview is limited to 1 MB.');
  if(input[0]===0x1f&&input[1]===0x8b)input=gunzipSync(input,{maxOutputLength:vectorLimit});
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(input);
  const parser=new SaxesParser({xmlns:true});
  const pieces=[];
  let depth=0,count=0;
  let width=0,height=0;
  const unsupported=()=>{throw new Error('This SVG contains unsupported preview content.');};
  parser.on('error',unsupported);
  parser.on('doctype',unsupported);
  parser.on('opentag',tag=>{
    if(++count>2000||++depth>32||!tags.has(tag.local)||(tag.uri&&tag.uri!==ns)||
      (!pieces.length&&tag.local!=='svg')||(pieces.length>0&&tag.local==='svg'))unsupported();
    const attributes=Object.values(tag.attributes);
    if(attributes.length>40)unsupported();
    const rendered=[];
    for(const attr of attributes){
      const {local,value,prefix}=attr;
      if(attr.uri==='http://www.w3.org/2000/xmlns/')continue;
      if(prefix||value.length>8192||(!geometry.has(local)&&!presentation.has(local)))unsupported();
      if(/url\s*\(/i.test(value)&&!localUrl.test(value))unsupported();
      if(!geometry.has(local)&&!/^[#%A-Za-z0-9+\-.,()' ]*$/.test(value))unsupported();
      if(geometry.has(local)&&!/^[0-9eE+\-.,%a-zA-Z()\s]*$/.test(value))unsupported();
      if(local==='font-family'&&!/^[\w ,'\-]+$/.test(value))unsupported();
      if(tag.local!=='svg'||!['width','height','viewBox'].includes(local))rendered.push(local+'="'+escape(value)+'"');
    }
    if(tag.local==='svg'){
      const scalar=value=>/^\d+(?:\.\d+)?(?:px)?$/.test(value??'')?Number.parseFloat(value):0;
      const viewBox=tag.attributes.viewBox?.value.trim().split(/[ ,]+/).map(Number);
      const box=viewBox??[0,0,scalar(tag.attributes.width?.value),scalar(tag.attributes.height?.value)];
      if(box.length!==4||box.some(n=>!Number.isFinite(n)||Math.abs(n)>1000000)||
        !(box[2]>0&&box[3]>0))unsupported();
      const scale=1024/Math.max(box[2],box[3]);
      width=Math.max(1,Math.round(box[2]*scale));
      height=Math.max(1,Math.round(box[3]*scale));
      rendered.unshift('xmlns="'+ns+'"','viewBox="'+box.join(' ')+'"','width="'+width+'"','height="'+height+'"');
    }
    pieces.push('<'+tag.local+(rendered.length?' '+rendered.join(' '):'')+'>');
  });
  const appendText=value=>{if(depth)pieces.push(escape(value));};
  parser.on('text',appendText);
  parser.on('cdata',appendText);
  parser.on('closetag',tag=>{pieces.push('</'+tag.local+'>');depth--;});
  parser.write(xml).close();
  if(!width||!height)unsupported();
  return {svg:pieces.join(''),width,height};
}

export async function vectorPreview(bytes,raster){
  if(bytes.length>vectorLimit)throw Error('Vector preview is limited to 1 MB.');
  const {svg,width,height}=sanitizeVector(drawingSvg(bytes));
  const input=Buffer.from(svg);
  if(!raster)return {data:input.toString('base64'),mime:'image/svg+xml',width,height};
  const png=await sharp(input,{limitInputPixels:1024*1024}).png().toBuffer();
  return {data:png.toString('base64'),mime:'image/png',width,height};
}
