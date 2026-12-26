// SPDX-License-Identifier: AGPL-3.0-only
// Generate a fresh OpenDocument from a bounded preview. Never parse an uploaded
// ZIP here, preserve macros, fetch linked objects or interpret spreadsheet input.
import {zipSync} from 'fflate';
import {collectPreview,maxPreviewBytes} from './saved-preview.ts';
import type {DocumentPage,Presentation,Workbook} from './library-document';
import type {Source} from './file-transfers';
export type OfficeCopy={type:'spreadsheets';pages:Workbook[]}|{type:'presentations';pages:Presentation[]};
export type SaveOfficeCopy=(source:Source)=>Promise<'queued'|'saved'>;
export type CopyOptions={name:string;save:SaveOfficeCopy};
type Read=(query:string)=>Promise<DocumentPage>;
const utf8=new TextEncoder();
const xmlHeader='<?xml version="1.0" encoding="UTF-8"?>';
const schema='urn:oasis:names:tc:opendocument:xmlns:';
const ns=['office','draw','presentation','style','table','text','svg','fo','manifest'].map(prefix=>{
  const qualifier=prefix==='draw'?'drawing':prefix==='fo'?'xsl-fo-compatible':prefix==='svg'?'svg-compatible':prefix;
  return ' xmlns:'+prefix+'="'+schema+qualifier+':1.0"';
}).join('')+' xmlns:xlink="http://www.w3.org/1999/xlink"';
function escape(value:string){
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;')
    .replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
}
const paragraphs=(value:string)=>value.split(/\r\n?|\n/).map(line=>
  '<text:p>'+escape(line).replaceAll('\t','<text:tab/>').replace(/ {2,}|^ | $/g,v=>'<text:s text:c="'+v.length+'"/>')+'</text:p>').join('');
const color=(value?:string)=>/^#[\da-f]{6}$/i.test(value??'')?value:undefined;
const cm=(n:number)=>Number(n.toFixed(5))+'cm';
const defaultPosition=(y:number,h:number,text:string,font:number)=>({x:.06,w:.88,y,h,text,font});

export async function readOfficeCopy(type:OfficeCopy['type'],name:string,request:Read):Promise<OfficeCopy>{
  const source=await collectPreview(type,name,request);
  if(source?.type!=='document')throw new Error('incomplete');
  if(type==='spreadsheets'){
    const pages=source.pages.filter((page):page is Workbook=>'rows' in page);
    if(pages.length!==source.pages.length||pages.some(p=>p.truncated))throw Error('incomplete');
    return {type,pages:pages.map(page=>({...page,rows:page.rows.length?page.rows:[['']]}))};
  }
  const pages=source.pages.filter((p):p is Presentation=>'paragraphs' in p);
  if(pages.length!==source.pages.length)throw Error('incomplete');
  return {type,pages:pages.map(page=>({...page,rectangles:page.rectangles.length?page.rectangles:[
    {...defaultPosition(.07,.18,page.paragraphs[0]??'',.075),bold:true},
    defaultPosition(.29,.64,page.paragraphs.slice(1).join('\n'),.045),
  ]}))};
}

export function changedPage(copy:OfficeCopy,index:number,page:Workbook|Presentation):OfficeCopy{
  if(!Number.isInteger(index)||!copy.pages[index])throw Error('page');
  if(copy.type==='spreadsheets'&&'rows' in page)return {...copy,pages:copy.pages.map((old,i)=>i===index?page:old)};
  if(copy.type==='presentations'&&'slide' in page)return {...copy,pages:copy.pages.map((old,i)=>i===index?page:old)};
  throw Error('mismatch');
}

export function officeCopyBytes(copy:OfficeCopy):Uint8Array{
  if(!copy.pages.length||copy.pages.length>(copy.type==='presentations'?200:100))throw Error('pages');
  const deck=copy.type==='presentations';
  const kind=deck?'presentation':'spreadsheet';
  const mime='application/vnd.oasis.opendocument.'+kind;
  const entries:Record<string,Uint8Array>={mimetype:utf8.encode(mime)};
  let manifest='<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="'+mime+'"/>';
  let payload=0;
  function add(path:string,media:string,data:Uint8Array){
    payload+=data.byteLength;
    if(payload>maxPreviewBytes||data.byteLength>1024*1024||Object.keys(entries).length>=990)throw Error('size');
    entries[path]=data;
    manifest+='<manifest:file-entry manifest:full-path="'+path+'" manifest:media-type="'+media+'"/>';
  }
  const width=28;
  const height=deck?width/Math.min(4,Math.max(.5,copy.pages[0].aspect||16/9)):15.75;
  let styles='',body='';
  const names=new Set<string>();
  const styleIds=new Map<string,string>();
  function style(family:string,props:string){
    const key=family+props;
    if(!styleIds.has(key)){
      const id='S'+styleIds.size;
      styles+='<style:style style:name="'+id+'" style:family="'+family+'">'+props+'</style:style>';
      styleIds.set(key,id);
    }
    return styleIds.get(key);
  }
  if(copy.type==='spreadsheets'){
    for(const page of copy.pages){
      if(page.truncated||page.rows.length>200)throw Error('truncated');
      const wanted=page.sheets[page.sheet]?.trim()||'Sheet '+(page.sheet+1);
      let label=wanted;
      for(let n=2;names.has(label);n++)label=wanted+' '+n;
      names.add(label);
      body+='<table:table table:name="'+escape(label)+'"><table:table-column table:number-columns-repeated="'+Math.max(1,...page.rows.map(r=>r.length))+'"/>';
      for(const row of page.rows){
        if(row.length>40)throw Error('columns');
        body+='<table:table-row>';
        for(const cell of row.length?row:['']){
          if(cell.length>2000)throw Error('cell');
          body+='<table:table-cell office:value-type="string">'+paragraphs(cell)+'</table:table-cell>';
        }
        body+='</table:table-row>';
        if(body.length>1024*1024)throw Error('size');
      }
      body+='</table:table>';
    }
  }else{
    let image=0;
    for(const [index,page] of copy.pages.entries()){
      if(page.rectangles.length>148||page.speakerNotes&&(
        page.speakerNotes.length>50||page.speakerNotes.some(note=>note.length>2000)))throw Error('page');
      const bg=color(page.background)??'#ffffff';
      const pageStyle=style('drawing-page','<style:drawing-page-properties draw:fill="solid" draw:fill-color="'+bg+'"/>');
      body+='<draw:page draw:name="Slide '+(index+1)+'" draw:master-page-name="Default" draw:style-name="'+pageStyle+'">';
      for(const r of page.rectangles){
        const lines=(r.text??'').split(/\r\n?|\n/);
        if(lines.length>25||lines.some(line=>line.length>2000))throw Error('text');
        if(![r.x,r.y,r.w,r.h].every(n=>Number.isFinite(n)&&Math.abs(n)<=4)||r.w<=0||r.h<=0)throw Error('layout');
        const fill=color(r.fill),ink=color(r.ink)??'#162338';
        const align=r.align==='right'?'end':r.align==='center'?'center':'start';
        const font=Math.min(.35,Math.max(.012,Number(r.font)||.05))*height*72/2.54;
        const id=style('graphic','<style:graphic-properties draw:stroke="none" draw:textarea-vertical-align="middle" '+
          (fill?'draw:fill="solid" draw:fill-color="'+fill+'"':'draw:fill="none"')+'/>'+
          '<style:paragraph-properties fo:text-align="'+align+'"/><style:text-properties fo:color="'+ink+'" fo:font-size="'+font.toFixed(3)+'pt" fo:font-weight="'+(r.bold?'bold':'normal')+'"/>');
        const bounds=' draw:style-name="'+id+'" svg:x="'+cm(r.x*width)+'" svg:y="'+cm(r.y*height)+'" svg:width="'+cm(r.w*width)+'" svg:height="'+cm(r.h*height)+'"';
        if(r.preview){
          if(!/^iVBORw0KGgo[a-zA-Z0-9+/]+={0,2}$/.test(r.preview))throw Error('image');
          const path='Pictures/image'+(++image)+'.png';
          add(path,'image/png',Uint8Array.from(atob(r.preview),c=>c.charCodeAt(0)));
          body+='<draw:frame'+bounds+'><draw:image xlink:href="'+path+'" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>';
        }else if(r.ellipse)body+='<draw:ellipse'+bounds+'>'+paragraphs(r.text??'')+'</draw:ellipse>';
        else body+='<draw:frame'+bounds+'><draw:text-box>'+paragraphs(r.text??'')+'</draw:text-box></draw:frame>';
      }
      if(page.speakerNotes?.length)body+='<presentation:notes><draw:page-thumbnail draw:page-number="'+(index+1)+'" svg:x="1cm" svg:y="1cm" svg:width="18cm" svg:height="10cm" presentation:class="page"/><draw:frame presentation:class="notes" svg:x="1cm" svg:y="12cm" svg:width="18cm" svg:height="15cm"><draw:text-box>'+
        page.speakerNotes.map(paragraphs).join('')+'</draw:text-box></draw:frame></presentation:notes>';
      body+='</draw:page>';
      if(styles.length+body.length>1024*1024)throw Error('size');
    }
    add('styles.xml','text/xml',utf8.encode(xmlHeader+'<office:document-styles'+ns+' office:version="1.3"><office:styles/><office:automatic-styles>'+
      '<style:page-layout style:name="Page"><style:page-layout-properties fo:page-width="'+cm(width)+'" fo:page-height="'+cm(height)+'" style:print-orientation="'+(height>width?'portrait':'landscape')+'"/></style:page-layout></office:automatic-styles>'+
      '<office:master-styles><style:master-page style:name="Default" style:page-layout-name="Page"/></office:master-styles></office:document-styles>'));
  }
  add('content.xml','text/xml',utf8.encode(xmlHeader+'<office:document-content'+ns+' office:version="1.3"><office:automatic-styles>'+styles+
    '</office:automatic-styles><office:body><office:'+kind+'>'+body+'</office:'+kind+'></office:body></office:document-content>'));
  entries['META-INF/manifest.xml']=utf8.encode(xmlHeader+'<manifest:manifest xmlns:manifest="'+schema+'manifest:1.0" manifest:version="1.3">'+manifest+'</manifest:manifest>');
  return zipSync(entries,{level:0});
}

export function officeSource(name:string,bytes:Uint8Array):Source{
  return {name,size:bytes.byteLength,read:async(offset,length)=>{
    let chars='';
    for(let i=offset;i<offset+length;i+=8192)chars+=String.fromCharCode(...bytes.subarray(i,Math.min(i+8192,offset+length)));
    return btoa(chars);
  }};
}

export function uploadOfficeCopy(source:Source,start:(file:Source,done:()=>void,fail:(reason:unknown)=>void)=>void){
  return new Promise<'saved'>((resolve,reject)=>{
    start({...source,dispose:()=>reject(Error('interrupted'))},()=>resolve('saved'),reject);
  });
}
