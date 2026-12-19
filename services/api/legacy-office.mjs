// SPDX-License-Identifier: AGPL-3.0-only
// Read-only previews for binary Office 97–2003 files: Excel workbooks
// (.xls, BIFF8) and PowerPoint decks (.ppt). Both are stored in a Compound
// File Binary container. Every structure is bounded and chains are checked
// for loops, so a crafted file cannot make the server loop or allocate
// without limit. Macros, embedded objects and encrypted files are not read.

const signature=Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);
const endOfChain=0xfffffffe,freeSector=0xffffffff;
const maximumStream=32*1024*1024;
const rowLimit=200,columnLimit=40;

export function isCompoundFile(bytes){
  return bytes?.length>=512&&bytes.subarray(0,8).equals(signature);
}

export function openCompoundFile(bytes){
  if(!isCompoundFile(bytes))throw new Error('This is not an Office 97–2003 file.');
  const shift=bytes.readUInt16LE(30);
  if(shift!==9&&shift!==12)throw new Error('Unsupported Office file sector size.');
  const size=1<<shift;
  // The format fixes mini sectors at 64 bytes; other values only make
  // chains longer, so refuse them.
  if(bytes.readUInt16LE(32)!==6)throw new Error('This Office file is damaged.');
  const miniSize=64;
  const sectors=Math.floor((bytes.length-size)/size);
  const sector=index=>{
    if(!Number.isSafeInteger(index)||index<0||index>=sectors)throw new Error('This Office file is damaged.');
    return bytes.subarray(size+index*size,size+(index+1)*size);
  };
  // The FAT sector list: 109 entries in the header, then the DIFAT chain.
  const fatSectors=[];
  for(let i=0;i<109;i++){
    const value=bytes.readUInt32LE(76+i*4);
    if(value!==freeSector)fatSectors.push(value);
  }
  let difat=bytes.readUInt32LE(68);
  for(let hops=0;difat!==endOfChain&&difat!==freeSector;hops++){
    if(hops>sectors)throw new Error('This Office file is damaged.');
    const block=sector(difat);
    for(let i=0;i<size/4-1;i++){
      const value=block.readUInt32LE(i*4);
      if(value!==freeSector)fatSectors.push(value);
    }
    difat=block.readUInt32LE(size-4);
  }
  if(fatSectors.length>sectors)throw new Error('This Office file is damaged.');
  const fat=Buffer.concat(fatSectors.map(sector));
  const next=index=>{
    if(index*4+4>fat.length)throw new Error('This Office file is damaged.');
    return fat.readUInt32LE(index*4);
  };
  // Follow a sector chain, stopping once `needed` bytes are read, so a looping
  // chain can never produce more than the stream's declared size.
  const chain=(start,limit,step,read,needed=maximumStream)=>{
    const parts=[];
    let total=0;
    const visited=new Set();
    for(let index=start,hops=0;index!==endOfChain&&total<needed;index=step(index),hops++){
      if(hops>limit||visited.has(index))throw new Error('This Office file is damaged.');
      visited.add(index);
      const part=read(index);
      parts.push(part);
      total+=part.length;
      if(total>maximumStream)throw new Error('This Office file is too large to preview.');
    }
    return Buffer.concat(parts);
  };
  const directoryData=chain(bytes.readUInt32LE(48),sectors,next,sector);
  const entries=[];
  for(let offset=0;offset+128<=directoryData.length;offset+=128){
    const nameLength=directoryData.readUInt16LE(offset+64);
    const type=directoryData[offset+66];
    if(!type||nameLength<2||nameLength>64)continue;
    entries.push({name:directoryData.subarray(offset,offset+nameLength-2).toString('utf16le'),type,
      start:directoryData.readUInt32LE(offset+116),size:directoryData.readUInt32LE(offset+120)});
  }
  const root=entries.find(entry=>entry.type===5);
  if(!root)throw new Error('This Office file is damaged.');
  if(bytes.readUInt32LE(56)!==4096)throw new Error('This Office file is damaged.');
  const cutoff=4096;
  let mini;
  const miniStream=()=>{
    if(!mini){
      const miniFat=bytes.readUInt32LE(60)===endOfChain?Buffer.alloc(0):chain(bytes.readUInt32LE(60),sectors,next,sector);
      if(root.size>maximumStream)throw new Error('This Office file is too large to preview.');
      const data=chain(root.start,sectors,next,sector,root.size).subarray(0,root.size);
      mini={data,next:index=>{
        if(index*4+4>miniFat.length)throw new Error('This Office file is damaged.');
        return miniFat.readUInt32LE(index*4);
      }};
    }
    return mini;
  };
  return {
    names:()=>entries.filter(entry=>entry.type===2).map(entry=>entry.name),
    stream(name){
      const entry=entries.find(item=>item.type===2&&item.name.toLowerCase()===name.toLowerCase());
      if(!entry)return null;
      if(entry.size>maximumStream)throw new Error('This Office file is too large to preview.');
      if(entry.size<cutoff){
        const {data,next:step}=miniStream();
        const limit=Math.ceil(entry.size/miniSize);
        return chain(entry.start,limit,step,index=>{
          if(index<0||(index+1)*miniSize>data.length)throw new Error('This Office file is damaged.');
          return data.subarray(index*miniSize,(index+1)*miniSize);
        },entry.size).subarray(0,entry.size);
      }
      return chain(entry.start,Math.ceil(entry.size/size),next,sector,entry.size).subarray(0,entry.size);
    },
  };
}

const recordBudget=4_000_000;
function* biffRecords(stream,offset=0){
  for(let count=0;offset+4<=stream.length;count++){
    if(count>recordBudget)throw new Error('This workbook is too large to preview.');
    const type=stream.readUInt16LE(offset),length=stream.readUInt16LE(offset+2);
    if(offset+4+length>stream.length)throw new Error('This workbook is damaged.');
    yield {type,offset,data:stream.subarray(offset+4,offset+4+length)};
    offset+=4+length;
  }
}

// BIFF8 strings may continue across CONTINUE records, and each continuation
// restates whether the following characters are compressed.
class Segments{
  constructor(parts){this.parts=parts;this.part=0;this.at=0;}
  remaining(){return this.part<this.parts.length?this.parts[this.part].length-this.at:0;}
  advance(){
    while(this.part<this.parts.length&&this.at>=this.parts[this.part].length){this.part++;this.at=0;}
    if(this.part>=this.parts.length)throw new Error('This workbook is damaged.');
  }
  bytes(count){
    const out=[];
    while(count>0){
      this.advance();
      const take=Math.min(count,this.remaining());
      out.push(this.parts[this.part].subarray(this.at,this.at+take));
      this.at+=take;count-=take;
    }
    return Buffer.concat(out);
  }
  u8(){return this.bytes(1)[0];}
  u16(){return this.bytes(2).readUInt16LE(0);}
  u32(){return this.bytes(4).readUInt32LE(0);}
  characters(count,wide){
    let text='';
    while(count>0){
      if(this.remaining()===0){
        this.part++;this.at=0;
        if(this.part>=this.parts.length)throw new Error('This workbook is damaged.');
        wide=(this.u8()&1)===1;
      }
      const take=Math.min(count,Math.floor(this.remaining()/(wide?2:1)));
      if(take<=0)throw new Error('This workbook is damaged.');
      const chunk=this.bytes(take*(wide?2:1));
      text+=wide?chunk.toString('utf16le'):chunk.toString('latin1');
      count-=take;
    }
    return text;
  }
  string(lengthBytes=2){
    const count=lengthBytes===2?this.u16():this.u8();
    const flags=this.u8();
    const runs=flags&8?this.u16():0;
    const extended=flags&4?this.u32():0;
    const text=this.characters(count,(flags&1)===1);
    if(runs)this.bytes(runs*4);
    if(extended)this.bytes(extended);
    return text;
  }
}

function rkValue(rk){
  let value;
  if(rk&2)value=(rk>>2);
  else{
    const buffer=Buffer.alloc(8);
    buffer.writeInt32LE(rk&~3,4);
    value=buffer.readDoubleLE(0);
  }
  return rk&1?value/100:value;
}

const number=value=>Number.isFinite(value)?String(Number.parseFloat(value.toPrecision(15))):'';

export function previewLegacyWorkbook(bytes,selected){
  const file=openCompoundFile(bytes);
  const stream=file.stream('Workbook');
  if(!stream)throw new Error(file.stream('Book')?'Excel 5.0 workbooks cannot be previewed.':'This file has no Excel workbook.');
  const sheets=[],strings=[];
  let sst=null;
  const readStrings=()=>{
    const reader=new Segments(sst.parts);
    for(let n=0;n<sst.total;n++){
      try{strings.push(reader.string().slice(0,2000));}catch{break;}
    }
    sst=null;
  };
  for(const {type,data} of biffRecords(stream)){
    if(sst){
      if(type===0x003c){sst.parts.push(data);continue;}
      readStrings();
    }
    if(type===0x002f)throw new Error('Encrypted workbooks cannot be previewed.');
    if(type===0x0085&&data.length>=8){
      // Worksheets only (type 0); hidden sheets are skipped as for XLSX.
      if(data[5]===0&&data[4]===0)sheets.push({offset:data.readUInt32LE(0),name:new Segments([data.subarray(6)]).string(1).slice(0,100)});
    }
    if(type===0x00fc&&data.length>=8)sst={parts:[data.subarray(8)],total:Math.min(data.readUInt32LE(4),1_000_000)};
    if(type===0x000a&&sheets.length)break;
  }
  if(sst)readStrings();
  if(!sheets.length)throw new Error('This workbook has no worksheets.');
  const sheet=Number.isSafeInteger(selected)&&selected>=0&&selected<Math.min(sheets.length,100)?selected:0;
  const start=sheets[sheet].offset;
  if(start+4>stream.length||stream.readUInt16LE(start)!==0x0809)throw new Error('This worksheet is damaged.');
  const rows=[],formulas={};
  let truncated=false;
  const put=(row,column,value)=>{
    if(row>=rowLimit||column>=columnLimit){truncated=true;return;}
    while(rows.length<=row)rows.push([]);
    const cells=rows[row];
    while(cells.length<column)cells.push('');
    cells[column]=String(value).slice(0,2000);
  };
  let pending=null,first=true;
  // Minimum lengths of the cell records read below; shorter ones are skipped.
  const minimum={0x00fd:10,0x0203:14,0x027e:10,0x00bd:12,0x0204:9,0x0205:8,0x0006:14,0x0207:3};
  for(const {type,data} of biffRecords(stream,start)){
    if(first){first=false;continue;}
    if(type===0x000a)break;
    if(!(type in minimum)||data.length<minimum[type])continue;
    const row=type===0x0207?0:data.readUInt16LE(0),column=type===0x0207?0:data.readUInt16LE(2);
    try{switch(type){
      case 0x00fd:put(row,column,strings[data.readUInt32LE(6)]??'');break;
      case 0x0203:put(row,column,number(data.readDoubleLE(6)));break;
      case 0x027e:put(row,column,number(rkValue(data.readInt32LE(6))));break;
      case 0x00bd:{
        const last=data.readUInt16LE(data.length-2);
        for(let c=column,at=4;c<=last&&at+6<=data.length-2;c++,at+=6)put(row,c,number(rkValue(data.readInt32LE(at+2))));
        break;
      }
      case 0x0204:put(row,column,new Segments([data.subarray(6)]).string());break;
      case 0x0205:put(row,column,data[7]?['#NULL!','#DIV/0!','#VALUE!','#REF!','#NAME?','#NUM!','#N/A'][[0,7,15,23,29,36,42].indexOf(data[6])]??'#ERROR':data[6]?'TRUE':'FALSE');break;
      case 0x0006:{
        // Cached results: a number, or a marker followed by a STRING record.
        if(data.length<14)break;
        if(data.readUInt16LE(12)!==0xffff)put(row,column,number(data.readDoubleLE(6)));
        else if(data[6]===0)pending={row,column};
        else if(data[6]===1)put(row,column,data[8]?'TRUE':'FALSE');
        else if(data[6]===2)put(row,column,'#ERROR');
        else put(row,column,'');
        break;
      }
      case 0x0207:
        if(pending){put(pending.row,pending.column,new Segments([data]).string());pending=null;}
        break;
    }}catch{/* A malformed cell is left empty. */}
  }
  return {sheets:sheets.slice(0,100).map(item=>item.name),sheet,rows,truncated};
}

function* pptRecords(data,offset=0,end=data.length,depth=0){
  if(depth>16)throw new Error('This presentation is damaged.');
  while(offset+8<=end){
    const header=data.readUInt16LE(offset),type=data.readUInt16LE(offset+2),length=data.readUInt32LE(offset+4);
    const body=offset+8;
    if(body+length>end)throw new Error('This presentation is damaged.');
    yield {version:header&0x0f,instance:header>>4,type,body,length,depth};
    if((header&0x0f)===0x0f)yield* pptRecords(data,body,body+length,depth+1);
    offset=body+length;
  }
}

function textAtom(stream,record){
  if(record.type===0x0fa0)return stream.subarray(record.body,record.body+record.length).toString('utf16le');
  if(record.type===0x0fa8)return stream.subarray(record.body,record.body+record.length).toString('latin1');
  return null;
}
const lines=text=>text.split(/[\r\v\n]/).map(line=>line.trim()).filter(Boolean);

export function previewLegacyPresentation(bytes,selected){
  const file=openCompoundFile(bytes);
  const stream=file.stream('PowerPoint Document');
  if(!stream)throw new Error('This file has no PowerPoint presentation.');
  if(file.stream('EncryptedSummary'))throw new Error('Encrypted presentations cannot be previewed.');
  let aspect=4/3;
  const slides=[];
  const persist=new Map();
  let inSlides=false,listDepth=-1,current=null,count=0;
  for(const record of pptRecords(stream)){
    if(++count>500_000)throw new Error('This presentation is too large to preview.');
    if(inSlides&&record.depth<=listDepth)inSlides=false;
    if(record.type===0x03e9&&record.length>=8){
      const width=stream.readInt32LE(record.body),height=stream.readInt32LE(record.body+4);
      if(width>0&&height>0)aspect=Math.min(4,Math.max(.5,width/height));
    }
    // Later persist directories (incremental saves) replace earlier offsets.
    if(record.type===0x1772){
      for(let at=record.body,end=record.body+record.length;at+4<=end;){
        const entry=stream.readUInt32LE(at),first=entry&0xfffff,total=entry>>>20;
        at+=4;
        for(let n=0;n<total&&at+4<=end;n++,at+=4)persist.set(first+n,stream.readUInt32LE(at));
      }
    }
    // SlideListWithText (instance 0) lists slides in order with outline text.
    if(record.type===0x0ff0&&record.instance===0){inSlides=true;listDepth=record.depth;continue;}
    if(!inSlides)continue;
    if(record.type===0x03f3&&record.length>=4){
      current={reference:stream.readUInt32LE(record.body),text:[]};
      slides.push(current);
      continue;
    }
    const text=current&&current.text.length<100&&textAtom(stream,record);
    if(text)current.text.push(...lines(text));
  }
  if(!slides.length)throw new Error('This presentation has no slides.');
  const capped=slides.slice(0,200);
  const slide=Number.isSafeInteger(selected)&&selected>=0&&selected<capped.length?selected:0;
  const paragraphs=capped[slide].text.slice(0,100);
  const seen=new Set(paragraphs);
  // Text drawn in shapes is stored in the slide itself rather than the list.
  const offset=persist.get(capped[slide].reference);
  if(offset!==undefined&&offset+8<=stream.length&&stream.readUInt16LE(offset+2)===0x03ee){
    const end=offset+8+stream.readUInt32LE(offset+4);
    if(end>stream.length)throw new Error('This presentation is damaged.');
    for(const record of pptRecords(stream,offset+8,end,1)){
      if(paragraphs.length>=100)break;
      const text=textAtom(stream,record);
      if(text)for(const line of lines(text))if(!seen.has(line)){seen.add(line);paragraphs.push(line);}
    }
  }
  return {slide,count:capped.length,paragraphs:paragraphs.slice(0,100).map(line=>line.slice(0,2000)),aspect,rectangles:[]};
}
