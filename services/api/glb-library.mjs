// SPDX-License-Identifier: AGPL-3.0-only
const geometryLimit=60_000;
const unsigned=value=>Number.isSafeInteger(value)&&value>=0;
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const error=()=>new Error('This GLB uses unsupported or invalid geometry.');

export function isGlb(bytes){
  return bytes.length>=20&&bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&
    bytes.readUInt32LE(12)%4===0&&bytes.toString('ascii',16,20)==='JSON';
}

function numberList(values,count){
  if(!Array.isArray(values)||values.length!==count||
    values.some(value=>!Number.isFinite(value)||Math.abs(value)>1e12))throw error();
  return values;
}

function matrix(node){
  if(node.matrix)return numberList(node.matrix,16);
  const [x,y,z,w]=numberList(node.rotation??[0,0,0,1],4);
  if(Math.abs(x*x+y*y+z*z+w*w-1)>0.001)throw error();
  const [a,b,c]=numberList(node.scale??[1,1,1],3);
  const [t,u,v]=numberList(node.translation??[0,0,0],3);
  return [
    (1-2*(y*y+z*z))*a,2*(x*y+z*w)*a,2*(x*z-y*w)*a,0,
    2*(x*y-z*w)*b,(1-2*(x*x+z*z))*b,2*(y*z+x*w)*b,0,
    2*(x*z+y*w)*c,2*(y*z-x*w)*c,(1-2*(x*x+y*y))*c,0,t,u,v,1
  ];
}

function multiply(left,right){
  return Array.from({length:16},(_,i)=>{
    const row=i%4,column=i-row;
    return left[row]*right[column]+left[row+4]*right[column+1]+
      left[row+8]*right[column+2]+left[row+12]*right[column+3];
  });
}

function geometry(doc,bin,index,type){
  if(!unsigned(index))throw error();
  const accessor=doc.accessors?.[index];
  const view=doc.bufferViews?.[accessor?.bufferView];
  if(!accessor||!view||view.buffer!==0||accessor.type!==type||accessor.sparse||accessor.normalized||
    !unsigned(accessor.count)||accessor.count>geometryLimit*3)throw error();
  const component=accessor.componentType;
  const bytes={5121:1,5123:2,5125:4,5126:4}[component];
  if(!bytes||(type==='VEC3'?component!==5126:component===5126))throw error();
  const size=type==='VEC3'?bytes*3:bytes;
  const stride=view.byteStride??size;
  const base=view.byteOffset??0,offset=accessor.byteOffset??0,length=view.byteLength;
  if(![base,offset,stride,length].every(unsigned)||stride<size||stride>252||stride%bytes||
    (base+offset)%bytes||base+length>bin.length||
    offset+Math.max(0,accessor.count-1)*stride+size>length)throw error();
  return {
    count:accessor.count,
    read:i=>{
      if(!unsigned(i)||i>=accessor.count)throw error();
      const at=base+offset+i*stride;
      if(type==='VEC3')return [bin.readFloatLE(at),bin.readFloatLE(at+4),bin.readFloatLE(at+8)];
      return bin.readUIntLE(at,bytes);
    },
  };
}

export function parseGlb(bytes){
  if(!isGlb(bytes)||bytes.readUInt32LE(8)!==bytes.length)throw error();
  const jsonEnd=20+bytes.readUInt32LE(12);
  if(jsonEnd+8>bytes.length||jsonEnd>1024*1024||bytes.toString('ascii',jsonEnd+4,jsonEnd+8)!=='BIN\0'||
    bytes.readUInt32LE(jsonEnd)!==bytes.length-jsonEnd-8)throw error();
  const bin=bytes.subarray(jsonEnd+8);
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,jsonEnd)));
  if(doc?.asset?.version!=='2.0'||doc.extensionsRequired?.length||doc.buffers?.length!==1||
    doc.buffers[0].uri||!unsigned(doc.buffers[0].byteLength)||doc.buffers[0].byteLength>bin.length||
    bin.length-doc.buffers[0].byteLength>3)throw error();
  const roots=doc.scenes?.[doc.scene??0]?.nodes;
  if(!Array.isArray(roots))throw error();

  const faces=[];
  let visits=0;
  function walk(index,parent,depth){
    if(!unsigned(index)||depth>32||++visits>4096)throw error();
    const node=doc.nodes?.[index];
    if(!node||node.skin!==undefined)throw error();
    const transform=multiply(parent,matrix(node));
    if(node.mesh!==undefined){
      const primitives=doc.meshes?.[node.mesh]?.primitives;
      if(!Array.isArray(primitives)||primitives.length>64)throw error();
      for(const primitive of primitives){
        if((primitive.mode??4)!==4||primitive.targets||primitive.extensions)throw error();
        const positions=geometry(doc,bin,primitive.attributes?.POSITION,'VEC3');
        const indices=primitive.indices===undefined?null:geometry(doc,bin,primitive.indices,'SCALAR');
        const count=indices?.count??positions.count;
        if(count%3||faces.length+count/3>geometryLimit)throw error();
        function vertex(i){
          const [x,y,z]=positions.read(indices?indices.read(i):i);
          return numberList([0,1,2].map(axis=>
            x*transform[axis]+y*transform[axis+4]+z*transform[axis+8]+transform[axis+12]),3);
        }
        for(let i=0;i<count;i+=3)faces.push([vertex(i),vertex(i+1),vertex(i+2)]);
      }
    }
    const children=node.children??[];
    if(!Array.isArray(children)||children.length>4096)throw error();
    for(const child of children)walk(child,transform,depth+1);
  }
  for(const node of roots)walk(node,identity,0);
  return faces;
}
