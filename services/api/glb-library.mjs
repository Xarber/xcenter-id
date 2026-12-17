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

function geometry(doc,bin,index,type,float=type!=='SCALAR',color=false){
  if(!unsigned(index))throw error();
  const accessor=doc.accessors?.[index];
  const view=doc.bufferViews?.[accessor?.bufferView];
  if(!accessor||!view||view.buffer!==0||accessor.type!==type||accessor.sparse||(!color&&accessor.normalized)||
    !unsigned(accessor.count)||accessor.count>geometryLimit*3)throw error();
  const component=accessor.componentType;
  const bytes={5121:1,5123:2,5125:4,5126:4}[component];
  if(color){
    if(!['VEC3','VEC4'].includes(type)||!bytes||
      !(component===5126&&!accessor.normalized||[5121,5123].includes(component)&&accessor.normalized===true))throw error();
  }else if(!bytes||(float?component!==5126:component===5126))throw error();
  const components={SCALAR:1,VEC3:3,VEC4:4}[type];
  const size=bytes*components;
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
      if(color&&component!==5126)return Array.from({length:components},(_,c)=>
        bin.readUIntLE(at+bytes*c,bytes)/(bytes===1?255:65535));
      if(float)return components===1?bin.readFloatLE(at):Array.from({length:components},(_,component)=>bin.readFloatLE(at+4*component));
      return bin.readUIntLE(at,bytes);
    },
  };
}

function animationTracks(doc,bin){
  const clip=doc.animations?.[0];
  if(!Array.isArray(clip?.channels)||clip.channels.length>64)return [];
  return clip.channels.flatMap(channel=>{
    const {node,path}=channel.target??{};
    const sampler=clip.samplers?.[channel.sampler];
    if(!unsigned(node)||!doc.nodes?.[node]||doc.nodes[node].matrix||
      !['translation','rotation','scale'].includes(path)||
      !['LINEAR','STEP'].includes(sampler?.interpolation??'LINEAR')||!sampler)return [];
    const input=geometry(doc,bin,sampler.input,'SCALAR',true);
    const size=path==='rotation'?4:3;
    const output=geometry(doc,bin,sampler.output,size===4?'VEC4':'VEC3');
    if(!input.count||input.count>2048||output.count!==input.count)throw error();
    const times=Array.from({length:input.count},(_,i)=>input.read(i));
    if(times.some((time,i)=>!Number.isFinite(time)||time<0||time>120||(i>0&&time<=times[i-1])))throw error();
    const values=times.map((_,i)=>numberList(output.read(i),size));
    return [{node,path,times,values,step:sampler.interpolation==='STEP'}];
  });
}

function trackValue(track,time){
  const {times,values,path,step}=track;
  const next=times.findIndex(point=>point>time);
  if(next<0)return values.at(-1);
  if(next===0)return values[0];
  const before=values[next-1],after=values[next];
  if(step)return before;
  const weight=(time-times[next-1])/(times[next]-times[next-1]);
  if(path!=='rotation')return before.map((v,i)=>v*(1-weight)+after[i]*weight);
  const a=Math.hypot(...before),b=Math.hypot(...after);
  if(!a||!b)throw error();
  const dot=before.reduce((sum,v,i)=>sum+v*after[i],0)/(a*b);
  const angle=Math.acos(Math.min(1,Math.abs(dot)));
  const factor=t=>angle<1e-5?t:Math.sin(t*angle)/Math.sin(angle);
  const value=before.map((v,i)=>v/a*factor(1-weight)+Math.sign(dot||1)*after[i]/b*factor(weight));
  const norm=Math.hypot(...value);
  if(!norm)throw error();
  return value.map(v=>v/norm);
}

export function parseGlb(bytes,{preview=false}={}){
  if(!isGlb(bytes)||bytes.readUInt32LE(8)!==bytes.length)throw error();
  const jsonEnd=20+bytes.readUInt32LE(12);
  if(jsonEnd+8>bytes.length||jsonEnd>1024*1024||bytes.toString('ascii',jsonEnd+4,jsonEnd+8)!=='BIN\0'||
    bytes.readUInt32LE(jsonEnd)!==bytes.length-jsonEnd-8)throw error();
  const bin=bytes.subarray(jsonEnd+8);
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,jsonEnd)));
  if(doc?.asset?.version!=='2.0'||!Array.isArray(doc.extensionsRequired??[])||doc.extensionsRequired?.some(name=>name!=='KHR_materials_unlit')||doc.buffers?.length!==1||
    doc.buffers[0].uri||!unsigned(doc.buffers[0].byteLength)||doc.buffers[0].byteLength>bin.length||
    bin.length-doc.buffers[0].byteLength>3)throw error();
  const roots=doc.scenes?.[doc.scene??0]?.nodes;
  if(!Array.isArray(roots))throw error();

  const tracks=preview?animationTracks(doc,bin):[];
  const duration=Math.max(0,...tracks.map(track=>track.times.at(-1)));
  function frame(time,limit){
    const faces=[],colors=[],surfaces=[];
    const overrides=new Map();
    for(const track of tracks)overrides.set(track.node,{...overrides.get(track.node),[track.path]:trackValue(track,time)});
    let countFaces=0,visits=0;
    function walk(index,parent,depth){
      if(!unsigned(index)||depth>32||++visits>4096)throw error();
      const node=doc.nodes?.[index];
      if(!node||node.skin!==undefined)throw error();
      const transform=multiply(parent,matrix({...node,...overrides.get(index)}));
      if(node.mesh!==undefined){
        const primitives=doc.meshes?.[node.mesh]?.primitives;
        if(!Array.isArray(primitives)||primitives.length>64)throw error();
        for(const primitive of primitives){
          if((primitive.mode??4)!==4||primitive.targets||primitive.extensions)throw error();
          const positions=geometry(doc,bin,primitive.attributes?.POSITION,'VEC3');
          const indices=primitive.indices===undefined?null:geometry(doc,bin,primitive.indices,'SCALAR');
          const count=indices?.count??positions.count;
          if(count%3||countFaces+count/3>geometryLimit)throw error();
          function vertex(i){
            const [x,y,z]=positions.read(indices?indices.read(i):i);
            return numberList([0,1,2].map(axis=>
              x*transform[axis]+y*transform[axis+4]+z*transform[axis+8]+transform[axis+12]),3);
          }
          const material=doc.materials?.[primitive.material];
          const pbr=material?.pbrMetallicRoughness;
          const unit=value=>{
            if(!Number.isFinite(value)||value<0||value>1)throw error();
            return value;
          };
          const surface=material?{
            metal:unit(pbr?.metallicFactor??1),rough:unit(pbr?.roughnessFactor??1),
            emissive:numberList(material.emissiveFactor??[0,0,0],3).map(unit),
            unlit:!!material.extensions?.KHR_materials_unlit
          }:null;
          const colorIndex=primitive.attributes.COLOR_0;
          const vertexColors=colorIndex===undefined?null:geometry(doc,bin,colorIndex,doc.accessors?.[colorIndex]?.type,true,true);
          if(vertexColors&&vertexColors.count!==positions.count)throw error();
          const color=material||vertexColors?numberList(pbr?.baseColorFactor??[1,1,1,1],4).map(unit):null;
          for(let i=0;i<count;i+=3){
            if(countFaces++>=limit)continue;
            faces.push([vertex(i),vertex(i+1),vertex(i+2)]);
            surfaces.push(surface);
            if(vertexColors){
              const samples=[i,i+1,i+2].map(n=>vertexColors.read(indices?indices.read(n):n));
              colors.push(color.map((value,c)=>value*samples.reduce((sum,row)=>sum+unit(row[c]??1),0)/3));
            }else colors.push(color);
          }
        }
      }
      const children=node.children??[];
      if(!Array.isArray(children)||children.length>4096)throw error();
      for(const child of children)walk(child,transform,depth+1);
    }
    for(const node of roots)walk(node,identity,0);
    return {faces,colors,surfaces,countFaces};
  }
  if(!preview)return frame(0,geometryLimit).faces;
  const base=frame(0,geometryLimit);
  const frames=duration&&base.countFaces<=900?Array.from({length:12},(_,i)=>frame(duration*i/11,900).faces):[];
  return {...base,frames,duration};
}
