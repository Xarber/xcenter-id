// SPDX-License-Identifier: AGPL-3.0-only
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

const textType=record=>record.type===0x0fa0||record.type===0x0fa8;
function lines(data,{body,length,type}){
  const unicode=type===0x0fa0;
  const value=data.subarray(body,body+Math.min(length,unicode?400_000:200_000)).toString(unicode?'utf16le':'latin1');
  return value.split(/[\r\v\n]/,100).map(line=>line.trim().slice(0,2000)).filter(Boolean);
}

// The OfficeArt client text box is an opaque atom to generic drawing readers.
// In PPT, its contents are records, either inline text or a reference to the
// slide's outline. Don't interpret unrelated binary payloads as text.
function* drawingRecords(stream,offset,end){
  let count=0;
  for(const record of pptRecords(stream,offset,end,1)){
    if(++count>100_000)throw Error('This drawing is too large to preview.');
    yield record;
    if(record.type!==0xf00d||record.version===15)continue;
    for(const child of pptRecords(stream,record.body,record.body+record.length,record.depth+1)){
      if(++count>100_000)throw Error('This drawing is too large to preview.');
      yield child;
    }
  }
}

function anchor(stream,{body,length},width,height){
  // MS-PPT SmallRectStruct stores top, left, right, bottom in master units.
  if(length!==8||width<=0||height<=0)return;
  const y=stream.readInt16LE(body),x=stream.readInt16LE(body+2);
  const w=stream.readInt16LE(body+4)-x,h=stream.readInt16LE(body+6)-y;
  const box={x:x/width,y:y/height,w:w/width,h:h/height};
  if(w>0&&h>0&&Object.values(box).every(n=>Number.isFinite(n)&&Math.abs(n)<=4))return box;
}

function shapeFill(stream,{body,length,instance}){
  // MS-ODRAW OfficeArtFOPT. Only direct solid RGB values are portable.
  if(instance*6>length)return;
  let fill;
  for(let n=0;n<instance;n++){
    const at=body+n*6;
    const id=stream.readUInt16LE(at);
    const value=stream.readUInt32LE(at+2);
    if(id===0x0180&&value!==0)return;
    if(id===0x0181&&value<=0xffffff)fill='#'+stream.subarray(at+2,at+5).toString('hex');
    if(id===0x01bf&&(value&0x100000)&&!(value&0x10))return;
  }
  return fill;
}

function persistDirectory(stream,record,persist){
  const end=record.body+record.length;
  for(let at=record.body;at+4<=end;){
    const entry=stream.readUInt32LE(at),first=entry&0xfffff,total=entry>>>20;
    at+=4;
    if(!total||first+total>0x100000||at+4*total>end)throw Error('Invalid slide directory.');
    for(let n=0;n<total;n++,at+=4)persist.set(first+n,stream.readUInt32LE(at));
  }
}

function container(stream,persist,ref,expected){
  const at=persist.get(ref);
  if(at===undefined||at+8>stream.length||stream.readUInt16LE(at+2)!==expected)return;
  const offset=at+8,end=offset+stream.readUInt32LE(at+4);
  if(end>stream.length)throw Error('This presentation is damaged.');
  return {offset,end};
}

function notesFor(stream,range,slideId){
  // LibreOffice may export the notes as a positioned OfficeArt text box
  // (OtherType) instead of a NotesType placeholder. Only consider that
  // fallback on the matching notes page, never headers, masters or footers.
  const notes=[],boxes=[];
  let matches=false,shape,kind;
  for(const r of drawingRecords(stream,range.offset,range.end)){
    if(r.type===0x03f1&&r.length>=4&&r.depth===1)matches=stream.readUInt32LE(r.body)===slideId;
    if(shape&&r.depth<=shape.depth)shape=kind=undefined;
    if(r.type===0xf004&&r.version===15)shape={depth:r.depth,text:[]};
    if(!shape||!matches)continue;
    if(r.type===0xf00a)shape.textBox=r.instance===202;
    if(r.type===0xf010&&r.length===8)shape.anchored=stream.readInt16LE(r.body+4)>stream.readInt16LE(r.body+2)&&
      stream.readInt16LE(r.body+6)>stream.readInt16LE(r.body);
    if(r.type===0xf011)shape.placeholder=true;
    if(r.type===0xf00d)kind=undefined;
    if(r.type===0x0f9f&&r.length>=4)kind=stream.readUInt32LE(r.body);
    if(!textType(r))continue;
    if(kind===2)notes.push(...lines(stream,r).slice(0,50-notes.length));
    if(kind===4&&shape.textBox&&shape.anchored&&boxes.length<2){
      if(!shape.text.length)boxes.push(shape);
      shape.text.push(...lines(stream,r).slice(0,50-shape.text.length));
    }
    if(notes.length>=50)break;
  }
  return !notes.length&&boxes.length===1&&!boxes[0].placeholder?boxes[0].text:notes;
}

function positionedSlide(stream,range,page,width,height){
  let shape,notesId;
  const rectangles=[];
  const paragraphs=page.text.slice(0,100);
  const seen=new Set(paragraphs);
  const placed=new Set();
  function finish(){
    if(!shape?.box||(!shape.text.length&&!shape.fill)||rectangles.length>=148)return;
    const title=shape.kind===0||shape.kind===6;
    const text=shape.text.slice(0,25);
    for(const line of text)placed.add(line);
    rectangles.push({...shape.box,text:text.join('\n'),font:title?.075:.045,bold:title,
      ...(shape.ellipse?{ellipse:true}:{}),...(shape.fill?{fill:shape.fill}:{})});
  }
  for(const r of drawingRecords(stream,range.offset,range.end)){
    if(shape&&r.depth<=shape.depth){finish();shape=undefined;}
    if(r.type===0x03ef&&r.length>=20)notesId=stream.readUInt32LE(r.body+16);
    if(r.type===0xf004&&r.version===15)shape={depth:r.depth,text:[]};
    if(shape){
      if(r.type===0xf010)shape.box=anchor(stream,r,width,height);
      if(r.type===0xf00a)shape.ellipse=r.instance===3;
      if(r.type===0xf00b)shape.fill=shapeFill(stream,r);
      if(r.type===0x0f9f&&r.length>=4)shape.kind=stream.readUInt32LE(r.body);
      if(r.type===0x0f9e&&r.length>=4){
        const ref=page.outline[stream.readUInt32LE(r.body)];
        if(ref){shape.kind=ref.kind;shape.text=ref.text.slice(0,25);}
      }
    }
    if(!textType(r))continue;
    const content=lines(stream,r);
    if(shape)shape.text.push(...content.slice(0,25-shape.text.length));
    for(const line of content){
      if(paragraphs.length>=100)break;
      if(!seen.has(line)){seen.add(line);paragraphs.push(line);}
    }
  }
  finish();
  // A shape-only layout must never conceal unplaced text (e.g. master
  // placeholders and group-relative coordinates we can't yet resolve).
  return {paragraphs,rectangles:paragraphs.every(line=>placed.has(line))?rectangles:[],notesId};
}

export function readBinarySlide(stream,selected){
  let width=5760,height=4320;
  const slides=[],persist=new Map(),notes=new Map();
  let instance,listDepth=-1,current,group,count=0;
  for(const record of pptRecords(stream)){
    if(++count>500_000)throw Error('This presentation is too large to preview.');
    const {type,body,length,depth}=record;
    if(depth<=listDepth){instance=undefined;current=group=undefined;}
    if(type===0x03e9&&length>=8){
      const w=stream.readInt32LE(body),h=stream.readInt32LE(body+4);
      if(w>0&&h>0&&w/h>=.5&&w/h<=4){width=w;height=h;}
    }
    if(type===0x1772)persistDirectory(stream,record,persist);
    // Incremental saves can append entire document lists. Only the newest
    // slide order is relevant. Never append superseded slide text.
    if(type===0x0ff0&&record.version===15){
      listDepth=depth;
      instance=record.instance;
      current=group=undefined;
      if(instance===0)slides.length=0;
      if(instance===2)notes.clear();
      continue;
    }
    if(type===0x03f3&&length>=4){
      const reference=stream.readUInt32LE(body);
      const id=length>=16?stream.readUInt32LE(body+12):0;
      current=group=undefined;
      if(instance===0&&slides.length<200){
        current={reference,id,text:[],outline:[]};
        slides.push(current);
      }else if(instance===2&&id&&notes.size<10000)notes.set(id,reference);
      continue;
    }
    if(!current||current.text.length>=100)continue;
    if(type===0x0f9f&&length>=4&&current.outline.length<100){
      group={kind:stream.readUInt32LE(body),text:[]};
      current.outline.push(group);
    }
    if(textType(record)){
      const content=lines(stream,record).slice(0,100-current.text.length);
      current.text.push(...content);
      if(group)group.text.push(...content);
    }
  }
  if(!slides.length)throw Error('This presentation has no slides.');
  const slide=Number.isSafeInteger(selected)&&selected>=0&&selected<slides.length?selected:0;
  const page=slides[slide];
  const result={slide,count:slides.length,aspect:width/height,rectangles:[],paragraphs:page.text};
  const source=container(stream,persist,page.reference,0x03ee);
  if(!source)return result;
  const {paragraphs,rectangles,notesId}=positionedSlide(stream,source,page,width,height);
  const note=page.id&&notesId&&container(stream,persist,notes.get(notesId),0x03f0);
  const speakerNotes=note?notesFor(stream,note,page.id):[];
  return {...result,paragraphs,rectangles,...(speakerNotes.length?{speakerNotes}:{})};
}
