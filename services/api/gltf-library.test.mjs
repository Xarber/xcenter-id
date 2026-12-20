// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {parseGlb} from './glb-library.mjs';
import {gltfToGlb,isGltf} from './gltf-library.mjs';
import {detectLibraryFile} from './libraries.mjs';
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

// Turn the GLB fixture into a self-contained text glTF: geometry and the
// image live in two separate base64 buffers, and the texture is a data URI.
function embedded(glb,change=()=>{}){
  const jsonLength=glb.readUInt32LE(12);
  const doc=JSON.parse(glb.subarray(20,20+jsonLength).toString());
  const body=glb.subarray(20+jsonLength+8);
  const image=body.subarray(180,180+doc.bufferViews[1].byteLength);
  const data=(type,bytes)=>`data:${type};base64,${bytes.toString('base64')}`;
  doc.buffers=[{byteLength:180,uri:data('application/octet-stream',body.subarray(0,180))},
    {byteLength:image.length,uri:data('application/gltf-buffer',image)}];
  doc.bufferViews[1]={buffer:1,byteLength:image.length};
  doc.images=[{uri:data('image/png',image)}];
  change(doc);
  return Buffer.from('\ufeff'+JSON.stringify(doc,null,2));
}

test('Embedded glTF files preview exactly like the same GLB model',async()=>{
  const png=await sharp(Buffer.from([255,0,0,0,0,255]),{raw:{width:2,height:1,channels:3}}).png().toBuffer();
  const glb=model(undefined,png);
  const gltf=embedded(glb);
  assert.ok(isGltf(gltf,'scene.gltf'));
  assert.equal(detectLibraryFile(gltf,'scene.gltf').kind,'models');
  assert.notEqual(detectLibraryFile(Buffer.from('{"name":"x"}'),'scene.gltf')?.kind,'models');
  const fromGlb=await renderModel(glb,'mesh.glb');
  const fromGltf=await renderModel(gltf,'scene.gltf');
  assert.equal(fromGltf.format,'glTF');
  assert.ok(fromGltf.textured);
  assert.deepEqual(fromGltf.triangles,fromGlb.triangles);
  assert.deepEqual(fromGltf.colors,fromGlb.colors);
  assert.deepEqual(fromGltf.animation,fromGlb.animation);
});

test('glTF files with external or invalid resources are refused or previewed without them',async()=>{
  const png=await sharp(Buffer.from([255,0,0]),{raw:{width:1,height:1,channels:3}}).png().toBuffer();
  const glb=model(undefined,png);
  assert.throws(()=>gltfToGlb(embedded(glb,doc=>doc.buffers[0].uri='scene.bin')),/refers to separate files/);
  assert.throws(()=>gltfToGlb(embedded(glb,doc=>doc.buffers[0].uri='https://invalid.example/scene.bin')),/refers to separate files/);
  assert.throws(()=>gltfToGlb(embedded(glb,doc=>doc.buffers[0].byteLength=9999)),/invalid/);
  assert.throws(()=>gltfToGlb(embedded(glb,doc=>doc.asset.version='1.0')),/invalid/);
  assert.throws(()=>gltfToGlb(embedded(glb,doc=>doc.bufferViews[0].buffer=7)),/invalid/);
  assert.throws(()=>gltfToGlb(Buffer.from('{not json')),/invalid/);
  assert.throws(()=>gltfToGlb(embedded(glb,doc=>doc.images[0].uri='data:text/html;base64,PGI+')),/invalid/);
  const remote=await renderModel(embedded(glb,doc=>doc.images[0].uri='texture.png'),'scene.gltf');
  assert.equal(remote.textured,undefined);
  assert.ok(remote.triangles.length>0);
});
