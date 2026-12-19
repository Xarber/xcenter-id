import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateRawSync} from 'node:zlib';
import sharp from 'sharp';
import {androidPackageFields,icnsPng,normalizeApplePng,readAndroidXml,readPlist,readProtoTable,readProtoXml,readResourceTable} from './app-metadata.mjs';
import {appPackageDetails} from './libraries.mjs';

function zipPackage(files){
  const locals=[],index=[];
  let offset=0;
  for(const [name,content] of Object.entries(files)){
    const filename=Buffer.from(name);
    const bytes=Buffer.from(content);
    const compressed=deflateRawSync(bytes);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(8,8);
    local.writeUInt16LE(filename.length,26);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(8,10);
    central.writeUInt32LE(crc32(bytes),16);
    central.writeUInt32LE(compressed.length,20);
    central.writeUInt32LE(bytes.length,24);
    central.writeUInt16LE(filename.length,28);
    central.writeUInt32LE(offset,42);
    locals.push(local,filename,compressed);
    index.push(central,filename);
    offset+=local.length+filename.length+compressed.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(index.length/2,8);
  end.writeUInt16LE(index.length/2,10);
  end.writeUInt32LE(index.reduce((size,bytes)=>size+bytes.length,0),12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,...index,end]);
}

// Generated with Python's plistlib (FMT_BINARY): nested dicts, UTF-16 strings,
// integers, reals, booleans, dates and data.
const binaryInfo=Buffer.from('YnBsaXN0MDDcAQIDBAUGBwgJCgsMDQ4PEBEZGhscHR4fVEJsb2JVQnVpbGRVQnVpbHRfEBNDRkJ1bmRsZURpc3BsYXlOYW1lXUNGQnVuZGxlSWNvbnNfEBJDRkJ1bmRsZUlkZW50aWZpZXJfEBpDRkJ1bmRsZVNob3J0VmVyc2lvblN0cmluZ18QD0NGQnVuZGxlVmVyc2lvbl8QEE1pbmltdW1PU1ZlcnNpb25fEBhOU0h1bWFuUmVhZGFibGVDb3B5cmlnaHRVUmF0aW9fEBRVSVJlcXVpcmVzRnVsbFNjcmVlbkIAAREBnDNByF8iwAAAAGwAQwBhAGYA6QAgANwAbgDvAGMAbwBkAGXREhNfEBNDRkJ1bmRsZVByaW1hcnlJY29u0hQVFhhfEBFDRkJ1bmRsZUljb25GaWxlc18QEENGQnVuZGxlSWNvbk5hbWWhF1xBcHBJY29uNjB4NjBXQXBwSWNvbl8QEWl0LmV4YW1wbGUuYmluYXJ5UzQuMVM0MTJUMTUuMG4AqQAgADIAMAAyADYAIABFAHgAYQBtAHAAbABlIz/4AAAAAAAACQAIACEAJgAsADIASABWAGsAiACaAK0AyADOAOUA6ADrAPQBDQEQASYBKwE/AVIBVAFhAWkBfQGBAYUBigGnAbAAAAAAAAACAQAAAAAAAAAgAAAAAAAAAAAAAAAAAAABsQ==','base64');

const pixel=[200,100,50,128];

// Apple "CgBI" PNG: extra chunk first, raw deflate, premultiplied BGRA.
function cgbiPng(width,height,[r,g,b,a]){
  const chunk=(type,data)=>{
    const length=Buffer.alloc(4);length.writeUInt32BE(data.length);
    const body=Buffer.concat([Buffer.from(type,'latin1'),data]);
    const check=Buffer.alloc(4);check.writeUInt32BE(crc32(body));
    return Buffer.concat([length,body,check]);
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
  const premultiply=value=>Math.round(value*a/255);
  const row=[0];
  for(let x=0;x<width;x++)row.push(premultiply(b),premultiply(g),premultiply(r),a);
  const raw=Buffer.concat(Array.from({length:height},()=>Buffer.from(row)));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('CgBI',Buffer.from([0x50,0,0x20,6])),
    chunk('IHDR',header),chunk('IDAT',deflateRawSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

async function firstPixel(base64){
  const {data}=await sharp(Buffer.from(base64,'base64')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  return [...data.subarray(0,4)];
}

test('Property lists read XML and binary forms and refuse cycles and garbage',()=>{
  const info=readPlist(binaryInfo);
  assert.equal(info.CFBundleDisplayName,'Café Ünïcode');
  assert.equal(info.CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconFiles[0],'AppIcon60x60');
  assert.equal(info.Build,412);
  assert.equal(info.Ratio,1.5);
  assert.equal(info.UIRequiresFullScreen,true);
  assert.equal(info.Built,'2026-12-01T00:00:00.000Z');
  assert.deepEqual([...info.Blob],[0,1]);
  const xml=readPlist(Buffer.from('<?xml version="1.0"?><!DOCTYPE plist><plist version="1.0"><dict>'+
    '<key>CFBundleName</key><string>A &amp; B</string><key>Flags</key><array><true/><integer>3</integer></array>'+
    '<key>Empty</key><dict/></dict></plist>'));
  assert.deepEqual({...xml,Empty:{...xml.Empty}},{CFBundleName:'A & B',Flags:[true,3],Empty:{}});

  // An array that contains itself.
  const cycle=Buffer.alloc(8+2+1+32);
  cycle.write('bplist00');cycle[8]=0xa1;cycle[9]=0;cycle[10]=8;
  cycle[11+6]=1;cycle[11+7]=1;cycle.writeBigUInt64BE(1n,11+8);cycle.writeBigUInt64BE(0n,11+16);cycle.writeBigUInt64BE(10n,11+24);
  assert.equal(readPlist(cycle),null);
  assert.equal(readPlist(Buffer.from('bplist00 not really')),null);
  assert.equal(readPlist(Buffer.from('<plist><dict><key>x</key></plist>')),null);
});

test('Apple-optimized PNG icons are converted to standard PNG colours',async()=>{
  const converted=normalizeApplePng(cgbiPng(3,2,pixel));
  const {data,info}=await sharp(converted).raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,3);
  [...data.subarray(0,4)].forEach((value,k)=>assert.ok(Math.abs(value-pixel[k])<=4,`channel ${k}: ${value}`));
  const plain=await sharp({create:{width:2,height:2,channels:3,background:'#123456'}}).png().toBuffer();
  assert.equal(normalizeApplePng(plain),plain);
  assert.equal(normalizeApplePng(cgbiPng(2000,2000,pixel)),null);
  assert.equal(normalizeApplePng(Buffer.from('not a png at all')),null);
});

test('IPA previews read binary Info.plist and Apple-optimized icons',async()=>{
  const bytes=zipPackage({
    'Payload/Demo.app/Info.plist':binaryInfo,
    'Payload/Demo.app/AppIcon60x60@2x.png':cgbiPng(120,120,pixel),
    'Payload/Demo.app/AppIcon60x60@3x.png':cgbiPng(180,180,pixel),
  });
  const app=await appPackageDetails(bytes,'demo.ipa',()=>bytes);
  assert.equal(app.title,'Café Ünïcode');
  assert.equal(app.version,'4.1');
  assert.equal(app.identifier,'it.example.binary');
  assert.equal(app.developer,'© 2026 Example');
  assert.equal((await sharp(Buffer.from(app.icon,'base64')).metadata()).width,128);
  (await firstPixel(app.icon)).forEach((value,k)=>assert.ok(Math.abs(value-pixel[k])<=4,`channel ${k}: ${value}`));
});

test('Archived macOS apps use the largest PNG inside the ICNS icon',async()=>{
  const small=await sharp({create:{width:32,height:32,channels:3,background:'#ff0000'}}).png().toBuffer();
  const large=await sharp({create:{width:256,height:256,channels:3,background:'#00aa00'}}).png().toBuffer();
  const element=(type,data)=>{const head=Buffer.alloc(8);head.write(type);head.writeUInt32BE(data.length+8,4);return Buffer.concat([head,data]);};
  const body=Buffer.concat([element('ic11',small),element('ic08',large)]);
  const icns=Buffer.concat([Buffer.from('icns'),Buffer.alloc(4),body]);
  icns.writeUInt32BE(icns.length,4);
  assert.ok(icnsPng(icns).equals(large));
  const plist='<plist><dict><key>CFBundleName</key><string>Mac Demo</string><key>CFBundleIconFile</key><string>AppIcon</string></dict></plist>';
  const bytes=zipPackage({'Demo.app/Contents/Info.plist':plist,'Demo.app/Contents/Resources/AppIcon.icns':icns});
  const app=await appPackageDetails(bytes,'demo.app',()=>bytes);
  assert.equal(app.title,'Mac Demo');
  assert.deepEqual((await firstPixel(app.icon)).slice(0,3),[0,170,0]);
});

// --- Android fixtures -------------------------------------------------------

const u16=value=>{const b=Buffer.alloc(2);b.writeUInt16LE(value);return b;};
const u32=value=>{const b=Buffer.alloc(4);b.writeUInt32LE(value>>>0);return b;};
const pad4=buffer=>Buffer.concat([buffer,Buffer.alloc((4-buffer.length%4)%4)]);
function chunk(type,header,body){
  const headerSize=8+header.length;
  return Buffer.concat([u16(type),u16(headerSize),u32(headerSize+body.length),header,body]);
}
function pool(strings,utf8){
  const data=[],offsets=[];
  let at=0;
  for(const text of strings){
    offsets.push(at);
    const piece=utf8?
      Buffer.concat([Buffer.from([text.length,Buffer.byteLength(text)]),Buffer.from(text),Buffer.from([0])]):
      Buffer.concat([u16(text.length),Buffer.from(text,'utf16le'),u16(0)]);
    data.push(piece);at+=piece.length;
  }
  const body=pad4(Buffer.concat(data));
  return chunk(1,Buffer.concat([u32(strings.length),u32(0),u32(utf8?0x100:0),u32(28+4*strings.length),u32(0)]),
    Buffer.concat([...offsets.map(u32),body]));
}
const TYPE={string:0x03,reference:0x01,int:0x10,color:0x1d};
function binaryXml(strings,ids,elements){
  const index=name=>{const at=strings.indexOf(name);assert.ok(at>=0,name);return at;};
  const parts=[pool(strings,false),chunk(0x180,Buffer.alloc(0),Buffer.concat(ids.map(u32)))];
  const write=([name,attributes,children=[]])=>{
    const list=Object.entries(attributes).map(([key,[type,value]])=>Buffer.concat([
      u32(0xffffffff),u32(index(key)),u32(type===TYPE.string?index(value):0xffffffff),
      u16(8),Buffer.from([0,type]),u32(type===TYPE.string?index(value):value)]));
    parts.push(chunk(0x102,Buffer.concat([u32(1),u32(0xffffffff)]),Buffer.concat([
      u32(0xffffffff),u32(index(name)),u16(20),u16(20),u16(list.length),u16(0),u16(0),u16(0),...list])));
    children.forEach(write);
    parts.push(chunk(0x103,Buffer.concat([u32(1),u32(0xffffffff)]),Buffer.concat([u32(0xffffffff),u32(index(name))])));
  };
  elements.forEach(write);
  return chunk(3,Buffer.alloc(0),Buffer.concat(parts));
}
function config({language='',density=0}){
  const value=Buffer.alloc(64);
  value.writeUInt32LE(64);
  if(language)value.write(language,8,'latin1');
  value.writeUInt16LE(density,14);
  return value;
}
function typeChunk(id,settings,entries){
  const offsets=[],data=[];
  let at=0;
  for(const entry of entries){
    if(!entry){offsets.push(0xffffffff);continue;}
    const [type,value]=entry;
    offsets.push(at);
    const bytes=Buffer.concat([u16(8),u16(0),u32(0),u16(8),Buffer.from([0,type]),u32(value)]);
    data.push(bytes);at+=bytes.length;
  }
  const headerSize=20+64;
  const header=Buffer.concat([Buffer.from([id,0]),u16(0),u32(entries.length),u32(headerSize+offsets.length*4),config(settings)]);
  return chunk(0x201,header,Buffer.concat([...offsets.map(u32),...data]));
}
function resourceTable(values,types){
  const name=Buffer.alloc(256);name.write('com.example.demo','utf16le');
  const typePool=pool(['string','mipmap','color'],true),keyPool=pool(['label','icon','foreground','background'],true);
  const packageHeader=Buffer.concat([u32(0x7f),name,u32(288),u32(0),u32(288+typePool.length),u32(0),u32(0)]);
  const packageChunk=chunk(0x200,packageHeader,Buffer.concat([typePool,keyPool,...types]));
  return chunk(2,u32(1),Buffer.concat([pool(values,true),packageChunk]));
}

const androidStrings=['label','icon','versionCode','versionName','drawable','package','manifest','application',
  'com.example.demo','2.5.0','adaptive-icon','background','foreground'];
const androidIds=[0x01010001,0x01010002,0x0101021b,0x0101021c,0x01010199];
const manifest=icon=>binaryXml(androidStrings,androidIds,[['manifest',{
  package:[TYPE.string,'com.example.demo'],versionCode:[TYPE.int,7],versionName:[TYPE.string,'2.5.0'],
},[['application',{label:[TYPE.reference,0x7f010000],icon:[TYPE.reference,icon]}]]]]);
const adaptiveXml=binaryXml(androidStrings,androidIds,[['adaptive-icon',{},[
  ['background',{drawable:[TYPE.reference,0x7f030000]}],
  ['foreground',{drawable:[TYPE.reference,0x7f020001]}],
]]]);
const table=resourceTable(
  ['Demo App','Demo App IT','res/mipmap-anydpi-v26/ic_launcher.xml','res/drawable-xxxhdpi/fg.png','res/drawable-mdpi/fg.png'],
  [
    typeChunk(1,{},[[TYPE.string,0]]),
    typeChunk(1,{language:'it'},[[TYPE.string,1]]),
    typeChunk(2,{density:0xfffe},[[TYPE.string,2],null]),
    typeChunk(2,{density:640},[null,[TYPE.string,3]]),
    typeChunk(2,{density:160},[null,[TYPE.string,4]]),
    typeChunk(3,{},[[TYPE.color,0xff3366cc]]),
  ]);

async function androidFiles(icon){
  // A transparent foreground with an opaque green square in the middle.
  const foreground=await sharp({create:{width:432,height:432,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
    .composite([{input:await sharp({create:{width:144,height:144,channels:3,background:'#00c000'}}).png().toBuffer(),left:144,top:144}])
    .png().toBuffer();
  const low=await sharp({create:{width:48,height:48,channels:3,background:'#0000ff'}}).png().toBuffer();
  return zipPackage({
    'AndroidManifest.xml':manifest(icon),'resources.arsc':table,
    'res/mipmap-anydpi-v26/ic_launcher.xml':adaptiveXml,
    'res/drawable-xxxhdpi/fg.png':foreground,'res/drawable-mdpi/fg.png':low,
    'lib/arm64-v8a/libdemo.so':'binary',
  });
}

test('APK previews read the binary manifest and resolve the label from resources',async()=>{
  const elements=readAndroidXml(manifest(0x7f020000));
  assert.deepEqual(elements.map(element=>[element.name,element.depth]),[['manifest',0],['application',1]]);
  assert.equal(readResourceTable(table).get(0x7f010000).length,2);
  const bytes=await androidFiles(0x7f020001);
  const app=await appPackageDetails(bytes,'demo.apk',()=>bytes);
  assert.equal(app.title,'Demo App');
  assert.equal(app.identifier,'com.example.demo');
  assert.equal(app.version,'2.5.0');
  assert.equal(app.architecture,'arm64-v8a');
  // The highest-density bitmap wins: the centre is green, not the blue mdpi file.
  const {data,info}=await sharp(Buffer.from(app.icon,'base64')).raw().toBuffer({resolveWithObject:true});
  const centre=(info.height/2*info.width+info.width/2)*info.channels;
  assert.deepEqual([...data.subarray(centre,centre+3)],[0,192,0]);
});

test('Adaptive Android icons are composed from their background and foreground layers',async()=>{
  const bytes=await androidFiles(0x7f020000);
  const app=await appPackageDetails(bytes,'demo.apk',()=>bytes);
  const {data,info}=await sharp(Buffer.from(app.icon,'base64')).raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,128);
  assert.deepEqual([...data.subarray(0,3)],[0x33,0x66,0xcc]);
  const centre=(64*info.width+64)*info.channels;
  assert.deepEqual([...data.subarray(centre,centre+3)],[0,192,0]);
});

test('Malformed package metadata never throws',async()=>{
  const bytes=await androidFiles(0x7f020000);
  const inputs=[binaryInfo,manifest(0x7f020000),table,adaptiveXml,cgbiPng(8,8,pixel)];
  let seed=7;
  const random=limit=>{seed=(seed*1103515245+12345)%2147483648;return seed%limit;};
  for(const input of inputs){
    for(let round=0;round<300;round++){
      const copy=Buffer.from(input.subarray(0,random(2)?input.length:random(input.length)));
      for(let k=0;k<1+random(6);k++)if(copy.length)copy[random(copy.length)]=random(256);
      readPlist(copy);readAndroidXml(copy);readResourceTable(copy);normalizeApplePng(copy);icnsPng(copy);
      androidPackageFields(copy,table,()=>null);androidPackageFields(manifest(0x7f020000),copy,()=>copy);
    }
  }
  const damaged=Buffer.from(bytes);
  for(let k=0;k<40;k++)damaged[random(damaged.length)]^=0xff;
  await appPackageDetails(damaged,'demo.apk',()=>damaged);
});

// --- Android App Bundle (aapt2 protocol buffer) fixtures -------------------

const varint=value=>{const out=[];do{let byte=value%128;value=Math.floor(value/128);if(value)byte|=128;out.push(byte);}while(value);return Buffer.from(out);};
const message=(...fields)=>Buffer.concat(fields);
const bytesField=(number,value)=>{const data=Buffer.isBuffer(value)?value:Buffer.from(value);return Buffer.concat([varint(number*8+2),varint(data.length),data]);};
const numberField=(number,value)=>Buffer.concat([varint(number*8),varint(value>>>0)]);
const item={
  reference:id=>bytesField(1,numberField(2,id)),
  string:text=>bytesField(2,bytesField(1,text)),
  file:path=>bytesField(5,bytesField(1,path)),
  int:value=>bytesField(7,numberField(6,value)),
  color:value=>bytesField(7,numberField(9,value)),
};
function protoElement(name,attributes,children=[]){
  const list=attributes.map(([attributeName,id,text,compiled])=>bytesField(4,message(
    bytesField(2,attributeName),...(text!==undefined?[bytesField(3,text)]:[]),...(id?[numberField(5,id)]:[]),
    ...(compiled?[bytesField(6,compiled)]:[]))));
  return bytesField(1,message(bytesField(3,name),...list,...children.map(child=>bytesField(5,child))));
}
const protoManifest=protoElement('manifest',[['package',0,'com.example.bundle'],['versionCode',0x0101021b,'12',item.int(12)],
  ['versionName',0x0101021c,'3.0.1']],[protoElement('application',[
    ['label',0x01010001,'@string/app_name',item.reference(0x7f010000)],
    ['icon',0x01010002,'@mipmap/ic_launcher',item.reference(0x7f020000)]])]);
const protoAdaptive=protoElement('adaptive-icon',[],[
  protoElement('background',[['drawable',0x01010199,'#ff336699',item.color(0xff336699)]]),
  protoElement('foreground',[['drawable',0x01010199,'@drawable/fg',item.reference(0x7f020001)]])]);
const configured=(config,value)=>bytesField(6,message(bytesField(1,config),bytesField(2,bytesField(4,value))));
const protoEntry=(id,...values)=>bytesField(3,message(bytesField(1,numberField(1,id)),...values));
const protoType=(id,...entries)=>bytesField(3,message(bytesField(1,numberField(1,id)),...entries));
const protoTable=bytesField(2,message(bytesField(1,numberField(1,0x7f)),bytesField(2,'com.example.bundle'),
  protoType(1,protoEntry(0,configured(Buffer.alloc(0),item.string('Bundle App')),configured(bytesField(3,'it'),item.string('App IT')))),
  protoType(2,
    protoEntry(0,configured(numberField(18,0xfffe),item.file('res/mipmap-anydpi-v26/ic_launcher.xml'))),
    protoEntry(1,configured(numberField(18,480),item.file('res/drawable-xxhdpi/fg.png'))))));

test('App bundle previews read the proto manifest, resources and adaptive icon',async()=>{
  const elements=readProtoXml(protoManifest);
  assert.deepEqual(elements.map(element=>[element.name,element.depth]),[['manifest',0],['application',1]]);
  assert.equal(readProtoTable(protoTable).get(0x7f010000).length,2);
  const foreground=await sharp({create:{width:324,height:324,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
    .composite([{input:await sharp({create:{width:108,height:108,channels:3,background:'#00c000'}}).png().toBuffer(),left:108,top:108}])
    .png().toBuffer();
  const bytes=zipPackage({
    'base/manifest/AndroidManifest.xml':protoManifest,'base/resources.pb':protoTable,
    'base/res/mipmap-anydpi-v26/ic_launcher.xml':protoAdaptive,'base/res/drawable-xxhdpi/fg.png':foreground,
    'base/lib/x86_64/libdemo.so':'binary',
  });
  const app=await appPackageDetails(bytes,'demo.aab',()=>bytes);
  assert.equal(app.format,'Android App Bundle');
  assert.equal(app.title,'Bundle App');
  assert.equal(app.identifier,'com.example.bundle');
  assert.equal(app.version,'3.0.1');
  assert.equal(app.architecture,'x86_64');
  const {data,info}=await sharp(Buffer.from(app.icon,'base64')).raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([...data.subarray(0,3)],[0x33,0x66,0x99]);
  const centre=(64*info.width+64)*info.channels;
  assert.deepEqual([...data.subarray(centre,centre+3)],[0,192,0]);
  for(let round=0;round<300;round++){
    for(const input of [protoManifest,protoTable,protoAdaptive]){
      const copy=Buffer.from(input.subarray(0,1+round%input.length));
      copy[round%copy.length]^=round&255;
      readProtoXml(copy);readProtoTable(copy);
    }
  }
});

test('Crafted property lists and resource tables stay fast and small',()=>{
  // One 64 KB string referenced 49,000 times from a single array.
  const count=2,refs=49_000;
  const big=Buffer.concat([Buffer.from([0x5f,0x12]),Buffer.alloc(4),Buffer.alloc(65_536,0x61)]);
  big.writeUInt32BE(65_536,2);
  const arrayHeader=Buffer.concat([Buffer.from([0xaf,0x12]),Buffer.alloc(4)]);arrayHeader.writeUInt32BE(refs,2);
  const array=Buffer.concat([arrayHeader,Buffer.alloc(refs*2)]);
  for(let k=0;k<refs;k++)array.writeUInt16BE(1,arrayHeader.length+k*2);
  const objects=Buffer.concat([Buffer.from('bplist00'),array,big]);
  const table=Buffer.alloc(count*4);table.writeUInt32BE(8,0);table.writeUInt32BE(8+array.length,4);
  const trailer=Buffer.alloc(32);trailer[6]=4;trailer[7]=2;
  trailer.writeBigUInt64BE(BigInt(count),8);trailer.writeBigUInt64BE(0n,16);trailer.writeBigUInt64BE(BigInt(objects.length),24);
  let started=Date.now();
  const shared=readPlist(Buffer.concat([objects,table,trailer]));
  // Shared references reuse one decoded string instead of copying it each time.
  assert.ok(Array.isArray(shared)&&shared.length===refs&&shared.every(item=>item===shared[0]));
  assert.ok(Date.now()-started<1000);

  for(const marker of ['<!--','<?','<!DOCTYPE']){
    started=Date.now();
    readPlist(Buffer.from('<plist>'+marker.repeat(256*1024/marker.length)));
    assert.ok(Date.now()-started<1000,marker);
  }

  // Many tiny type chunks, each claiming 100,000 entries.
  const typeChunk=Buffer.alloc(84);
  typeChunk.writeUInt16LE(0x0201,0);typeChunk.writeUInt16LE(84,2);typeChunk.writeUInt32LE(84,4);
  typeChunk[8]=1;typeChunk.writeUInt32LE(100_000,12);typeChunk.writeUInt32LE(84,16);typeChunk.writeUInt32LE(64,20);
  const chunks=Buffer.concat(Array.from({length:12_000},()=>typeChunk));
  const packageHeader=Buffer.alloc(288);
  packageHeader.writeUInt16LE(0x0200,0);packageHeader.writeUInt16LE(288,2);packageHeader.writeUInt32LE(288+chunks.length,4);packageHeader.writeUInt32LE(0x7f,8);
  const tableHeader=Buffer.alloc(12);
  tableHeader.writeUInt16LE(2,0);tableHeader.writeUInt16LE(12,2);tableHeader.writeUInt32LE(12+288+chunks.length,4);tableHeader.writeUInt32LE(1,8);
  started=Date.now();
  readResourceTable(Buffer.concat([tableHeader,packageHeader,chunks]));
  assert.ok(Date.now()-started<1000);
});
