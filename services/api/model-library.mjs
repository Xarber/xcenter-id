// SPDX-License-Identifier: AGPL-3.0-only
export const modelPreviewLimit=4*1024*1024;
const geometryLimit=60000;
const renderLimit=900;

export function isModelHeader(bytes,name){
  if(/\.obj$/i.test(name))return /^(?:v|f)\s+/m.test(bytes.subarray(0,65536).toString('utf8'));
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

export function previewModel(bytes,name){
  if(bytes.length>modelPreviewLimit)throw new Error('Model exceeds the 4 MB preview limit.');
  const format=/\.obj$/i.test(name)?'OBJ':'STL';
  const faces=format==='OBJ'?parseObj(new TextDecoder('utf-8',{fatal:true}).decode(bytes)):parseStl(bytes);
  if(!faces.length)throw new Error('This model has no faces to preview.');
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const face of faces){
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
  const triangles=Array.from({length},(_,index)=>faces[Math.floor(index*faces.length/length)]
    .map(vertex=>vertex.map((component,axis)=>Number(((component-center[axis])*2/scale).toFixed(5)))));
  return {format,dimensions,faces:faces.length,triangles};
}
