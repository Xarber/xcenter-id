import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateRawSync} from 'node:zlib';
import {thumbnail} from './library-thumbnail.mjs';
import sharp from 'sharp';
import {wordPreview,workbookPreview,presentationPreview} from './office-library.mjs';
import {acceptsLibraryText} from './library-text.mjs';
import {previewModel} from './model-library.mjs';
import {appPackageDetails,detectLibraryFile,readZipDirectory,readZipMember} from './libraries.mjs';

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

test('Apps libraries identify a PE architecture without opening an executable',async()=>{
  const header=Buffer.alloc(80);
  header.write('MZ');
  header.writeUInt32LE(64,60);
  header.writeUInt32LE(0x4550,64);
  header.writeUInt16LE(0xaa64,68);
  assert.equal(detectLibraryFile(header,'test.exe').kind,'apps');
  assert.deepEqual(await appPackageDetails(header,'test.exe'),{
    platform:'Windows',format:'Portable Executable',architecture:'ARM64',
  });
  assert.equal(detectLibraryFile(header,'test.txt'),null);
  header.writeUInt32LE(0xffffffff,60);
  assert.equal(detectLibraryFile(header,'test.exe'),null);
});

test('Apps previews read bounded Apple metadata and icons and keep ZIP library compatibility',async()=>{
  const name='Payload/Example.app/Info.plist';
  const plist='<plist><dict><key>CFBundleName</key><string>Example</string>'+
    '<key>CFBundleIdentifier</key><string>it.example.test</string>'+
    '<key>CFBundleIconFiles</key><array><string>AppIcon</string></array>'+
    '<key>CFBundleShortVersionString</key><string>2.3</string></dict></plist>';
  const png=await sharp({create:{width:160,height:160,channels:3,background:'#34456b'}}).png().toBuffer();
  const bytes=zipPackage({[name]:plist,'Payload/Example.app/AppIcon@2x.png':png});
  const {entries}=readZipDirectory(bytes,{includeLocations:true});
  assert.equal(readZipMember(bytes,entries,name,2048).toString(),plist);
  assert.equal(readZipMember(bytes,entries,name,2),null);
  assert.equal(readZipMember(bytes,[...entries,...entries],name,2048),null);
  assert.equal(detectLibraryFile(bytes,'example.ipa').kind,'apps');
  assert.equal(detectLibraryFile(bytes,'example.ipa','zip').kind,'zip');
  const app=await appPackageDetails(bytes,'example.ipa',()=>bytes);
  const thumb=await thumbnail(bytes,'example.ipa','apps');
  const icon=await sharp(thumb).metadata();
  assert.deepEqual([icon.format,icon.width,icon.height],['jpeg',128,128]);
  assert.equal(app.version,'2.3');
  assert.equal(app.identifier,'it.example.test');
  assert.equal((await sharp(Buffer.from(app.icon,'base64')).metadata()).width,128);
  bytes[30+name.length]^=0xff;
  assert.equal(readZipMember(bytes,entries,name,2048),null);
});

test('Android architecture inspection uses only known native ABI directories',async()=>{
  const apk=zipPackage({'lib/arm64-v8a/libexample.so':'binary','lib/fake/libunrelated.so':'binary'});
  const bundle=zipPackage({'base/lib/x86_64/libexample.so':'binary'});
  assert.equal((await appPackageDetails(apk,'sample.apk',()=>apk)).architecture,'arm64-v8a');
  assert.equal((await appPackageDetails(bundle,'sample.aab',()=>bundle)).architecture,'x86_64');
});

test('Spreadsheet previews preserve sparse columns and leave formulas unevaluated',()=>{
  const text=Buffer.from('name,comment\r\nAlice,"a, b"\nBob,"one""two"');
  assert.equal(detectLibraryFile(text,'table.csv').kind,'spreadsheets');
  assert.equal(detectLibraryFile(text,'table.csv','notes').kind,'notes');
  assert.deepEqual(workbookPreview(text,'table.csv',0).rows,[
    ['name','comment'],['Alice','a, b'],['Bob','one"two'],
  ]);
  assert.throws(()=>workbookPreview(Buffer.from('a,"oops'),'table.csv',0),/Unterminated/);

  const workbook=zipPackage({
    'xl/workbook.xml':'<workbook xmlns:r="urn:relationships"><sheets><sheet name="Scores" r:id="sheet" /></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="sheet" Target="worksheets/scores.xml" /></Relationships>',
    'xl/worksheets/scores.xml':'<worksheet><sheetData><row r="2"><c r="B2" t="s"><v>0</v></c>'+
      '<c r="C2"><f>SUM(1,2)</f></c></row></sheetData></worksheet>',
    'xl/sharedStrings.xml':'<sst><si><t>Score</t></si></sst>',
  });
  assert.equal(detectLibraryFile(workbook,'table.xlsx').kind,'spreadsheets');
  assert.deepEqual(workbookPreview(workbook,'table.xlsx',0),{
    sheets:['Scores'],sheet:0,rows:[[],['','Score','=SUM(1,2)']],truncated:false,formulas:{'1,2':'=SUM(1,2)'},
  });
});

test('Presentation previews follow document order and refuse external slide relationships',async()=>{
  const presentation=zipPackage({
    'ppt/presentation.xml':'<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldIdLst>'+
      '<p:sldId r:id="two"/><p:sldId r:id="one"/><p:sldId r:id="remote"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="two" Target="slides/slide2.xml"/>'+
      '<Relationship Id="one" Target="slides/slide1.xml"/><Relationship Id="remote" Target="https://invalid.example/a.xml" TargetMode="External"/></Relationships>',
    'ppt/slides/slide2.xml':'<p:sld xmlns:p="urn:p" xmlns:a="urn:a"><a:p><a:r><a:t>First</a:t></a:r></a:p></p:sld>',
    'ppt/slides/_rels/slide2.xml.rels':'<Relationships><Relationship Id="notes" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    'ppt/notesSlides/notesSlide1.xml':'<notes><sp><ph type="slideImg"/><p><t>Thumbnail placeholder</t></p></sp>'+
      '<sp><ph type="body"/><p><t>Speaker text</t></p></sp></notes>',
    'ppt/slides/slide1.xml':'<p:sld xmlns:p="urn:p" xmlns:a="urn:a"><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>',
  });
  assert.equal(detectLibraryFile(presentation,'slides.pptx').kind,'presentations');
  assert.deepEqual(await presentationPreview(presentation,0),{
    slide:0,count:3,paragraphs:['First'],aspect:16/9,rectangles:[],speakerNotes:['Speaker text'],
  });
  assert.deepEqual((await presentationPreview(presentation,1)).paragraphs,['Second']);
  await assert.rejects(presentationPreview(presentation,2),/unavailable/);
});

test('3D previews bound model data and use local vertex indices only',()=>{
  const obj=Buffer.from('mtllib https://invalid.example/materials\nv 0 0 0\nv 4 0 0\nv 0 2 0\nf -3 -2 -1\n');
  assert.equal(detectLibraryFile(obj,'part.obj').kind,'models');
  assert.deepEqual(previewModel(obj,'part.obj'),{
    format:'OBJ',dimensions:[4,2,0],faces:1,triangles:[[[-1,-.5,0],[1,-.5,0],[-1,.5,0]]],
  });
  assert.throws(()=>previewModel(Buffer.from('v 0 0 0\nf 1 2 3'),'part.obj'),/vertex index/);
});

test('ASCII PLY previews honor declared coordinates and bound face indices',()=>{
  const header='ply\nformat ascii 1.0\ncomment layer\nelement vertex 4\nproperty float z\n'+
    'property float x\nproperty float y\nproperty uchar red\nelement face 1\n'+
    'property list uchar int vertex_indices\nend_header\n';
  const vertices='0 0 0 255\n0 2 0 255\n0 2 1 190\n0 0 1 190\n';
  const file=Buffer.from(header+vertices+'4 0 1 2 3\n');
  assert.equal(detectLibraryFile(file,'shape.ply').kind,'models');
  const preview=previewModel(file,'shape.ply');
  assert.equal(preview.format,'PLY');
  assert.deepEqual(preview.dimensions,[2,1,0]);
  assert.equal(preview.faces,2);
  assert.throws(()=>previewModel(Buffer.from(header+vertices+'4 0 1 2 7\n'),'shape.ply'),/vertex index/);
  assert.equal(detectLibraryFile(Buffer.from(header.replace('ascii','binary_little_endian')),'shape.ply'),null);
});

test('OpenDocument previews bound repeated cells and keep notes outside slide content',async()=>{
  const mime='application/vnd.oasis.opendocument.';
  const worksheet=zipPackage({
    mimetype:mime+'spreadsheet',
    'content.xml':'<document-content><body><spreadsheet><table table:name="Plan"><table-row>'+
      '<table-cell table:number-columns-repeated="1000000" table:formula="of:=1+2"><p>Cached <span>three</span> units</p></table-cell>'+
      '</table-row></table></spreadsheet></body></document-content>',
  });
  assert.equal(detectLibraryFile(worksheet,'plan.ods').kind,'spreadsheets');
  const sheet=workbookPreview(worksheet,'plan.ods',0);
  assert.equal(sheet.rows[0].length,40);
  assert.equal(sheet.rows[0][0],'Cached three units');
  assert.equal(sheet.formulas['0,39'],'=1+2');
  assert.equal(sheet.truncated,true);

  const slides=zipPackage({
    mimetype:mime+'presentation',
    'content.xml':'<document-content><body><presentation><page><frame><p>First <span>slide</span></p></frame>'+
      '<notes><frame><p>Speaker only</p></frame></notes></page></presentation></body></document-content>',
  });
  assert.equal(detectLibraryFile(slides,'plan.odp').kind,'presentations');
  const slide=await presentationPreview(slides,0,'plan.odp');
  assert.deepEqual(slide.paragraphs,['First slide']);
  assert.deepEqual(slide.speakerNotes,['Speaker only']);
});

test('GLB preview uses only embedded geometry and applies static scene transforms',()=>{
  function glb(document, animated=false){
    const json=JSON.stringify(document);
    const padded=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4,' '));
    const binary=Buffer.alloc(animated?68:36);
    [0,0,0,1,0,0,0,2,0].forEach((value,i)=>binary.writeFloatLE(value,i*4));
    if(document.materials?.[0]?.emissiveFactor)binary.fill(255,0,3);
    if(animated)[0,1,0,0,0,4,0,0].forEach((value,i)=>binary.writeFloatLE(value,36+i*4));
    const header=Buffer.alloc(20);
    header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+padded.length+binary.length,8);
    header.writeUInt32LE(padded.length,12);header.write('JSON',16);
    const chunk=Buffer.alloc(8);chunk.writeUInt32LE(binary.length);chunk.write('BIN\0',4);
    return Buffer.concat([header,padded,chunk,binary]);
  }
  const doc={
    asset:{version:'2.0'},buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
    scenes:[{nodes:[0]}],nodes:[{mesh:0,translation:[2,3,4],scale:[3,2,1]}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
  };
  assert.equal(detectLibraryFile(glb(doc),'example.glb').kind,'models');
  assert.deepEqual(previewModel(glb(doc),'example.glb').dimensions,[3,4,0]);
  const animated=structuredClone(doc);
  animated.buffers[0].byteLength=68;
  animated.bufferViews.push({buffer:0,byteOffset:36,byteLength:8},{buffer:0,byteOffset:44,byteLength:24});
  animated.accessors.push({bufferView:1,componentType:5126,count:2,type:'SCALAR'},{bufferView:2,componentType:5126,count:2,type:'VEC3'});
  animated.meshes[0].primitives[0].material=0;
  animated.materials=[{pbrMetallicRoughness:{baseColorFactor:[1,0,0,.5]}}];
  animated.animations=[{samplers:[{input:1,output:2}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}];
  const model=previewModel(glb(animated,true),'example.glb');
  assert.deepEqual(model.colors,[[1,0,0,.5]]);
  assert.equal(model.animation.duration,1);
  assert.equal(model.animation.frames.length,12);
  assert.ok(model.animation.frames.at(-1)[0][0][0]>model.animation.frames[0][0][0][0]);
  const painted=structuredClone(doc);
  painted.extensionsRequired=['KHR_materials_unlit'];
  painted.meshes[0].primitives[0].attributes.COLOR_0=1;
  painted.accessors.push({bufferView:0,componentType:5121,normalized:true,count:3,type:'VEC4'});
  painted.meshes[0].primitives[0].material=0;
  painted.materials=[{pbrMetallicRoughness:{metallicFactor:.7,roughnessFactor:.4},
    emissiveFactor:[.1,.2,.3],extensions:{KHR_materials_unlit:{}}}];
  const output=previewModel(glb(painted),'paint.glb');
  assert.deepEqual(output.colors,[[1/3,1/3,1/3,0]]);
  assert.deepEqual(output.surfaces,[{metal:.7,rough:.4,emissive:[.1,.2,.3],unlit:true}]);
  painted.accessors[1].count=2;
  assert.throws(()=>previewModel(glb(painted),'paint.glb'),/unsupported or invalid/);
  doc.buffers[0].uri='https://invalid.example/geometry.bin';
  assert.throws(()=>previewModel(glb(doc),'example.glb'),/unsupported or invalid/);
});

test('SpreadsheetML preserves sparse cells and text decks validate before saving',async()=>{
  const workbook=Buffer.from('<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
    '<Worksheet ss:Name="Plan"><Table><Row ss:Index="2"><Cell ss:Index="3" ss:Formula="=1+2"><Data>3</Data></Cell></Row></Table></Worksheet></Workbook>');
  assert.equal(detectLibraryFile(workbook,'plan.xls').kind,'spreadsheets');
  assert.deepEqual(workbookPreview(workbook,'plan.xls',0),{
    sheets:['Plan'],sheet:0,rows:[[],['','','3']],truncated:false,formulas:{'1,2':'=1+2'},
  });
  const slides=Buffer.from('# First\n---\n# Second\nDetails');
  assert.equal(detectLibraryFile(slides,'demo.slides.md').kind,'presentations');
  assert.deepEqual((await presentationPreview(slides,1,'demo.slides.md')).paragraphs,['Second','Details']);
  assert.equal(acceptsLibraryText('presentations','demo.slides.md',slides),true);
  assert.equal(acceptsLibraryText('presentations','demo.slides.md',Buffer.from('---\n'.repeat(200))),false);
});

test('PowerPoint places text from an inherited template and preserves the slide background', async()=>{
  const slides=zipPackage({
    'ppt/presentation.xml':'<presentation><sldId r:id="a"/><sldSz cx="100" cy="50"/></presentation>',
    'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="a" Target="slides/slide1.xml"/></Relationships>',
    'ppt/slides/slide1.xml':'<sld><spTree><sp><ph type="title"/><p><t>Hello</t></p></sp></spTree></sld>',
    'ppt/slides/_rels/slide1.xml.rels':'<Relationships><Relationship Id="layout" Target="../slideLayouts/layout.xml"/></Relationships>',
    'ppt/slideLayouts/layout.xml':'<layout><bgPr><solidFill><srgbClr val="ddeeff"/></solidFill></bgPr><sp><ph type="title"/><xfrm><off x="10" y="5"/><ext cx="80" cy="20"/></xfrm></sp></layout>'
  });
  const result=await presentationPreview(slides,0);
  assert.equal(result.background,'#ddeeff');
  assert.equal(result.rectangles[0].x,.1);
  assert.equal(result.rectangles[0].text,'Hello');
  assert.equal(result.rectangles[0].bold,true);
});

test('word processor previews preserve paragraphs and ignore links and field instructions',()=>{
  const doc=zipPackage({'word/document.xml':'<w:document><w:body><w:p><w:r><w:t>First</w:t><w:tab/><w:t>line</w:t></w:r></w:p><w:p><w:instrText>hidden</w:instrText><w:t>Second</w:t></w:p></w:body></w:document>'});
  assert.equal(wordPreview(doc,'file.docx'),'First\tline\n\nSecond');
  assert.equal(wordPreview(doc,'file.zip'),undefined);
  const odt=zipPackage({mimetype:'application/vnd.oasis.opendocument.text','content.xml':'<document><body><text><h>Title</h><p>Hello <span>world</span></p></text></body></document>'});
  assert.equal(wordPreview(odt,'file.odt'),'Title\n\nHello world');
  assert.equal(wordPreview(zipPackage({'word/document.xml':'<!DOCTYPE bad><document/>'}),'invalid.docx'),undefined);
});

test('OpenDocument slides use master sizes, frame text, fills and safe embedded images',async()=>{
  const picture=await sharp({create:{width:8,height:8,channels:3,background:'#b22222'}}).png().toBuffer();
  const deck=zipPackage({
    mimetype:'application/vnd.oasis.opendocument.presentation',
    'styles.xml':'<document-styles><page-layout style:name="Page"><page-layout-properties fo:page-width="20cm" fo:page-height="150mm"/></page-layout>'+
      '<master-page style:name="Default" style:page-layout-name="Page"/><style style:name="Heading"><text-properties fo:font-weight="bold" fo:color="#112233"/></style></document-styles>',
    'content.xml':'<document-content><style style:name="Card" style:parent-style-name="Heading"><graphic-properties draw:fill-color="#f0f3ff"/></style>'+
      '<presentation><page draw:master-page-name="Default"><g><frame svg:x="2cm" svg:y="30mm" svg:width="10cm" svg:height="3cm" draw:style-name="Card">'+
      '<text-box><p>North <span>Bay</span></p></text-box></frame></g>'+
      '<frame svg:width="20cm" svg:height="15cm"><image xlink:href="Pictures/photo.png"/></frame>'+
      '<frame svg:width="20cm" svg:height="15cm"><image xlink:href="https://invalid.example/photo.png"/></frame>'+
      '<frame svg:width="20cm" svg:height="15cm"><image xlink:href="Pictures/../photo.png"/></frame>'+
      '<notes><frame svg:width="5in" svg:height="1in"><p>Private note</p></frame></notes></page></presentation></document-content>',
    'Pictures/photo.png':picture,
  });
  const result=await presentationPreview(deck,0,'deck.odp');
  assert.equal(result.aspect,4/3);
  assert.equal(result.rectangles.length,2);
  const [text,image]=result.rectangles;
  assert.deepEqual([text.x,text.y,text.w,text.h],[.1,.2,.5,.2]);
  assert.deepEqual([text.text,text.fill,text.ink,text.bold],['North Bay','#f0f3ff','#112233',true]);
  assert.equal((await sharp(Buffer.from(image.preview,'base64')).metadata()).width,8);
  assert.deepEqual(result.speakerNotes,['Private note']);
  assert.doesNotMatch(JSON.stringify(result),/Pictures|invalid\.example/);
  const imageBytes=await thumbnail(deck,'deck.odp','presentations');
  const pixel=await sharp(imageBytes).extract({left:60,top:60,width:1,height:1}).raw().toBuffer();
  assert.ok(pixel[0]>130&&pixel[1]<70&&pixel[2]<70,'slide thumbnail includes the positioned image');
});

test('PowerPoint nested groups project local coordinates and tables preserve cell sizes and reading order',async()=>{
  const xfrm=(x,y,w,h,extra='')=>'<xfrm><off x="'+x+'" y="'+y+'"/><ext cx="'+w+'" cy="'+h+'"/>'+extra+'</xfrm>';
  const cell=text=>'<tc><txBody><p><t>'+text+'</t></p></txBody></tc>';
  const deck=zipPackage({
    'ppt/presentation.xml':'<presentation><sldId r:id="a"/><sldSz cx="400" cy="200"/></presentation>',
    'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="a" Target="slides/slide1.xml"/></Relationships>',
    'ppt/slides/slide1.xml':'<sld><spTree><grpSp><grpSpPr>'+xfrm(100,50,200,100,'<chOff x="20" y="10"/><chExt cx="100" cy="50"/>')+
      '</grpSpPr><grpSp><sp>'+xfrm(20,10,50,20)+'<p><t>Header</t></p></sp></grpSp></grpSp>'+
      '<graphicFrame>'+xfrm(0,100,400,100)+'<tbl><tblGrid><gridCol w="1"/><gridCol w="3"/></tblGrid><tr h="20">'+cell('First')+cell('Second')+
      '</tr><tr h="80"><tc gridSpan="2"><p><t>Both</t></p><tcPr><solidFill><srgbClr val="00aa66"/></solidFill></tcPr></tc>'+
      '<tc hMerge="1"/></tr></tbl></graphicFrame></spTree></sld>'
  });
  const {rectangles}=await presentationPreview(deck,0,'deck.pptx');
  assert.deepEqual(rectangles.map(r=>r.text),['Header','First','Second','Both']);
  assert.deepEqual(rectangles.map(r=>[r.x,r.y,r.w,r.h]),[
    [.25,.25,.25,.2],[0,.5,.25,.1],[.25,.5,.75,.1],[0,.6,1,.4]
  ]);
  assert.equal(rectangles.at(-1).fill,'#00aa66');
});
