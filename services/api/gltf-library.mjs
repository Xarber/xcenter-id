// SPDX-License-Identifier: AGPL-3.0-only
// Text glTF 2.0 support: a self-contained .gltf (buffers and images embedded
// as base64 data URIs) is repacked into an in-memory GLB so it goes through
// the same bounded GLB reader. External file references are never followed.

const jsonLimit=4*1024*1024;
const dataUri=/^data:([a-z0-9.+/-]*)(;[a-z0-9=;-]*)?;base64,([A-Za-z0-9+/=\s]*)$/i;
const external=()=>new Error('This glTF file refers to separate files. Embed its buffers or upload it as GLB to preview it.');
const invalid=()=>new Error('This glTF file is invalid or uses unsupported features.');

function text(bytes){
  const decoded=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  return decoded.charCodeAt(0)===0xfeff?decoded.slice(1):decoded;
}

/** Whether the file looks like a glTF 2.0 JSON document. */
export function isGltf(bytes,name){
  if(!/\.gltf$/i.test(name)||!bytes?.length)return false;
  try{
    const head=text(bytes.subarray(0,Math.min(bytes.length,64*1024))).trimStart();
    return head.startsWith('{')&&/"asset"\s*:/.test(head);
  }catch{
    // The 64 KB cut can split a UTF-8 sequence; fall back to ASCII.
    const head=bytes.subarray(0,Math.min(bytes.length,64*1024)).toString('latin1').trimStart();
    return head.startsWith('{')&&/"asset"\s*:/.test(head);
  }
}

function decodeData(uri,allowed){
  const match=typeof uri==='string'&&dataUri.exec(uri);
  if(!match)throw external();
  if(!allowed.includes(match[1].toLowerCase()))throw invalid();
  return Buffer.from(match[3].replace(/\s+/g,''),'base64');
}

const pad=(buffer,fill=0)=>Buffer.concat([buffer,Buffer.alloc((4-buffer.length%4)%4,fill)]);

/** Repack an embedded .gltf into GLB bytes. Throws a user-facing error otherwise. */
export function gltfToGlb(bytes){
  if(bytes.length>jsonLimit)throw new Error('Model exceeds the 4 MB preview limit.');
  let doc;
  try{doc=JSON.parse(text(bytes));}catch{throw invalid();}
  if(!doc||typeof doc!=='object'||Array.isArray(doc)||typeof doc.asset?.version!=='string'||!doc.asset.version.startsWith('2.'))throw invalid();
  const buffers=Array.isArray(doc.buffers)?doc.buffers:[];
  if(!buffers.length||buffers.length>64)throw invalid();
  const parts=[],offsets=[];
  let size=0;
  for(const buffer of buffers){
    const length=buffer?.byteLength;
    if(!Number.isSafeInteger(length)||length<0)throw invalid();
    const data=decodeData(buffer.uri,['application/octet-stream','application/gltf-buffer']);
    if(data.length<length)throw invalid();
    offsets.push(size);
    const part=pad(data.subarray(0,length));
    parts.push(part);size+=part.length;
  }
  const views=Array.isArray(doc.bufferViews)?doc.bufferViews.map(view=>{
    if(!view||typeof view!=='object'||!Number.isSafeInteger(view.buffer)||!(view.buffer in offsets))throw invalid();
    const offset=view.byteOffset??0;
    if(!Number.isSafeInteger(offset)||offset<0)throw invalid();
    return {...view,buffer:0,byteOffset:offsets[view.buffer]+offset};
  }):[];
  const images=Array.isArray(doc.images)?doc.images.map(image=>{
    if(!image||typeof image!=='object'||typeof image.uri!=='string')return image;
    // An external texture is left out; the model still previews without it.
    if(!image.uri.startsWith('data:')){const {uri,...rest}=image;return rest;}
    const data=decodeData(image.uri,['image/png','image/jpeg']);
    const mimeType=dataUri.exec(image.uri)[1].toLowerCase();
    views.push({buffer:0,byteOffset:size,byteLength:data.length});
    const part=pad(data);
    parts.push(part);size+=part.length;
    const {uri,...rest}=image;
    return {...rest,bufferView:views.length-1,mimeType};
  }):undefined;
  const bin=Buffer.concat(parts);
  const repacked={...doc,buffers:[{byteLength:bin.length}],bufferViews:views,...(images?{images}:{})};
  const json=pad(Buffer.from(JSON.stringify(repacked)),0x20);
  const header=Buffer.alloc(12),jsonHeader=Buffer.alloc(8),binHeader=Buffer.alloc(8);
  header.write('glTF',0,'ascii');header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+json.length+8+bin.length,8);
  jsonHeader.writeUInt32LE(json.length,0);jsonHeader.write('JSON',4,'ascii');
  binHeader.writeUInt32LE(bin.length,0);binHeader.write('BIN\0',4,'ascii');
  return Buffer.concat([header,jsonHeader,json,binHeader,bin]);
}
