import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isCompoundFile,openCompoundFile,previewLegacyPresentation,previewLegacyWorkbook} from './legacy-office.mjs';
import {detectLibraryFile} from './libraries.mjs';
import {presentationPreview,workbookPreview} from './office-library.mjs';

// Builds a version 3 compound file whose streams use regular sectors.
function compound(streams){
  const sector=512,end=0xfffffffe,free=0xffffffff;
  const padded=streams.map(([name,data])=>{
    if(data.length<4096)data=Buffer.concat([data,Buffer.alloc(4096-data.length)]);
    return [name,data,Math.ceil(data.length/sector)];
  });
  const fat=Buffer.alloc(sector,0xff);
  fat.writeUInt32LE(0xfffffffd,0);
  fat.writeUInt32LE(end,4);
  const directory=Buffer.alloc(sector);
  const entry=(index,name,type,start,size,child=free)=>{
    const at=index*128;
    directory.write(name,at,'utf16le');
    directory.writeUInt16LE((name.length+1)*2,at+64);
    directory[at+66]=type;
    directory.writeUInt32LE(free,at+68);directory.writeUInt32LE(free,at+72);directory.writeUInt32LE(child,at+76);
    directory.writeUInt32LE(start,at+116);directory.writeUInt32LE(size,at+120);
  };
  entry(0,'Root Entry',5,end,0,1);
  let next=2;
  const body=[];
  padded.forEach(([name,data,count],index)=>{
    entry(index+1,name,2,next,streams[index][1].length<4096?4096:data.length);
    for(let n=0;n<count;n++)fat.writeUInt32LE(n+1<count?next+n+1:end,(next+n)*4);
    body.push(Buffer.concat([data,Buffer.alloc(count*sector-data.length)]));
    next+=count;
  });
  const header=Buffer.alloc(sector);
  Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]).copy(header);
  header.writeUInt16LE(0x3e,24);header.writeUInt16LE(3,26);header.writeUInt16LE(0xfffe,28);
  header.writeUInt16LE(9,30);header.writeUInt16LE(6,32);header.writeUInt32LE(1,44);header.writeUInt32LE(1,48);
  header.writeUInt32LE(4096,56);header.writeUInt32LE(end,60);header.writeUInt32LE(end,68);
  for(let i=0;i<109;i++)header.writeUInt32LE(i?free:0,76+i*4);
  return {bytes:Buffer.concat([header,fat,directory,...body]),fat};
}

const record=(type,data=Buffer.alloc(0))=>{
  const head=Buffer.alloc(4);head.writeUInt16LE(type,0);head.writeUInt16LE(data.length,2);
  return Buffer.concat([head,data]);
};
const u16=value=>{const b=Buffer.alloc(2);b.writeUInt16LE(value);return b;};
const u32=value=>{const b=Buffer.alloc(4);b.writeUInt32LE(value);return b;};
const f64=value=>{const b=Buffer.alloc(8);b.writeDoubleLE(value);return b;};
const cell=(row,column)=>Buffer.concat([u16(row),u16(column),u16(15)]);
const wide=text=>Buffer.concat([u16(text.length),Buffer.from([1]),Buffer.from(text,'utf16le')]);

test('reads worksheets from an Excel 97–2003 workbook',async()=>{
  const bytes=await readFile(new URL('./fixtures/legacy-workbook.xls',import.meta.url));
  assert.equal(isCompoundFile(bytes),true);
  assert.deepEqual(detectLibraryFile(bytes,'Budget.xls'),{kind:'spreadsheets',mime:'application/vnd.ms-excel'});
  assert.deepEqual(workbookPreview(bytes,'Budget.xls',0),{sheets:['Budget','Notes'],sheet:0,truncated:false,
    rows:[['Item','Cost'],['Tea ☕','4.5'],['Cake','12'],['Total','16.5']]});
  assert.deepEqual(previewLegacyWorkbook(bytes,1).rows,[['Second sheet','123456789']]);
  assert.equal(previewLegacyWorkbook(bytes,9).sheet,0);
});

test('reads shared strings across continuations, formulas, errors and RK runs',()=>{
  const sheetName=Buffer.concat([Buffer.from([5,0]),Buffer.from('Plans','latin1')]);
  // The second shared string is split by a CONTINUE record that switches to UTF-16.
  const sst=Buffer.concat([u32(2),u32(2),wide('Plan'),u16(4),Buffer.from([0]),Buffer.from('ab','latin1')]);
  const globals=index=>Buffer.concat([
    record(0x0809,Buffer.alloc(16)),
    record(0x0085,Buffer.concat([u32(index),Buffer.from([0,0]),sheetName])),
    record(0x00fc,sst),record(0x003c,Buffer.concat([Buffer.from([1]),Buffer.from('çd','utf16le')])),
    record(0x000a),
  ]);
  const offset=globals(0).length;
  const rk=value=>((value<<2)|2)>>>0;
  const sheet=Buffer.concat([
    record(0x0809,Buffer.alloc(16)),
    record(0x00fd,Buffer.concat([cell(0,0),u32(0)])),
    record(0x00fd,Buffer.concat([cell(0,1),u32(1)])),
    record(0x0006,Buffer.concat([cell(1,0),Buffer.from([0,0,0,0,0,0,0xff,0xff]),Buffer.alloc(6)])),
    record(0x0207,wide('café')),
    record(0x0006,Buffer.concat([cell(1,1),f64(2.5),Buffer.alloc(6)])),
    record(0x0205,Buffer.concat([cell(2,0),Buffer.from([7,1])])),
    record(0x0205,Buffer.concat([cell(2,1),Buffer.from([1,0])])),
    record(0x00bd,Buffer.concat([u16(3),u16(0),u16(15),u32(rk(7)),u16(15),u32(rk(-3)),u16(1)])),
    record(0x0203,Buffer.concat([cell(4,45),f64(1)])),
    record(0x000a),
  ]);
  const workbook=Buffer.concat([globals(offset),sheet]);
  const {bytes}=compound([['Workbook',workbook]]);
  assert.deepEqual(previewLegacyWorkbook(bytes,0),{sheets:['Plans'],sheet:0,truncated:true,
    rows:[['Plan','abçd'],['café','2.5'],['#DIV/0!','TRUE'],['7','-3']]});
});

test('refuses encrypted, damaged and looping files',()=>{
  const encrypted=compound([['Workbook',Buffer.concat([record(0x0809,Buffer.alloc(16)),record(0x002f,Buffer.alloc(6))])]]);
  assert.throws(()=>previewLegacyWorkbook(encrypted.bytes,0),/Encrypted/);
  const looping=compound([['PowerPoint Document',Buffer.alloc(8)]]);
  looping.bytes.writeUInt32LE(2,512+2*4);
  // A chain that returns to an earlier sector is refused even inside the declared size.
  assert.throws(()=>openCompoundFile(looping.bytes).stream('PowerPoint Document'),/damaged/);
  assert.throws(()=>openCompoundFile(Buffer.alloc(1024)),/not an Office/);
  assert.throws(()=>previewLegacyWorkbook(compound([['Book',Buffer.alloc(8)]]).bytes,0),/Excel 5\.0/);
});

const atom=(type,data,instance=0,version=0)=>{
  const head=Buffer.alloc(8);
  head.writeUInt16LE((instance<<4)|version,0);head.writeUInt16LE(type,2);head.writeUInt32LE(data.length,4);
  return Buffer.concat([head,data]);
};
const container=(type,children,instance=0)=>atom(type,Buffer.concat(children),instance,0x0f);

test('reads slide text from the outline and from slide shapes',async()=>{
  const document=Buffer.concat([u32(9144000),u32(6858000),Buffer.alloc(32)]);
  const slideOne=container(0x03ee,[container(0xf002,[atom(0x0fa0,Buffer.from('Shape text\rRésumé','utf16le'))])]);
  const before=container(0x03e8,[atom(0x03e9,document),container(0x0ff0,[
    atom(0x03f3,Buffer.concat([u32(1),Buffer.alloc(16)])),atom(0x0fa8,Buffer.from('Title one','latin1')),
    atom(0x03f3,Buffer.concat([u32(2),Buffer.alloc(16)])),atom(0x0fa0,Buffer.from('Second ✓\vline','utf16le')),
  ])]);
  const persist=atom(0x1772,Buffer.concat([u32((1<<20)|1),u32(before.length)]));
  const stream=Buffer.concat([before,slideOne,persist]);
  const {bytes}=compound([['PowerPoint Document',stream]]);
  assert.deepEqual(detectLibraryFile(bytes,'Deck.ppt'),{kind:'presentations',mime:'application/vnd.ms-powerpoint'});
  assert.deepEqual(await presentationPreview(bytes,0,'Deck.ppt'),{slide:0,count:2,aspect:4/3,rectangles:[],
    paragraphs:['Title one','Shape text','Résumé']});
  assert.deepEqual(previewLegacyPresentation(bytes,1).paragraphs,['Second ✓','line']);
  assert.throws(()=>previewLegacyPresentation(compound([['PowerPoint Document',atom(0x03e8,Buffer.alloc(4),0,0x0f).subarray(0,10)]]).bytes,0),/damaged|no slides/);
});

// A stored (uncompressed) ZIP, enough for Keynote's package layout.
async function storedZip(files){
  const {crc32}=await import('node:zlib');
  const locals=[],centrals=[];
  let offset=0;
  for(const [name,data] of files){
    const fileName=Buffer.from(name);
    const fields=header=>{
      header.writeUInt16LE(20,header.length===30?4:6);
      const base=header.length===30?8:10;
      header.writeUInt16LE(0,base);header.writeUInt32LE(crc32(data),base+6);
      header.writeUInt32LE(data.length,base+10);header.writeUInt32LE(data.length,base+14);
      header.writeUInt16LE(fileName.length,base+18);
    };
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);fields(local);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);fields(central);
    central.writeUInt32LE(offset,42);
    locals.push(local,fileName,data);centrals.push(central,fileName);
    offset+=30+fileName.length+data.length;
  }
  const directory=Buffer.concat(centrals);
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);
  end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,directory,end]);
}

test('shows the first-slide image saved in Keynote documents',async()=>{
  const {default:sharp}=await import('sharp');
  const jpeg=await sharp({create:{width:320,height:180,channels:3,background:'#3366cc'}}).jpeg().toBuffer();
  const deck=await storedZip([['Index/Document.iwa',Buffer.from('iwa')],['preview.jpg',jpeg]]);
  assert.deepEqual(detectLibraryFile(deck,'Talk.key'),{kind:'presentations',mime:'application/vnd.apple.keynote'});
  assert.equal(detectLibraryFile(deck,'Talk.zip').kind,'zip');
  const preview=await presentationPreview(deck,0,'Talk.key');
  assert.equal(preview.count,1);
  assert.equal(preview.aspect,320/180);
  const image=await sharp(Buffer.from(preview.rectangles[0].preview,'base64')).metadata();
  assert.deepEqual([image.format,image.width,image.height],['png',320,180]);
  const plain=await storedZip([['Index/Document.iwa',Buffer.from('iwa')]]);
  await assert.rejects(presentationPreview(plain,0,'Talk.key'),/no preview image/);
});

test('rejects odd mini-sector settings and reads negative RK values',()=>{
  const odd=compound([['Workbook',Buffer.alloc(8)]]);
  odd.bytes.writeUInt16LE(0,32);
  assert.throws(()=>openCompoundFile(odd.bytes),/damaged/);
  const cutoff=compound([['Workbook',Buffer.alloc(8)]]);
  cutoff.bytes.writeUInt32LE(0xffffffff,56);
  assert.throws(()=>openCompoundFile(cutoff.bytes),/damaged/);
  // -1.5 and -0.25 as RK (IEEE high word) and an integer RK of -7.
  const rk=value=>{const b=Buffer.alloc(8);b.writeDoubleLE(value);return (b.readInt32LE(4)&~3)>>>0;};
  const sheetName=Buffer.concat([Buffer.from([5,0]),Buffer.from('Sheet','latin1')]);
  const bound=offset=>record(0x0085,Buffer.concat([u32(offset),Buffer.from([0,0]),sheetName]));
  const globals=offset=>Buffer.concat([record(0x0809,Buffer.alloc(16)),bound(offset),record(0x000a)]);
  const cells=Buffer.concat([record(0x0809,Buffer.alloc(16)),
    record(0x027e,Buffer.concat([u16(0),u16(0),u16(0),u32(rk(-1.5))])),
    record(0x00bd,Buffer.concat([u16(1),u16(0),u16(0),u32(rk(-0.25)),u16(0),u32((((-7)<<2)|2)>>>0),u16(1)])),
    record(0x00fd,Buffer.alloc(4)),record(0x0207),record(0x000a)]);
  const offset=globals(0).length;
  const stream=Buffer.concat([globals(offset),cells]);
  const {rows}=previewLegacyWorkbook(compound([['Workbook',stream]]).bytes,0);
  assert.deepEqual(rows,[['-1.5'],['-0.25','-7']]);
});

test('BIFF8 applies stored display formats to doubles, formulas and individual RK cells, including the 1904 date system',()=>{
  const globals=index=>Buffer.concat([
    record(0x0809,Buffer.alloc(16)),record(0x0022,u16(1)),
    ...[14,10,164,1].map(code=>record(0x00e0,Buffer.concat([u16(0),u16(code),Buffer.alloc(16)]))),
    record(0x041e,Buffer.concat([u16(164),wide('"EUR "0.00')])),
    record(0x0085,Buffer.concat([u32(index),Buffer.from([0,0,1,0,65])])),
    record(0x000a),
  ]);
  const sheet=Buffer.concat([
    record(0x0809,Buffer.alloc(16)),
    record(0x0203,Buffer.concat([u16(0),u16(0),u16(0),f64(1)])),
    record(0x0006,Buffer.concat([u16(0),u16(1),u16(1),f64(.125),Buffer.alloc(6)])),
    record(0x027e,Buffer.concat([u16(1),u16(0),u16(2),u32((375<<2)|3)])),
    record(0x00bd,Buffer.concat([u16(2),u16(0),u16(1),u32((56<<2)|3),u16(2),u32((75<<2)|3),u16(1)])),
    record(0x0203,Buffer.concat([u16(3),u16(0),u16(230),f64(4.5)])),
    record(0x0204,Buffer.concat([cell(4,0),wide('x'.repeat(2001))])),
    record(0x000a),
  ]);
  const {bytes}=compound([['Workbook',Buffer.concat([globals(globals(0).length),sheet])]]);
  const page=workbookPreview(bytes,'Sheet.xls',0);
  assert.deepEqual(page.rows.slice(0,4),[['1904-01-02','12.50%'],['EUR 3.75'],['56.00%','EUR 0.75'],['4.5']]);
  assert.equal(page.truncated,true);
  assert.equal(page.rows[4][0].length,2000);
});

function legacySlide({unplaced=false,otherOwner=false,libre=false,ambiguous=false}={}){
  const slideReference=(reference,id)=>atom(0x03f3,Buffer.concat([u32(reference),Buffer.alloc(8),u32(id),u32(0)]));
  const rect=(top,left,right,bottom)=>atom(0xf010,Buffer.concat([top,left,right,bottom].map(u16)));
  const header=kind=>atom(0x0f9f,u32(kind));
  const text=value=>atom(0x0fa0,Buffer.from(value,'utf16le'));
  const box=(...records)=>atom(0xf00d,Buffer.concat(records));
  const old=container(0x03e8,[container(0x0ff0,[slideReference(9,330),text('Deleted slide')])]);
  const before=container(0x03e8,[atom(0x03e9,Buffer.concat([u32(8000),u32(4000),Buffer.alloc(32)])),
    container(0x0ff0,[slideReference(1,270),header(0),text('Outline title')]),
    container(0x0ff0,[slideReference(2,310)],2),
  ]);
  const slide=container(0x03ee,[
    atom(0x03ef,Buffer.concat([Buffer.alloc(16),u32(310),Buffer.alloc(4)])),
    container(0xf002,[container(0xf004,[
      rect(400,2000,6000,1200),box(atom(0x0f9e,u32(0))),
    ]),container(0xf004,[
      atom(0xf00a,Buffer.alloc(8),3,2),atom(0xf00b,Buffer.concat([u16(0x0181),u32(0x886633)]),1,3),
      rect(1600,800,4000,3000),box(header(1),text('Hello\rWorld')),
    ]),...(unplaced?[container(0xf004,[box(text('Cannot be lost'))])]:[])]),
  ]);
  const exportedText=()=>container(0xf004,[atom(0xf00a,Buffer.alloc(8),202,2),
    rect(230,220,4700,3200),box(header(4),text('Speaker 2\rü  你好'))]);
  const notes=container(0x03f0,[
    atom(0x03f1,u32(otherOwner?271:270)),
    libre?exportedText():container(0xf004,[box(header(2),text('Speak clearly'))]),
    ...(ambiguous?[exportedText()]:[]),
    container(0xf004,[box(header(4),text('Footer'))]),
  ]);
  const offset=old.length+before.length;
  const persist=atom(0x1772,Buffer.concat([u32((2<<20)|1),u32(offset),u32(offset+slide.length)]));
  return compound([['PowerPoint Document',Buffer.concat([old,before,slide,notes,persist])]]).bytes;
}
test('legacy slides use latest outline order, anchored text, direct RGB, ellipses and associated notes',async()=>{
  const page=await presentationPreview(legacySlide(),0,'deck.ppt');
  assert.equal(page.count,1);
  assert.equal(page.aspect,2);
  assert.deepEqual(page.paragraphs,['Outline title','Hello','World']);
  assert.deepEqual(page.speakerNotes,['Speak clearly']);
  assert.deepEqual(page.rectangles,[
    {x:.25,y:.1,w:.5,h:.2,text:'Outline title',font:.075,bold:true},
    {x:.1,y:.4,w:.4,h:.35,text:'Hello\nWorld',font:.045,bold:false,fill:'#336688',ellipse:true},
  ]);
});
test('unpositioned legacy text keeps a readable fallback and other slides’ notes stay private',()=>{
  const page=previewLegacyPresentation(legacySlide({unplaced:true,otherOwner:true}),0);
  assert.deepEqual(page.rectangles,[]);
  assert.deepEqual(page.paragraphs,['Outline title','Hello','World','Cannot be lost']);
  assert.equal(page.speakerNotes,undefined);
});

test('LibreOffice notes use a single anchored text box belonging to this slide',()=>{
  const read=opts=>previewLegacyPresentation(legacySlide({libre:true,...opts}),0).speakerNotes;
  assert.deepEqual(read({}),['Speaker 2','ü  你好']);
  assert.equal(read({ambiguous:true}),undefined);
  assert.equal(read({otherOwner:true}),undefined);
  assert.deepEqual(read({libre:false,ambiguous:true}),['Speak clearly']);
});
