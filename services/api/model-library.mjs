// SPDX-License-Identifier: AGPL-3.0-only
import {isGlb,parseGlb} from './glb-library.mjs';
import {gltfToGlb,isGltf} from './gltf-library.mjs';

export const modelPreviewLimit=4*1024*1024;
const geometryLimit=60000;
const renderLimit=900;

export function isModelHeader(bytes,name){
  if(/\.glb$/i.test(name))return isGlb(bytes);
  if(/\.gltf$/i.test(name))return isGltf(bytes,name);
  if(/\.obj$/i.test(name))return /^(?:v|f)\s+/m.test(bytes.subarray(0,65536).toString('utf8'));
  if(/\.ply$/i.test(name))return /^ply\r?\nformat ascii 1\.0\r?\n/.test(bytes.subarray(0,30).toString('ascii'));
  if(!/\.stl$/i.test(name))return false;
  if(bytes.subarray(0,5).toString('ascii')==='solid'&&/\bfacet\s+normal/.test(bytes.subarray(0,65536).toString('ascii')))return true;
  if(bytes.length<134)return false;
  const count=bytes.readUInt32LE(80);
  const size=84+count*50;
  if(count===0||count>geometryLimit||size<bytes.length||(bytes.length<512*1024&&size!==bytes.length))return false;
  return Array.from({length:9},(_,axis)=>bytes.readFloatLE(96+axis*4))
    .every(value=>Number.isFinite(value)&&Math.abs(value)<=1e12);
}

function point(values){
  const result=values.map(Number);
  if(result.length!==3||values.some(value=>value===''||value===undefined)||
    result.some(value=>!Number.isFinite(value)||Math.abs(value)>1e12))throw new Error('Invalid model coordinates.');
  return result;
}

function parseObj(text){
  const vertices=[],faces=[];
  for(const line of text.split(/\r?\n/)){
    const parts=line.replace(/#.*/,'').trim().split(/\s+/);
    if(parts[0]==='v'){
      if(vertices.length>=geometryLimit*3)throw new Error('Model has too many vertices.');
      vertices.push(point(parts.slice(1,4)));
    }else if(parts[0]==='f'){
      if(parts.length<4||parts.length>33)throw new Error('Unsupported face in OBJ model.');
      const face=parts.slice(1).map(token=>{
        const index=Number(token.split('/')[0]);
        const absolute=index<0?vertices.length+index:index-1;
        if(!Number.isInteger(index)||!vertices[absolute])throw new Error('Invalid vertex index in OBJ model.');
        return vertices[absolute];
      });
      for(let index=2;index<face.length;index++){
        faces.push([face[0],face[index-1],face[index]]);
        if(faces.length>geometryLimit)throw new Error('Model has too many faces.');
      }
    }
  }
  return faces;
}

function parseStl(bytes){
  const faces=[];
  const total=bytes.length>=84?bytes.readUInt32LE(80):0;
  if(total&&84+total*50===bytes.length){
    if(total>geometryLimit)throw new Error('Model has too many faces.');
    for(let i=0;i<total;i++){
      const offset=84+i*50+12;
      faces.push([0,12,24].map(vertex=>point([0,4,8].map(axis=>bytes.readFloatLE(offset+vertex+axis)))));
    }
    return faces;
  }
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(!/^solid(?:\s|$)/.test(text))throw new Error('Invalid STL model.');
  let face=[];
  for(const line of text.split(/\r?\n/)){
    const parts=line.trim().split(/\s+/);
    if(parts[0]==='vertex')face.push(point(parts.slice(1)));
    if(parts[0]==='endfacet'){
      if(face.length!==3)throw new Error('Invalid STL face.');
      faces.push(face);
      face=[];
      if(faces.length>geometryLimit)throw new Error('Model has too many faces.');
    }
  }
  if(face.length)throw new Error('Incomplete STL face.');
  return faces;
}

function parsePly(text){
  const end=/^end_header\r?\n/m.exec(text.slice(0,65536));
  if(!end||!/^ply\r?\nformat ascii 1\.0\r?\n/.test(text))throw new Error('Unsupported PLY header.');
  const elements=[];
  for(const entry of text.slice(0,end.index).trim().split(/\r?\n/).slice(2)){
    const [type,...parts]=entry.trim().split(/\s+/);
    if(type==='comment'||type==='obj_info')continue;
    if(type==='element'&&parts.length===2&&elements.length<2&&/^[1-9][0-9]{0,5}$/.test(parts[1])){
      elements.push({kind:parts[0],count:Number(parts[1]),properties:[]});
    }else if(type==='property'&&elements.length&&elements.at(-1).properties.length<32){
      elements.at(-1).properties.push(parts);
    }else throw new Error('Unsupported PLY header.');
  }
  const [vertex,face]=elements;
  const scalar=/^(?:u?int(?:8|16|32)?|u?(?:char|short)|float(?:32|64)?|double)$/;
  const integer=/^(?:u?int(?:8|16|32)?|u?(?:char|short))$/;
  if(vertex?.kind!=='vertex'||face?.kind!=='face'||vertex.count>geometryLimit*3||face.count>geometryLimit||
    vertex.properties.some(property=>property.length!==2||!scalar.test(property[0]))||
    face.properties.length!==1)throw new Error('Unsupported PLY geometry layout.');
  const [list,countType,indexType,indicesName]=face.properties[0];
  if(face.properties[0].length!==4||list!=='list'||!integer.test(countType)||!integer.test(indexType)||
     !['vertex_index','vertex_indices'].includes(indicesName))throw new Error('Unsupported PLY face list.');
  const names=vertex.properties.map(property=>property[1]);
  const axes=['x','y','z'].map(axis=>names.indexOf(axis));
  if(axes.some(axis=>axis<0)||new Set(names).size!==names.length)throw new Error('Missing PLY coordinates.');

  const rows=text.slice(end.index+end[0].length).trim().split(/\r?\n/);
  if(rows.length!==vertex.count+face.count)throw new Error('Incomplete PLY geometry.');
  const points=rows.slice(0,vertex.count).map(row=>{
    const fields=row.trim().split(/\s+/);
    if(fields.length!==names.length)throw new Error('Invalid PLY vertex.');
    return point(axes.map(axis=>fields[axis]));
  });
  const triangles=[];
  for(let offset=vertex.count;offset<rows.length;offset++){
    const [length,...values]=rows[offset].trim().split(/\s+/);
    if(!/^\d+$/.test(length)||Number(length)!==values.length||values.length<3||values.length>32||
      triangles.length+values.length-2>geometryLimit)throw new Error('Unsupported PLY polygon.');
    const polygon=values.map(value=>{
      if(!/^\d+$/.test(value)||Number(value)>=points.length)throw new Error('Invalid PLY vertex index.');
      return points[Number(value)];
    });
    for(let index=2;index<polygon.length;index++)triangles.push([polygon[0],polygon[index-1],polygon[index]]);
  }
  return triangles;
}

export function previewModel(bytes,name,textureData){
  if(bytes.length>modelPreviewLimit)throw new Error('Model exceeds the 4 MB preview limit.');
  const format=/\.glb$/i.test(name)?'GLB':/\.gltf$/i.test(name)?'glTF':/\.obj$/i.test(name)?'OBJ':/\.ply$/i.test(name)?'PLY':'STL';
  const decode=()=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const glb=format==='GLB'||format==='glTF'?parseGlb(format==='glTF'?gltfToGlb(bytes):bytes,{preview:true,textures:!!textureData}):null;
  const faces=glb?.faces??(format==='OBJ'?parseObj(decode()):format==='PLY'?parsePly(decode()):parseStl(bytes));
  if(!faces.length)throw new Error('This model has no faces to preview.');
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const face of faces.concat(...(glb?.frames??[]))){
    for(const vertex of face)for(let axis=0;axis<3;axis++){
      min[axis]=Math.min(min[axis],vertex[axis]);
      max[axis]=Math.max(max[axis],vertex[axis]);
    }
  }
  const dimensions=min.map((value,axis)=>max[axis]-value);
  const scale=Math.max(...dimensions);
  if(!scale)throw new Error('This model has no visible geometry.');
  const center=min.map((value,axis)=>value+dimensions[axis]/2);
  const length=Math.min(faces.length,renderLimit);
  const indices=Array.from({length},(_,index)=>Math.floor(index*faces.length/length));
  const normalize=mesh=>indices.map(index=>mesh[index]
    .map(vertex=>vertex.map((component,axis)=>Number(((component-center[axis])*2/scale).toFixed(5)))));
  if(textureData&&glb){
    textureData.images=glb.images;
    textureData.mapping=indices.map(index=>glb.mapping[index]);
  }
  const triangles=normalize(faces);
  const colors=glb&&indices.map(index=>glb.colors[index]);
  return {format,dimensions,faces:faces.length,triangles,
    ...(colors?.some(Boolean)?{colors}:{}),
    ...(glb?.surfaces.some(Boolean)?{surfaces:indices.map(index=>glb.surfaces[index])}:{}),
    ...(glb?.frames.length?{animation:{duration:glb.duration,frames:glb.frames.map(normalize)}}:{})};
}
