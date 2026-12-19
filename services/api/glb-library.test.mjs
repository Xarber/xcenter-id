// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {parseGlb} from './glb-library.mjs';
import {renderModel} from './textured-model.mjs';

function model(change=()=>{},image=Buffer.alloc(0)){
  const body=Buffer.alloc(180+Math.ceil(image.length/4)*4);
  function floats(offset,values){values.forEach((v,i)=>body.writeFloatLE(v,offset+4*i));}
  floats(0,[0,0,0,1,0,0,0,1,0]);
  body.fill(255,36,37);body.fill(255,40,41);body.fill(255,44,45);
  floats(60,[1,0,0,0,0,1,0,0,0,0,1,0,-1,0,0,1]);
  floats(124,[0,1,1,0,0,3,0,0]);
  floats(156,[0,0,1,0,0,1]);
  image.copy(body,180);
  const doc={asset:{version:'2.0'},buffers:[{byteLength:body.length}],
    bufferViews:[{buffer:0,byteLength:180},{buffer:0,byteOffset:180,byteLength:image.length}],
    accessors:[[0,'VEC3',3],[36,'VEC4',3,5121,true],[48,'VEC4',3,5121],[60,'MAT4',1],
      [124,'SCALAR',2],[132,'VEC3',2],[156,'VEC2',3]].map(([byteOffset,type,count,componentType=5126,normalized=false])=>
        ({bufferView:0,byteOffset,type,count,componentType,normalized})),
    nodes:[{mesh:0,skin:0,translation:[9,0,0]},{children:[2],translation:[0,1,0]},{translation:[1,0,0]}],
    scenes:[{nodes:[0,1]}],skins:[{joints:[2],inverseBindMatrices:3}],
    meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:2,WEIGHTS_0:1,TEXCOORD_0:6},material:0}]}],
    animations:[{samplers:[{input:4,output:5}],channels:[{sampler:0,target:{node:2,path:'translation'}}]}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],
    textures:[{source:0}],images:[{bufferView:1,mimeType:'image/png'}]};
  change(doc,body);
  const json=JSON.stringify(doc),padded=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+padded.length+body.length,8);
  header.writeUInt32LE(padded.length,12);header.write('JSON',16);
  chunk.writeUInt32LE(body.length);chunk.write('BIN',4);
  return Buffer.concat([header,padded,chunk,body]);
}

test('joint animation resolves parents and inverse bind without double-transforming the mesh',()=>{
  const mesh=parseGlb(model(),{preview:true});
  assert.deepEqual(mesh.frames[0][0][0],[0,1,0]);
  assert.deepEqual(mesh.frames.at(-1)[0][0],[2,1,0]);
  assert.throws(()=>parseGlb(model(doc=>doc.nodes[2].children=[1])));
  assert.throws(()=>parseGlb(model((_,data)=>data[48]=2)));
  assert.throws(()=>parseGlb(model((_,data)=>data[36]=0)));
  assert.throws(()=>parseGlb(model(doc=>doc.skins[0].joints=[99])));
});

test('embedded colors follow animated geometry and no external image is fetched',async()=>{
  const png=await sharp(Buffer.from([255,0,0,0,0,255]),{raw:{width:2,height:1,channels:3}}).png().toBuffer();
  const mesh=await renderModel(model(undefined,png),'mesh.glb');
  assert.ok(mesh.textured);
  assert.ok(mesh.triangles.length<=900);
  assert.ok(mesh.colors.some(c=>c[0]===1)&&mesh.colors.some(c=>c[2]===1));
  assert.ok(mesh.animation.frames.every(frame=>frame.length===mesh.triangles.length));
  assert.ok(JSON.stringify(mesh).length<1024*1024);
  const remote=model(doc=>doc.images=[{uri:'https://invalid.example/ignored.png'}],png);
  assert.equal((await renderModel(remote,'mesh.glb')).textured,undefined);
  assert.equal((await renderModel(model(),'mesh.glb')).textured,undefined);
});
