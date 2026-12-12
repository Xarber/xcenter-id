// SPDX-License-Identifier: AGPL-3.0-only
import {posix} from 'node:path';
import {SaxesParser} from 'saxes';
import sharp from 'sharp';
import {readZipDirectory,readZipMember} from './libraries.mjs';

export const officePreviewLimit=32*1024*1024;
const xmlLimit=1024*1024;
const rowLimit=200,columnLimit=40;
const string=node=>node?.text??'';
const children=(node,name)=>node?.children.filter(child=>child.name===name)??[];

function parseXml(bytes){
  if(!bytes||bytes.length>xmlLimit)throw new Error('Document metadata is missing or exceeds the preview limit.');
  const document={children:[],text:''};
  const stack=[document];
  let count=0;
  const parser=new SaxesParser({xmlns:false});
  parser.on('doctype',()=>{throw new Error('Document types are unsupported.');});
  parser.on('opentag',tag=>{
    if(++count>50000||stack.length>48)throw new Error('Document XML exceeds the preview limit.');
    const node={name:tag.name.split(':').at(-1),attributes:tag.attributes,text:'',children:[]};
    stack.at(-1).children.push(node);
    stack.push(node);
  });
  const add=content=>{stack.at(-1).text+=content;};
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

export function workbookPreview(bytes,name,selected){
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

export async function presentationPreview(bytes,selected){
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
  let images=0;
  for(const shape of shapes){
    const bounds=slideLayout(shape,width,height);
    if(!bounds)continue;
    if(shape.name==='sp'){
      const text=slideParagraphs(shape,25).join('\n');
      if(text)rectangles.push({...bounds,text});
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
  return {slide,count:ordered.length,paragraphs:slideParagraphs(document),aspect,rectangles,
    ...(speakerNotes.length?{speakerNotes}:{})};
}
