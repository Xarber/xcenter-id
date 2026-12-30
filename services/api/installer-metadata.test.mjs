import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {deflateSync,gzipSync} from 'node:zlib';
import sharp from 'sharp';
import {xzDecompress} from './xz-decode.mjs';
import {debianPackageDetails,macInstallerDetails,rpmPackageDetails,windowsExecutableDetails} from './installer-metadata.mjs';
import {appPackageDetails} from './libraries.mjs';

const fixture=name=>readFileSync(new URL('./fixtures/'+name,import.meta.url));
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

test('xz streams from Python decode exactly, including raw chunks and unusual literal settings',()=>{
  const sample='ccfe63d20a96d581518ef06ff11c163dc23042c7a25989292d0e73421ac970b8';
  assert.equal(sha256(xzDecompress(fixture('xz-sample.xz'))),sample);
  assert.equal(sha256(xzDecompress(fixture('xz-sample-lc0lp2.xz'))),sample);
  // 3000 random bytes do not compress, so LZMA2 stores them as an uncompressed chunk.
  assert.equal(sha256(xzDecompress(fixture('xz-random.xz'))),'4a823507a37b165a66339909d7633b22699f09910ac8a33d166e2b8a76682f5f');
  assert.throws(()=>xzDecompress(fixture('xz-sample.xz'),{limit:1000}),/too large/);
  assert.throws(()=>xzDecompress(Buffer.from('not xz at all')),/Not an xz/);
});

test('damaged xz streams fail with an error and never hang',()=>{
  const base=fixture('xz-sample.xz');
  let seed=7;
  const random=limit=>{seed=(seed*1103515245+12345)%2147483648;return seed%limit;};
  const started=Date.now();
  for(let round=0;round<400;round++){
    const bytes=Buffer.from(base);
    for(let k=1+random(4);k>0;k--)bytes[12+random(bytes.length-12)]^=1<<random(8);
    try{xzDecompress(bytes,{limit:1e6});}catch(error){assert.ok(error instanceof Error);}
  }
  for(const cut of [13,40,200,base.length-80])assert.throws(()=>xzDecompress(base.subarray(0,cut)));
  assert.ok(Date.now()-started<5000);
});

// ------------------------------------------------------------------ Debian

function tar(files){
  const blocks=[];
  for(const [name,content] of files){
    const header=Buffer.alloc(512);
    header.write(name,0);header.write('0000644\0',100);header.write('0000000\0',108);header.write('0000000\0',116);
    header.write(content.length.toString(8).padStart(11,'0')+'\0',124);header.write('00000000000\0',136);
    header.write('        ',148);header.write('0',156);header.write('ustar\0',257);header.write('00',263);
    header.write(header.reduce((sum,byte)=>sum+byte,0).toString(8).padStart(6,'0')+'\0 ',148);
    blocks.push(header,content,Buffer.alloc((512-content.length%512)%512));
  }
  return Buffer.concat([...blocks,Buffer.alloc(1024)]);
}
function ar(members){
  const parts=[Buffer.from('!<arch>\n')];
  for(const [name,content] of members){
    const header=Buffer.from((name+'/').padEnd(16)+'0'.padEnd(12)+'0'.padEnd(6)+'0'.padEnd(6)+'100644'.padEnd(8)+String(content.length).padEnd(10)+'`\n');
    parts.push(header,content,content.length&1?Buffer.from('\n'):Buffer.alloc(0));
  }
  return Buffer.concat(parts);
}

test('Debian packages show the control fields, whatever the control archive compression',async()=>{
  const control='Package: notes-cli\nVersion: 0.9.1-2\nArchitecture: amd64\nMaintainer: Ada Lovelace <ada@example.org>\n'+
    'Homepage: https://example.org\nDescription: Take notes from a terminal\n Longer description.\n .\n Second paragraph.\n';
  const deb=ar([['debian-binary',Buffer.from('2.0\n')],['control.tar.gz',gzipSync(tar([['./',Buffer.alloc(0)],['./control',Buffer.from(control)]]))],
    ['data.tar.gz',gzipSync(tar([]))]]);
  assert.deepEqual(debianPackageDetails(deb),{fields:{title:'notes-cli',identifier:'notes-cli',version:'0.9.1-2',
    developer:'Ada Lovelace',description:'Take notes from a terminal'},architecture:'amd64'});
  // Built with dpkg-deb -Zxz: the control archive is control.tar.xz.
  const info=await appPackageDetails(fixture('installer-demo-xz.deb'),'demo.deb',()=>fixture('installer-demo-xz.deb'));
  assert.deepEqual(info,{platform:'Linux',format:'Debian package',architecture:'arm64',title:'demo-tool',identifier:'demo-tool',
    version:'1.4.2-1',developer:'Jane Doe',description:'A demo tool'});
  // A truncated or unknown control archive leaves only the format.
  assert.equal(debianPackageDetails(deb.subarray(0,120)),null);
  assert.equal(debianPackageDetails(ar([['debian-binary',Buffer.from('2.0\n')],['control.tar.bz2',Buffer.from('x')]])),null);
});

// --------------------------------------------------------------------- RPM

function rpm(tags){
  const lead=Buffer.alloc(96);lead.writeUInt32BE(0xedabeedb,0);
  const header=(entries)=>{
    const store=[],index=[];
    let size=0;
    for(const [tag,value] of entries){
      const bytes=Buffer.from(value+'\0');
      const entry=Buffer.alloc(16);
      entry.writeUInt32BE(tag,0);entry.writeUInt32BE(6,4);entry.writeUInt32BE(size,8);entry.writeUInt32BE(1,12);
      index.push(entry);store.push(bytes);size+=bytes.length;
    }
    const intro=Buffer.alloc(16);
    intro.writeUInt32BE(0x8eade801,0);intro.writeUInt32BE(entries.length,8);intro.writeUInt32BE(size,12);
    return Buffer.concat([intro,...index,...store]);
  };
  const signature=header([]);
  const padding=Buffer.alloc((8-(96+signature.length)%8)%8);
  return Buffer.concat([lead,signature,padding,header(tags),Buffer.from('payload')]);
}

test('RPM packages show name, version-release, vendor, summary and architecture',()=>{
  const bytes=rpm([[1000,'photo-sync'],[1001,'2.0'],[1002,'1.el9'],[1004,'Sync photos to a server'],[1015,'Build Bot <bot@example.com>'],[1022,'aarch64']]);
  assert.deepEqual(rpmPackageDetails(bytes),{fields:{title:'photo-sync',identifier:'photo-sync',version:'2.0-1.el9',
    developer:'Build Bot',description:'Sync photos to a server'},architecture:'aarch64'});
  assert.equal(rpmPackageDetails(bytes.subarray(0,140)),null);
  const huge=Buffer.from(bytes);huge.writeUInt32BE(0xffffffff,112+8);
  assert.equal(rpmPackageDetails(huge),null);
});

// ------------------------------------------------------ Windows executables

function versionNode(key,{value=Buffer.alloc(0),text=false,children=[]}={}){
  const align=buffer=>Buffer.concat([buffer,Buffer.alloc((4-buffer.length%4)%4)]);
  const head=align(Buffer.concat([Buffer.alloc(6),Buffer.from(key+'\0','utf16le')]));
  const valueBytes=text?Buffer.from(value+'\0','utf16le'):value;
  const body=Buffer.concat([head,align(valueBytes),...children.map(align)]);
  body.writeUInt16LE(body.length,0);body.writeUInt16LE(text?valueBytes.length/2:valueBytes.length,2);body.writeUInt16LE(text?1:0,4);
  return body;
}
function versionResource(strings){
  const fixed=Buffer.alloc(52);
  fixed.writeUInt32LE(0xfeef04bd,0);fixed.writeUInt32LE(0x10000,4);
  fixed.writeUInt32LE((3<<16)|1,8);fixed.writeUInt32LE((4<<16)|0,12);fixed.writeUInt32LE((3<<16)|1,16);fixed.writeUInt32LE((4<<16)|0,20);
  const table=versionNode('040904b0',{children:Object.entries(strings).map(([key,value])=>versionNode(key,{value,text:true}))});
  return versionNode('VS_VERSION_INFO',{value:fixed,children:[versionNode('StringFileInfo',{text:true,value:'',children:[table]}).subarray(0)]});
}
// A 2x2 32-bit icon: red, green on top; blue, transparent below (rows are stored bottom-up).
function dibIcon(){
  const header=Buffer.alloc(40);
  header.writeUInt32LE(40,0);header.writeInt32LE(2,4);header.writeInt32LE(4,8);header.writeUInt16LE(1,12);header.writeUInt16LE(32,14);
  const bottom=Buffer.from([255,0,0,255, 0,0,0,0]),top=Buffer.from([0,0,255,255, 0,255,0,255]);
  return Buffer.concat([header,bottom,top,Buffer.alloc(8)]);
}
function resourceSection(types,base){
  // Layout: root, type directories, id directories, language directories, data entries, data.
  const typeIds=[...types.keys()];
  let size=16+typeIds.length*8;
  const typeAt=new Map(),idAt=new Map(),languageAt=new Map(),entryAt=new Map(),dataAt=new Map();
  for(const type of typeIds){typeAt.set(type,size);size+=16+types.get(type).size*8;}
  for(const type of typeIds)for(const id of types.get(type).keys()){idAt.set(type+'/'+id,size);size+=16+8;}
  for(const type of typeIds)for(const id of types.get(type).keys()){languageAt.set(type+'/'+id,size);size+=16;}
  for(const type of typeIds)for(const [id,data] of types.get(type)){size=(size+3)&~3;dataAt.set(type+'/'+id,size);size+=data.length;}
  const out=Buffer.alloc((size+511)&~511);
  const directory=(at,entries)=>{
    out.writeUInt16LE(entries.length,at+14);
    entries.forEach(([id,target,isDirectory],k)=>{out.writeUInt32LE(id,at+16+k*8);out.writeUInt32LE(((isDirectory?0x80000000:0)|target)>>>0,at+20+k*8);});
  };
  directory(0,typeIds.map(type=>[type,typeAt.get(type),true]));
  for(const type of typeIds){
    directory(typeAt.get(type),[...types.get(type).keys()].map(id=>[id,idAt.get(type+'/'+id),true]));
    for(const [id,data] of types.get(type)){
      const key=type+'/'+id;
      directory(idAt.get(key),[[1033,languageAt.get(key),false]]);
      out.writeUInt32LE(base+dataAt.get(key),languageAt.get(key));out.writeUInt32LE(data.length,languageAt.get(key)+4);
      data.copy(out,dataAt.get(key));
    }
  }
  return out;
}
function executable(types){
  const rva=0x1000,raw=0x200;
  const resources=resourceSection(types,rva);
  const bytes=Buffer.alloc(raw+resources.length);
  bytes.write('MZ',0);bytes.writeUInt32LE(64,60);
  bytes.writeUInt32LE(0x4550,64);bytes.writeUInt16LE(0x14c,68);bytes.writeUInt16LE(1,70);bytes.writeUInt16LE(224,84);
  const optional=88;
  bytes.writeUInt16LE(0x10b,optional);
  bytes.writeUInt32LE(rva,optional+96+16);bytes.writeUInt32LE(resources.length,optional+96+20);
  const section=optional+224;
  bytes.write('.rsrc',section);bytes.writeUInt32LE(resources.length,section+8);bytes.writeUInt32LE(rva,section+12);
  bytes.writeUInt32LE(resources.length,section+16);bytes.writeUInt32LE(raw,section+20);
  resources.copy(bytes,raw);
  return bytes;
}

test('Windows programs show their version resource and icon',async()=>{
  const icon=dibIcon();
  const group=Buffer.alloc(20);
  group.writeUInt16LE(1,2);group.writeUInt16LE(1,4);group[6]=2;group[7]=2;group.writeUInt16LE(1,10);group.writeUInt16LE(32,12);
  group.writeUInt32LE(icon.length,14);group.writeUInt16LE(7,18);
  const bytes=executable(new Map([
    [3,new Map([[7,icon]])],[14,new Map([[1,group]])],
    [16,new Map([[1,versionResource({CompanyName:'Example Ltd',FileDescription:'Demo App Setup',ProductName:'Demo App',ProductVersion:'3.1.4'})]])],
  ]));
  const info=await appPackageDetails(bytes,'setup.exe',()=>bytes);
  assert.deepEqual({...info,icon:undefined},{platform:'Windows',format:'Portable Executable',architecture:'x86',
    title:'Demo App',version:'3.1.4',developer:'Example Ltd',description:'Demo App Setup',icon:undefined});
  const {data,info:image}=await sharp(Buffer.from(info.icon,'base64')).raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([image.width,image.height,image.channels],[2,2,4]);
  assert.deepEqual([...data],[255,0,0,255, 0,255,0,255, 0,0,255,255, 0,0,0,0]);

  // Without version strings the numeric version is used.
  const plain=windowsExecutableDetails(executable(new Map([[16,new Map([[1,versionResource({})]])]])));
  assert.deepEqual(plain.fields,{version:'3.1.4.0'});
});

test('A resource directory that points at itself ends quickly',()=>{
  const bytes=executable(new Map([[16,new Map([[1,Buffer.alloc(8)]])]]));
  // Point the root's only entry back at the root.
  bytes.writeUInt32LE(0x80000000,0x200+20);
  const started=Date.now();
  assert.deepEqual(windowsExecutableDetails(bytes),{fields:{}});
  assert.ok(Date.now()-started<500);
});

// ---------------------------------------------------- macOS installer (xar)

function xar(members){
  let offset=0;
  const heap=[],files=[];
  members.forEach(([name,content],index)=>{
    const archived=deflateSync(content);
    files.push(`<file id="${index+1}"><data><length>${archived.length}</length><offset>${offset}</offset><size>${content.length}</size>`+
      `<encoding style="application/x-gzip"/></data><type>file</type><name>${name}</name></file>`);
    heap.push(archived);offset+=archived.length;
  });
  const toc=deflateSync(Buffer.from(`<?xml version="1.0"?><xar><toc>${files.join('')}</toc></xar>`));
  const header=Buffer.alloc(28);
  header.write('xar!',0);header.writeUInt16BE(28,4);header.writeUInt16BE(1,6);
  header.writeBigUInt64BE(BigInt(toc.length),8);header.writeBigUInt64BE(0n,16);header.writeUInt32BE(1,24);
  return Buffer.concat([header,toc,...heap]);
}

test('macOS installer packages show title, identifier, version and architectures, even past the first chunk',async()=>{
  const distribution=Buffer.from('<?xml version="1.0"?><installer-gui-script minSpecVersion="2"><title>Demo &amp; Co</title>'+
    '<options hostArchitectures="arm64,x86_64"/><pkg-ref id="com.example.demo"><bundle-version>'+
    '<bundle CFBundleShortVersionString="5.0" CFBundleVersion="500" id="com.example.demo.app" path="Demo.app"/></bundle-version></pkg-ref>'+
    '<pkg-ref id="com.example.demo" version="0">#demo.pkg</pkg-ref></installer-gui-script>');
  const bytes=xar([['Distribution',distribution]]);
  const expected={title:'Demo & Co',identifier:'com.example.demo',version:'5.0'};
  assert.deepEqual(macInstallerDetails(bytes),{fields:expected,architecture:'arm64, x86_64'});
  // Large packages: only the start is in hand and the Distribution file is read as a range.
  const start=bytes.subarray(0,bytes.length-10);
  const ranges=[];
  const range=(offset,length)=>{ranges.push([offset,length]);return bytes.subarray(offset,offset+length);};
  assert.deepEqual(macInstallerDetails(start,range),{fields:expected,architecture:'arm64, x86_64'});
  assert.equal(ranges.length,1);
  assert.equal(macInstallerDetails(start),null);
  // Through the library: the file is over the preview limit and only ranges are read.
  assert.deepEqual(await appPackageDetails(start.subarray(0,40),'Demo.pkg',()=>null,range),
    {platform:'macOS',format:'Installer package',architecture:'arm64, x86_64',...expected});
  // Component packages carry a PackageInfo file instead.
  const component=xar([['PackageInfo',Buffer.from('<pkg-info format-version="2" identifier="com.example.tool" version="1.2.3" auth="root"/>')]]);
  assert.deepEqual(macInstallerDetails(component),{fields:{identifier:'com.example.tool',version:'1.2.3'}});
  // A localization key is not shown as the title.
  const keyed=xar([['Distribution',Buffer.from('<installer-gui-script><title>SU_TITLE</title><product id="com.example.x" version="2"/></installer-gui-script>')]]);
  assert.deepEqual(macInstallerDetails(keyed).fields,{identifier:'com.example.x',version:'2'});
});

test('Stored files read a byte range by decrypting only the chunks that hold it',async()=>{
  const {DatabaseSync}=await import('./fixtures/database.mjs');
  const {openFileTransfers,uploadChunkSize}=await import('./file-transfers.mjs');
  const db=new DatabaseSync(':memory:');
  const transfers=openFileTransfers(db,Buffer.alloc(32,7));
  const content=Buffer.alloc(uploadChunkSize*3+1000);
  for(let k=0;k<content.length;k++)content[k]=(k*31)&0xff;
  transfers.begin.run('t','owner',null,Date.now(),content.length,Buffer.from('meta'),null);
  for(let position=0;position<content.length;position+=uploadChunkSize){
    transfers.append(transfers.byId.get('owner','t'),position,content.subarray(position,position+uploadChunkSize));
  }
  transfers.complete.run('t');
  const row=transfers.byId.get('owner','t');
  for(const [offset,length] of [[0,10],[uploadChunkSize-5,10],[uploadChunkSize*2+3,uploadChunkSize+900],[content.length-1,1],[5,0]]){
    assert.ok(transfers.readRange(row,offset,length).equals(content.subarray(offset,offset+length)),offset+'+'+length);
  }
  assert.equal(transfers.readRange(row,content.length-1,2),null);
  assert.equal(transfers.readRange(row,-1,2),null);
});

test('Crafted installers that target slow paths finish quickly',()=>{
  const timed=(name,run)=>{const started=performance.now();run();const ms=performance.now()-started;assert.ok(ms<1500,name+' took '+Math.round(ms)+' ms');};
  // RPM: 65536 entries that all name the same tag over a store with no terminator.
  {
    const count=65536,store=8*1024*1024;
    const lead=Buffer.alloc(96);lead.writeUInt32BE(0xedabeedb,0);
    const signature=Buffer.alloc(16);signature.writeUInt32BE(0x8eade801,0);
    const header=Buffer.alloc(16+count*16);header.writeUInt32BE(0x8eade801,0);header.writeUInt32BE(count,8);header.writeUInt32BE(store,12);
    for(let k=0;k<count;k++){header.writeUInt32BE(1000,16+k*16);header.writeUInt32BE(6,20+k*16);}
    const bytes=Buffer.concat([lead,signature,header,Buffer.alloc(store,0x41)]);
    timed('rpm',()=>assert.equal(rpmPackageDetails(bytes).fields.title.length,200));
  }
  // xar: unclosed tags in a 1 MB Distribution file and a 1 MB table of contents.
  {
    const distribution=Buffer.from('<product <pkg-ref <bundle <title>'.repeat(32*1024));
    timed('distribution',()=>macInstallerDetails(xar([['Distribution',distribution]])));
    const block='<data>'.repeat(170000);
    const toc=deflateSync(Buffer.from(`<xar><toc><file id="1"><name>Distribution</name>${block}</file></toc></xar>`));
    const header=Buffer.alloc(28);header.write('xar!',0);header.writeUInt16BE(28,4);header.writeBigUInt64BE(BigInt(toc.length),8);
    timed('toc',()=>assert.equal(macInstallerDetails(Buffer.concat([header,toc])),null));
  }
  // xz: a stream of tiny chunks that each reset the coder properties.
  {
    // A full reset with new properties, one byte of output and a 6-byte range coder.
    const chunk=Buffer.from([0xe0,0x00,0x00,0x00,0x05,0x5d,0x00,0x20,0x80,0x00,0x00,0x00]);
    const blockHeader=Buffer.from([0x02,0x00,0x21,0x01,0x16,0x00,0x00,0x00,0x00,0x00,0x00,0x00]);
    const streamHeader=Buffer.from([0xfd,0x37,0x7a,0x58,0x5a,0x00,0x00,0x00,0,0,0,0]);
    const stream=Buffer.concat([streamHeader,blockHeader,...Array(200000).fill(chunk),Buffer.from([0])]);
    timed('xz',()=>assert.throws(()=>xzDecompress(stream),/Damaged/));
    // Within the chunk budget the same chunks decode normally.
    assert.equal(xzDecompress(Buffer.concat([streamHeader,blockHeader,...Array(1000).fill(chunk),Buffer.from([0]),Buffer.alloc(16)])).length,1000);
  }
});
