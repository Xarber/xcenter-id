// SPDX-License-Identifier: AGPL-3.0-only
import sharp from 'sharp';
import {previewModel} from './model-library.mjs';

// Sample embedded base color maps in linear space. Subdivide large facets
// within the existing 900-face budget, using the same weights on every frame.
function coordinate(value,wrap,size){
  const fraction=value-Math.floor(value);
  const wrapped=wrap===33071?Math.max(0,Math.min(1,value)):
    wrap===33648&&Math.abs(Math.floor(value)%2)?1-fraction:fraction;
  return Math.min(size-1,Math.floor(wrapped*size));
}

function mix([a,b,c],[u,v]){
  return a.map((n,k)=>Number((n*(1-u-v)+b[k]*u+c[k]*v).toFixed(5)));
}

function sample({data,info},{uv,wrap},weights,color){
  const [u,v]=mix(uv,weights);
  const offset=4*(coordinate(v,wrap[1],info.height)*info.width+coordinate(u,wrap[0],info.width));
  return color.map((factor,k)=>{
    const value=data[offset+k]/255;
    const linear=k===3?value:value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
    return Number((factor*linear).toFixed(5));
  });
}

async function decode(bytes){
  if(!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&bytes.readUIntBE(0,3)!==0xffd8ff)return;
  return sharp(bytes,{limitInputPixels:4194304,pages:1})
    .resize(256,256,{fit:'inside',withoutEnlargement:true})
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
}

export async function renderModel(bytes,name){
  const texture={};
  const model=previewModel(bytes,name,texture);
  if(!texture.images?.size)return model;
  const maps=new Map();
  for(const [id,content] of texture.images){
    const raster=await decode(content).catch(()=>null);
    if(raster?.info.channels===4)maps.set(id,raster);
  }
  if(!maps.size)return model;
  const triangles=[],colors=[],surfaces=[],frames=model.animation?.frames.map(()=>[]);
  const divisions=Math.min(24,Math.floor(Math.sqrt(900/model.triangles.length)));
  model.triangles.forEach((face,index)=>{
    const mapping=texture.mapping[index],map=maps.get(mapping?.source);
    const color=model.colors?.[index]??[1,1,1,1];
    const n=map?divisions:1;
    function facet(...vertices){
      const weights=vertices.map(([i,j])=>[i/n,j/n]);
      const centroid=[0,1].map(k=>weights.reduce((sum,w)=>sum+w[k],0)/3);
      triangles.push(weights.map(w=>mix(face,w)));
      frames?.forEach((frame,k)=>frame.push(weights.map(w=>mix(model.animation.frames[k][index],w))));
      colors.push(map?sample(map,mapping,centroid,color):model.colors?.[index]??null);
      surfaces.push(model.surfaces?.[index]??null);
    }
    for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){
      facet([i,j],[i+1,j],[i,j+1]);
      if(i+j+1<n)facet([i+1,j],[i+1,j+1],[i,j+1]);
    }
  });
  return {...model,textured:true,triangles,colors,surfaces,...(frames?{animation:{...model.animation,frames}}:{})};
}
