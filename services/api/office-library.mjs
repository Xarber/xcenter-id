// SPDX-License-Identifier: AGPL-3.0-only
import {posix} from 'node:path';
import {SaxesParser} from 'saxes';
import sharp from 'sharp';
import {readZipDirectory,readZipMember} from './libraries.mjs';
import {isCompoundFile,previewLegacyPresentation,previewLegacyWorkbook} from './legacy-office.mjs';
import {builtinFormats,formatSpreadsheetNumber} from './number-format.mjs';

export const officePreviewLimit=32*1024*1024;
const xmlLimit=1024*1024;
const rowLimit=200,columnLimit=40;
const string=node=>node?.text??'';
const children=(node,name)=>node?.children.filter(child=>child.name===name)??[];

function parseXml(bytes){
  if(!bytes||bytes.length>xmlLimit)throw new Error('Document metadata is missing or exceeds the preview limit.');
  const document={children:[],text:'',content:[]};
  const stack=[document];
  let count=0;
  const parser=new SaxesParser({xmlns:false});
  parser.on('doctype',()=>{throw new Error('Document types are unsupported.');});
  parser.on('opentag',tag=>{
    if(++count>50000||stack.length>48)throw new Error('Document XML exceeds the preview limit.');
    const node={name:tag.name.split(':').at(-1),attributes:tag.attributes,text:'',children:[],content:[]};
    stack.at(-1).children.push(node);
    stack.at(-1).content.push(node);
    stack.push(node);
  });
  const add=content=>{stack.at(-1).text+=content;stack.at(-1).content.push(content);};
  parser.on('text',add);
  parser.on('cdata',add);
  parser.on('closetag',()=>stack.pop());
  parser.write(new TextDecoder('utf-8',{fatal:true}).decode(bytes)).close();
  return document.children[0];
}

function descendants(node,name){
  const found=[];
  function walk(item){
    if(item.name===name)found.push(item);
    for(const child of item.children)walk(child);
  }
  if(node)walk(node);
  return found;
}

function openOffice(bytes,root){
  if(bytes.length>officePreviewLimit)throw new Error('This document exceeds the 32 MB preview limit.');
  const {entries,error}=readZipDirectory(bytes,{includeLocations:true});
  if(error)throw new Error(error);
  function member(name,limit=xmlLimit){return readZipMember(bytes,entries,name,limit);}
  const relationships=(document)=>{
    const base=posix.join(root,posix.dirname(document));
    const source=posix.join(base,'_rels',posix.basename(document)+'.rels');
    const result=new Map();
    const parts=member(source);
    if(!parts)return result;
    for(const relation of children(parseXml(parts),'Relationship')){
      const {Id,Target,TargetMode}=relation.attributes;
      if(!Id||!Target||TargetMode==='External'||/[:?#\\]/.test(Target))continue;
      const resolved=Target.startsWith('/')?posix.normalize(Target.slice(1)):posix.normalize(posix.join(base,Target));
      if(resolved.startsWith(root+'/')&&/^[\w./-]+$/.test(resolved))result.set(Id,resolved);
    }
    return result;
  };
  return {member,relationships};
}

function indexWithin(index,length){
  if(!Number.isSafeInteger(index)||index<0||index>=length)throw new Error('The requested page is unavailable.');
  return index;
}

function delimiters(text,separator){
  const rows=[];
  let row=[],value='',quoted=false,closed=false,truncated=false;
  function cell(){
    if(row.length<columnLimit)row.push(value);
    else truncated=true;
    value='';
    closed=false;
  }
  function line(){cell();rows.push(row);row=[];}
  text=text.replace(/^\ufeff/,'');
  for(let i=0;i<text.length;i++){
    const current=text[i];
    if(quoted){
      if(current==='"'){
        if(text[i+1]==='"'){if(value.length<2000)value+='"';i++;}
        else{quoted=false;closed=true;}
      }else if(value.length<2000)value+=current;
      else truncated=true;
    }else if(current===separator)cell();
    else if(current==='\n'||current==='\r'){
      if(current==='\r'&&text[i+1]==='\n')i++;
      line();
      if(rows.length===rowLimit){truncated||=i+1<text.length;break;}
    }else if(closed)throw new Error('Invalid quoted spreadsheet cell.');
    else if(current==='"'&&!value)quoted=true;
    else if(value.length<2000)value+=current;
    else truncated=true;
  }
  if(quoted)throw new Error('Unterminated quoted spreadsheet cell.');
  if(rows.length<rowLimit&&(value||row.length||closed))line();
  return {rows,truncated};
}

function columnIndex(reference){
  const label=/^[A-Z]{1,3}(?=[1-9])/.exec(reference??'')?.[0];
  if(!label)return null;
  let index=0;
  for(const char of label)index=index*26+char.charCodeAt(0)-64;
  return index-1;
}

function openDocument(bytes,kind){
  const archive=openOffice(bytes,'');
  const media=archive.member('mimetype',128)?.toString('ascii');
  if(media!==`application/vnd.oasis.opendocument.${kind}`)throw new Error('Invalid OpenDocument package type.');
  return {...archive,document:parseXml(archive.member('content.xml'))};
}

function odfText(node){
  return node.content.map(part=>typeof part==='string'?part:odfText(part)).join('');
}

function repeatCount(value){
  if(value===undefined)return 1;
  if(!/^[1-9][0-9]{0,9}$/.test(value))throw new Error('Invalid OpenDocument repetition.');
  return Number(value);
}

function previewOds(bytes,selected){
  const {document}=openDocument(bytes,'spreadsheet');
  const allSheets=children(descendants(document,'spreadsheet')[0],'table');
  const sheets=allSheets.slice(0,100);
  const sheet=indexWithin(selected,sheets.length);
  const rows=[],formulas={};
  let truncated=allSheets.length>sheets.length;
  for(const node of descendants(sheets[sheet],'table-row')){
    const repeat=repeatCount(node.attributes['table:number-rows-repeated']);
    if(rows.length===rowLimit){truncated=true;break;}
    const cells=[],rowFormulas=[];
    for(const cell of node.children){
      if(!['table-cell','covered-table-cell'].includes(cell.name))continue;
      if(cells.length===columnLimit){truncated=true;break;}
      const attributes=cell.attributes;
      const count=repeatCount(attributes['table:number-columns-repeated']);
      const display=descendants(cell,'p').map(odfText).join('\n')||attributes['office:string-value']||
        attributes['office:value']||attributes['office:date-value']||attributes['office:boolean-value']||'';
      const formula=attributes['table:formula']?.replace(/^[A-Za-z]+:/,'');
      const available=columnLimit-cells.length;
      for(let i=0;i<Math.min(count,available);i++){
        if(formula)rowFormulas[cells.length]=formula.slice(0,2000);
        cells.push(display.slice(0,2000));
      }
      if(count>available||display.length>2000)truncated=true;
    }
    const available=rowLimit-rows.length;
    for(let i=0;i<Math.min(repeat,available);i++){
      rowFormulas.forEach((value,index)=>{formulas[`${rows.length},${index}`]=value;});
      rows.push(cells);
    }
    if(repeat>available)truncated=true;
  }
  return {sheets:sheets.map(item=>(item.attributes['table:name']??'Worksheet').slice(0,100)),sheet,rows,truncated,
    ...(Object.keys(formulas).length?{formulas}:{})};
}

function previewSpreadsheetXml(bytes,selected){
  const book=parseXml(bytes);
  if(book?.name!=='Workbook'||!Object.values(book.attributes).includes('urn:schemas-microsoft-com:office:spreadsheet'))
    throw new Error('Only XML Spreadsheet 2003 workbooks can be previewed in this legacy format.');
  const sheets=children(book,'Worksheet').slice(0,100);
  const sheet=indexWithin(selected,sheets.length);
  const table=children(sheets[sheet],'Table')[0];
  const rows=[],formulas={};
  let truncated=false;
  const index=(attributes,fallback)=>{
    const value=Number(attributes['ss:Index']??attributes.Index??fallback+1)-1;
    return Number.isSafeInteger(value)&&value>=fallback?value:fallback;
  };
  for(const node of children(table,'Row')){
    const rowIndex=index(node.attributes,rows.length);
    if(rowIndex>=rowLimit){truncated=true;break;}
    while(rows.length<rowIndex)rows.push([]);
    const row=[];
    for(const cell of children(node,'Cell')){
      const column=index(cell.attributes,row.length);
      if(column>=columnLimit){truncated=true;break;}
      while(row.length<column)row.push('');
      row.push(string(children(cell,'Data')[0]).slice(0,2000));
      const formula=cell.attributes['ss:Formula']??cell.attributes.Formula;
      if(formula)formulas[`${rowIndex},${column}`]=formula.slice(0,2000);
    }
    rows.push(row);
  }
  return {sheets:sheets.map(item=>(item.attributes['ss:Name']??item.attributes.Name??'Worksheet').slice(0,100)),sheet,
    rows,truncated,...(Object.keys(formulas).length?{formulas}:{})};
}

// Number format code for each cell style index (cellXfs order), when the
// workbook has a readable styles part.
function workbookFormats(member){
  let styles;
  try{styles=parseXml(member('xl/styles.xml'));}catch{return [];}
  const custom=new Map(descendants(children(styles,'numFmts')[0],'numFmt')
    .map(node=>[Number(node.attributes.numFmtId),node.attributes.formatCode]));
  return children(children(styles,'cellXfs')[0],'xf').slice(0,10_000).map(node=>{
    const id=Number(node.attributes.numFmtId??0);
    return custom.get(id)??builtinFormats.get(id);
  });
}

export function workbookPreview(bytes,name,selected){
  if(isCompoundFile(bytes))return previewLegacyWorkbook(bytes,selected);
  if(/\.(?:xls|xml)$/i.test(name))return previewSpreadsheetXml(bytes,selected);
  if(/\.ods$/i.test(name))return previewOds(bytes,selected);
  if(/\.(csv|tsv)$/i.test(name)){
    if(bytes.length>xmlLimit)throw new Error('Text spreadsheet previews are limited to 1 MB.');
    indexWithin(selected,1);
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    return {sheets:[name],sheet:0,...delimiters(text,/\.tsv$/i.test(name)?'\t':',')};
  }
  const {member,relationships}=openOffice(bytes,'xl');
  const workbook=parseXml(member('xl/workbook.xml'));
  const allSheets=descendants(workbook,'sheet').filter(node=>!['hidden','veryHidden'].includes(node.attributes.state));
  const sheets=allSheets.slice(0,100);
  const sheet=indexWithin(selected,sheets.length);
  const rel=relationships('workbook.xml');
  const location=rel.get(sheets[sheet].attributes['r:id']);
  if(!location?.startsWith('xl/worksheets/'))throw new Error('Worksheet data is unavailable.');
  const sheetData=parseXml(member(location));
  const date1904=descendants(workbook,'workbookPr').some(node=>['1','true'].includes(node.attributes.date1904));
  const cellFormats=workbookFormats(member);
  const shared=member('xl/sharedStrings.xml');
  const strings=shared?children(parseXml(shared),'si').map(node=>descendants(node,'t').map(string).join('')):[];
  const formulas={};
  let rows=[],truncated=allSheets.length>sheets.length;
  for(const row of descendants(sheetData,'row')){
    const number=Number(row.attributes.r??rows.length+1);
    if(!Number.isInteger(number)||number<1)continue;
    if(number>rowLimit){truncated=true;continue;}
    const cells=[];
    for(const cell of children(row,'c')){
      const index=columnIndex(cell.attributes.r)??cells.length;
      if(index>=columnLimit){truncated=true;continue;}
      const raw=children(cell,'v')[0]?.text;
      const formula=children(cell,'f')[0]?.text;
      if(formula)formulas[`${number-1},${index}`]='='+formula.slice(0,2000);
      let value;
      if(cell.attributes.t==='s')value=strings[Number(raw)];
      else if(cell.attributes.t==='inlineStr')value=descendants(cell,'t').map(string).join('');
      else if(cell.attributes.t==='b')value=raw==='1'?'TRUE':'FALSE';
      else if(raw!==undefined&&(!cell.attributes.t||cell.attributes.t==='n')&&raw.trim()!==''&&Number.isFinite(Number(raw))){
        const code=cellFormats[Number(cell.attributes.s??0)];
        value=(code&&formatSpreadsheetNumber(Number(raw),code,{date1904}))??raw;
      }
      else value=raw??(formula?'='+formula:'');
      if(value?.length>2000)truncated=true;
      cells[index]=(value??'').slice(0,2000);
    }
    rows[number-1]=Array.from(cells,value=>value??'');
  }
  rows=Array.from(rows,row=>row??[]);
  return {sheets:sheets.map(item=>(item.attributes.name??'Worksheet').slice(0,100)),sheet,rows,truncated,
    ...(Object.keys(formulas).length?{formulas}:{})};
}

function slideLayout(shape,width,height){
  const transform=descendants(shape,'xfrm')[0];
  const offset=children(transform,'off')[0]?.attributes;
  const size=children(transform,'ext')[0]?.attributes;
  const values=[Number(offset?.x)/width,Number(offset?.y)/height,Number(size?.cx)/width,Number(size?.cy)/height];
  if(values.some(value=>!Number.isFinite(value)||Math.abs(value)>4)||values[2]<=0||values[3]<=0)return null;
  const [x,y,w,h]=values;
  return {x,y,w,h};
}

function slideParagraphs(node,limit=100){
  return descendants(node,'p').slice(0,limit)
    .map(item=>descendants(item,'t').map(string).join('').slice(0,2000)).filter(Boolean);
}

function previewOdp(bytes,selected){
  const {document}=openDocument(bytes,'presentation');
  const pages=children(descendants(document,'presentation')[0],'page').slice(0,200);
  const slide=indexWithin(selected,pages.length);
  const page=pages[slide];
  const notes=children(page,'notes')[0];
  const paragraphs=page.children.filter(node=>node!==notes)
    .flatMap(node=>descendants(node,'p')).slice(0,100).map(node=>odfText(node).slice(0,2000)).filter(Boolean);
  const speakerNotes=descendants(notes,'p').slice(0,50).map(node=>odfText(node).slice(0,2000)).filter(Boolean);
  return {slide,count:pages.length,paragraphs,aspect:16/9,rectangles:[],
    ...(speakerNotes.length?{speakerNotes}:{})};
}

function slideColor(fill){
  const hex=children(children(fill,'solidFill')[0],'srgbClr')[0]?.attributes.val;
  return /^[a-f0-9]{6}$/i.test(hex??'')?'#'+hex:undefined;
}

export function previewTextPresentation(bytes,selected){
  if(bytes.length>xmlLimit)throw new Error('Text presentations are limited to 1 MB.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const slides=text.split(/^[ 	]*---[ 	]*\r?$/m);
  if(slides.length>200)throw new Error('Text presentations support up to 200 slides.');
  const slide=indexWithin(selected,slides.length);
  const paragraphs=slides[slide].trim().split(/\r?\n/).filter(Boolean).slice(0,100)
    .map(line=>line.replace(/^#{1,6} /,'').slice(0,2000));
  return {slide,count:slides.length,paragraphs,aspect:16/9,rectangles:[]};
}

// Keynote's slide data is in an undocumented binary format. Each document
// also carries a rendered image of its first slide, which is shown instead.
export async function previewKeynote(bytes,selected){
  const {member}=openOffice(bytes,'');
  indexWithin(selected,1);
  const image=member('preview.jpg',8*1024*1024)??member('preview-web.jpg',8*1024*1024);
  if(!image)throw new Error('This Keynote document has no preview image.');
  const {data,info}=await sharp(image,{limitInputPixels:40_000_000}).rotate()
    .resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).png().toBuffer({resolveWithObject:true});
  const aspect=Math.min(4,Math.max(.5,info.width/info.height));
  return {slide:0,count:1,paragraphs:[],aspect,rectangles:[{x:0,y:0,w:1,h:1,preview:data.toString('base64')}]};
}

export async function presentationPreview(bytes,selected,name=''){
  if(isCompoundFile(bytes))return previewLegacyPresentation(bytes,selected);
  if(/\.key$/i.test(name))return previewKeynote(bytes,selected);
  if(/\.slides\.md$/i.test(name))return previewTextPresentation(bytes,selected);
  if(/\.odp$/i.test(name))return previewOdp(bytes,selected);
  const {member,relationships}=openOffice(bytes,'ppt');
  const presentation=parseXml(member('ppt/presentation.xml'));
  const ordered=descendants(presentation,'sldId').slice(0,200);
  const slide=indexWithin(selected,ordered.length);
  const rel=relationships('presentation.xml');
  const location=rel.get(ordered[slide].attributes['r:id']);
  if(!location?.startsWith('ppt/slides/')||!location.endsWith('.xml'))throw new Error('Slide data is unavailable.');
  const document=parseXml(member(location));
  const size=descendants(presentation,'sldSz')[0]?.attributes;
  const positive=(value,fallback)=>Number.isFinite(Number(value))&&Number(value)>0?Number(value):fallback;
  const width=positive(size?.cx,12192000),height=positive(size?.cy,6858000);
  const aspect=Math.min(4,Math.max(.5,width/height));
  const rectangles=[];
  const shapes=descendants(document,'spTree')[0]?.children.slice(0,100)??[];
  const linked=relationships(location.slice(4));
  // Slide placeholders inherit coordinates from the slide layout and master.
  function inherited(links,folder){
    const path=[...links.values()].find(p=>p.startsWith('ppt/'+folder+'/')&&p.endsWith('.xml'));
    if(!path)return {};
    try{return {doc:parseXml(member(path)),links:relationships(path.slice(4))};}catch{return {};}
  }
  const layout=inherited(linked,'slideLayouts');
  const master=inherited(layout.links??new Map(),'slideMasters');
  const theme=inherited(master.links??new Map(),'theme');
  const palette=new Map();
  for(const entry of descendants(theme.doc,'clrScheme')[0]?.children??[]){
    const attrs=entry.children[0]?.attributes;
    const hex=attrs?.lastClr??attrs?.val;
    if(/^[a-f0-9]{6}$/i.test(hex))palette.set(entry.name,'#'+hex);
  }
  function color(node){
    const token=children(children(node,'solidFill')[0],'schemeClr')[0]?.attributes.val;
    return slideColor(node)??palette.get(({tx1:'dk1',bg1:'lt1',tx2:'dk2',bg2:'lt2'})[token]??token);
  }
  const background=[document,layout.doc,master.doc].map(doc=>color(descendants(doc,'bgPr')[0])).find(Boolean);
  const placeholder=s=>descendants(s,'ph')[0]?.attributes;
  const templates=[layout.doc,master.doc].map(doc=>descendants(doc,'sp').slice(0,100).map(s=>({ph:placeholder(s),bounds:slideLayout(s,width,height)})).filter(s=>s.ph&&s.bounds));
  function boundsFor(shape){
    const explicit=slideLayout(shape,width,height);
    const ph=placeholder(shape);
    if(explicit||!ph)return explicit;
    for(const entries of templates){
      const match=entries.find(x=>(ph.idx??'0')===(x.ph.idx??'0'))??entries.find(x=>x.ph.type===ph.type);
      if(match)return match.bounds;
    }
    const title=/title/i.test(ph.type??'');
    return {x:.06,w:.88,y:title ? .06 : .26,h:title ? .18 : .65};
  }
  let images=0;
  for(const shape of shapes){
    const bounds=boundsFor(shape);
    if(!bounds)continue;
    if(shape.name==='sp'){
      const text=slideParagraphs(shape,25).join('\n');
      const fill=color(children(shape,'spPr')[0]);
      const run=descendants(shape,'rPr')[0]??descendants(shape,'defRPr')[0];
      const ph=placeholder(shape);
      const title=/title/i.test(ph?.type??'');
      const ink=color(run)??(background&&palette.get('dk1'));
      const font=Math.min(.35,Math.max(.012,Number(run?.attributes.sz)*127/height||(title ? .085 : .05)));
      const align=({ctr:'center',r:'right',l:'left'})[descendants(shape,'pPr')[0]?.attributes.algn]??(ph?.type==='ctrTitle'?'center':'left');
      if(text||fill)rectangles.push({...bounds,text,font,align,bold:title||run?.attributes.b==='1',...(fill?{fill}:{}),...(ink?{ink}:{})});
    }else if(shape.name==='pic'&&images<4){
      const blip=descendants(shape,'blip')[0];
      const resource=linked.get(blip?.attributes['r:embed']);
      if(!resource?.startsWith('ppt/media/')||!/\.(png|jpe?g)$/i.test(resource))continue;
      const image=member(resource,1024*1024);
      const png=image?.subarray(0,8).toString('hex')==='89504e470d0a1a0a';
      const jpeg=image?.[0]===0xff&&image?.[1]===0xd8&&image?.[2]===0xff;
      if(!image||(!png&&!jpeg))continue;
      try{
        const safe=await sharp(image,{limitInputPixels:16000000})
          .resize({width:512,height:512,fit:'inside',withoutEnlargement:true}).png().toBuffer();
        rectangles.push({...bounds,preview:safe.toString('base64')});
        images++;
      }catch{continue;}
    }
  }
  let speakerNotes=[];
  const notesPath=[...linked.values()].find(target=>/^ppt\/notesSlides\/notesSlide[0-9]+\.xml$/.test(target));
  if(notesPath){
    try{
      const notes=parseXml(member(notesPath));
      const bodies=descendants(notes,'sp').filter(shape=>descendants(shape,'ph').some(placeholder=>placeholder.attributes.type==='body'));
      speakerNotes=bodies.flatMap(shape=>slideParagraphs(shape,25)).slice(0,50);
    }catch{}
  }
  return {slide,count:ordered.length,...(background?{background}:{}),paragraphs:slideParagraphs(document),aspect,rectangles,
    ...(speakerNotes.length?{speakerNotes}:{})};
}
// Read only the bounded main text part. Never follow package links or render markup.
export function wordPreview(bytes,name){
  if(!/\.(docx|odt)$/i.test(name)||bytes.length>officePreviewLimit)return;
  try{
    const odt=/\.odt$/i.test(name);
    const root=odt?openDocument(bytes,'text').document:parseXml(openOffice(bytes,'word').member('word/document.xml'));
    const body=children(root,'body')[0];
    if(!body)return;
    const paragraphs=[];
    function append(node){
      if(node.name==='p'||odt&&node.name==='h'){
        if(paragraphs.length>=5000)throw Error('Too many paragraphs.');
        paragraphs.push(inline(node));
        return;
      }
      for(const child of node.children)append(child);
    }
    function inline(node){
      if(node.name==='tab')return '\t';
      if(['br','cr','line-break'].includes(node.name))return '\n';
      if(odt&&node.name==='s')return ' ';
      if(!odt&&node.name==='t')return node.text;
      return node.content.map(part=>typeof part==='string'?(odt?part:''):inline(part)).join('');
    }
    append(body);
    if(paragraphs.length)return paragraphs.join('\n\n');
  }catch{/* Other packages retain the directory viewer. */}
}
