// SPDX-License-Identifier: AGPL-3.0-only
// Answers the online viewer's read requests from a verified offline copy, so
// the same viewer components render whether or not the device is connected.
// Only previews the account API produced at download time, and text decoded
// from the verified bytes, are used. Nothing here interprets markup.
import type {SavedPreview} from './saved-preview';
import {accountMessage} from './account-locale.ts';
import {hasLibraryTextEditor,isLibraryKind} from './media-library.ts';
import type {DocumentPage} from './library-document';

// `edited`: the text holds an offline edit that has not synced yet.
export type OfflineViewerCopy={name:string;sha256:string;text?:string;edited?:boolean;preview?:SavedPreview;thumbnail?:string};
export const offlineViewerMiss='Download this file while connected to open this view offline.';
export const offlineMiss=()=>new Error(accountMessage('offlineViewerMiss',offlineViewerMiss));

const sheetRows=200,sheetColumns=40;

// A port of the account API's text worksheet and slide previews
// (services/api/office-library.mjs) so offline pages match online ones.
export function delimitedWorkbook(name:string,text:string,separator:string):DocumentPage{
  const rows:string[][]=[];
  let row:string[]=[],value='',quoted=false,closed=false,truncated=false;
  const cell=()=>{if(row.length<sheetColumns)row.push(value);else truncated=true;value='';closed=false;};
  const line=()=>{cell();rows.push(row);row=[];};
  const source=text.replace(/^\ufeff/,'');
  for(let i=0;i<source.length;i++){
    const current=source[i];
    if(quoted){
      if(current==='"'){
        if(source[i+1]==='"'){if(value.length<2000)value+='"';i++;}
        else{quoted=false;closed=true;}
      }else if(value.length<2000)value+=current;
      else truncated=true;
    }else if(current===separator)cell();
    else if(current==='\n'||current==='\r'){
      if(current==='\r'&&source[i+1]==='\n')i++;
      line();
      if(rows.length===sheetRows){truncated||=i+1<source.length;break;}
    }else if(closed)throw new Error('Invalid quoted spreadsheet cell.');
    else if(current==='"'&&!value)quoted=true;
    else if(value.length<2000)value+=current;
    else truncated=true;
  }
  if(quoted)throw new Error('Unterminated quoted spreadsheet cell.');
  if(rows.length<sheetRows&&(value||row.length||closed))line();
  return {sheets:[name],sheet:0,rows,truncated};
}

export function markdownSlide(text:string,page:number):DocumentPage|null{
  const slides=text.split(/^[ \t]*---[ \t]*\r?$/m);
  if(slides.length>200||page<0||page>=slides.length)return null;
  const paragraphs=slides[page].trim().split(/\r?\n/).filter(Boolean).slice(0,100)
    .map(line=>line.replace(/^#{1,6} /,'').slice(0,2000));
  return {slide:page,count:slides.length,paragraphs,aspect:16/9,rectangles:[]};
}

export function offlineViewerAnswer(query:string,copy:OfflineViewerCopy):unknown{
  const params=new URLSearchParams(query);
  const preview=copy.preview;
  if(preview?.type==='music'){
    if(params.has('audioMetadata'))return preview.details;
    if(params.has('lyrics'))return {lyrics:preview.lyrics??null};
  }
  if(params.has('text')){
    if(copy.text===undefined)throw offlineMiss();
    return {content:copy.text,sha256:copy.sha256};
  }
  if(params.has('document')){
    const page=Number(params.get('page')??0);
    if(!Number.isSafeInteger(page)||page<0)throw offlineMiss();
    if(preview?.type==='document'&&preview.pages[page])return preview.pages[page];
    if(copy.text!==undefined){
      if(/\.csv$/i.test(copy.name)&&page===0)return delimitedWorkbook(copy.name,copy.text,',');
      if(/\.tsv$/i.test(copy.name)&&page===0)return delimitedWorkbook(copy.name,copy.text,'\t');
      if(/\.slides\.md$/i.test(copy.name)){
        const slide=markdownSlide(copy.text,page);
        if(slide)return slide;
      }
    }
    throw offlineMiss();
  }
  if(params.has('vector')&&preview?.type==='vector'){
    // The saved rendering shows the old drawing; say so instead of showing it.
    if(copy.edited)throw new Error(accountMessage('offlineVectorPending','This preview updates after your offline edit syncs.'));
    // The download keeps a raster rendering. SVG text is shown through the
    // same raster so offline viewing never renders saved markup.
    return preview.image;
  }
  if(params.has('appInfo')&&preview?.type==='apps')return preview.info;
  if(params.has('zip')&&preview?.type==='zip')return {entries:preview.entries,total:preview.total,...(preview.documentText?{documentText:preview.documentText}:{})};
  if((params.has('thumbnail')||params.has('preview'))&&copy.thumbnail)return {preview:copy.thumbnail};
  throw offlineMiss();
}

// `files/<id>?query` is the only route shape the viewers use for reads.
export function parseViewerRead(path:string){
  const match=/^files\/([a-f0-9-]{36})\?(.+)$/.exec(path);
  return match?{id:match[1],query:match[2]}:null;
}

// The text save the viewers send (`PATCH files/<id>` with text and the
// checksum it started from). Offline, it is queued instead of sent.
export function parseViewerWrite(path:string,data:object|undefined,method:string|undefined){
  const match=/^files\/([a-f0-9-]{36})$/.exec(path);
  if(!match||method!=='PATCH'||!data)return null;
  const {text,baseSha256,...rest}=data as {text?:unknown;baseSha256?:unknown};
  if(typeof text!=='string'||Object.keys(rest).length||baseSha256!==undefined&&typeof baseSha256!=='string')return null;
  return {id:match[1],text,baseSha256:baseSha256 as string|undefined};
}

// Offline text saves follow the account API: only typed libraries with a text
// editor accept them (not ordinary folders or mixed libraries).
export function queuesTextEdits(folderKind:string|null|undefined,name?:string){
  if(!isLibraryKind(folderKind)||folderKind==='library')return false;
  return name===undefined?['notes','code','vector','spreadsheets','presentations'].includes(folderKind):
    hasLibraryTextEditor(folderKind,name);
}
