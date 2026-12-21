import {accountLanguage,accountLocale,accountMessage} from './account-locale.ts';
export const isVideo=(name:string)=>/\.(mp4|m4v|mov|webm)$/i.test(name);
export const isGif=(name:string)=>/\.gif$/i.test(name);
export type LibraryKind='library'|'photos'|'music'|'recordings'|'notes'|'pdfs'|'code'|'zip'|'apps'|'vector'|'spreadsheets'|'presentations'|'models';

export function isLibraryKind(kind?:unknown):kind is LibraryKind{
  return kind==='library'||kind==='photos'||kind==='music'||kind==='recordings'||kind==='notes'||kind==='pdfs'||kind==='code'||kind==='zip'||kind==='apps'||kind==='vector'||kind==='spreadsheets'||kind==='presentations'||kind==='models';
}

export function libraryLabel(kind?:string|null){
  switch(kind){
    case 'photos':return accountMessage('libPhotos','Photo library');
    case 'music':return accountMessage('libMusic','Music library');
    case 'recordings':return accountMessage('libRecordings','Recordings library');
    case 'notes':return accountMessage('libNotes','Notes library');
    case 'pdfs':return accountMessage('libPdfs','PDF library');
    case 'code':return accountMessage('libCode','Code library');
    case 'zip':return accountMessage('libZip','ZIP library');
    case 'apps':return accountMessage('libApps','Apps library');
    case 'vector':return accountMessage('libVector','Vector library');
    case 'spreadsheets':return accountMessage('libSpreadsheets','Spreadsheet library');
    case 'presentations':return accountMessage('libPresentations','Presentation library');
    case 'models':return accountMessage('libModels','3D model library');
    case 'library':return accountMessage('libLibrary','Library');
    default:return accountMessage('libFolder','Folder');
  }
}

/** The library name for use inside a sentence: English lowercases it, German keeps noun capitals, other languages lowercase the first letter. */
export function libraryLabelInline(kind?:string|null){
  const label=libraryLabel(kind);
  const language=accountLanguage(accountLocale());
  if(language==='en')return label.toLowerCase();
  if(language==='de')return label;
  return label.charAt(0).toLocaleLowerCase(language)+label.slice(1);
}

export function libraryAccept(kind?:string|null){
  switch(kind){
    case 'photos':return 'image/*,video/mp4,video/quicktime,video/webm';
    case 'music':return 'audio/mpeg,audio/flac,audio/mp4,audio/aac,audio/ogg,audio/aiff,.mp3,.flac,.m4a,.m4b,.aac,.ogg,.aiff';
    case 'recordings':return 'audio/wav,audio/x-caf,audio/amr,audio/ogg,audio/webm,.wav,.caf,.amr,.opus,.weba';
    case 'notes':return 'text/plain,text/markdown,application/rtf,.txt,.md,.markdown,.rtf,.csv,.tsv,.log,.org';
    case 'pdfs':return 'application/pdf,.pdf';
    case 'zip':return 'application/zip,application/x-zip-compressed,.zip,.docx,.odt';
    case 'apps':return '.exe,.msi,.appimage,.deb,.rpm,.apk,.aab,.ipa,.app,.pkg';
    case 'vector':return '.svg,.svgz,.eps,.dxf';
    case 'spreadsheets':return '.csv,.tsv,.xlsx,.ods,.xls,.xml';
    case 'presentations':return '.pptx,.odp,.ppt,.pps,.key,.slides.md';
    case 'models':return '.stl,.obj,.ply,.glb,.gltf';
    default:return undefined;
  }
}

export function durationLabel(seconds:number){
  const value=Math.max(0,Math.floor(seconds));
  return (value>=3600?Math.floor(value/3600)+':':'')+String(Math.floor(value/60)%60).padStart(value>=3600?2:1,'0')+':'+String(value%60).padStart(2,'0');
}

export function encodeWav(samples:Float32Array,sampleRate=44100){
  const dataBytes=samples.length*2;
  const buffer=new ArrayBuffer(44+dataBytes);
  const view=new DataView(buffer);
  const writeAscii=(offset:number,text:string)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};
  writeAscii(0,'RIFF');
  view.setUint32(4,36+dataBytes,true);
  writeAscii(8,'WAVE');
  writeAscii(12,'fmt ');
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);
  view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  writeAscii(36,'data');
  view.setUint32(40,dataBytes,true);
  let offset=44;
  for(let i=0;i<samples.length;i++){
    const s=Math.max(-1,Math.min(1,samples[i]));
    view.setInt16(offset,s<0?s*0x8000:s*0x7fff,true);
    offset+=2;
  }
  return new Uint8Array(buffer);
}

export type Crop={x:number;y:number;width:number;height:number};
export const entireCrop:Crop={x:0,y:0,width:1,height:1};
export type MediaEdit={kind:'crop';crop:Crop}|{kind:'trim';start:number;end:number;crop:Crop}|{kind:'frame';time:number};

export type VectorPreview={data:string;mime:'image/svg+xml'|'image/png';width:number;height:number};

export type ApplicationPackageInfo={platform:string;format:string;build?:string;architecture?:string;title?:string;version?:string;identifier?:string;description?:string;developer?:string;icon?:string};

export type ZipEntry={name:string;size:number;compressedSize:number;method:string;encrypted:boolean;directory:boolean;modified:string|null};
export type ZipTreeRow={key:string;name:string;path:string;depth:number;directory:boolean;hasChildren:boolean;expanded:boolean;size:number;compressedSize:number;method:string;encrypted:boolean;modified:string|null};

type ZipNode={name:string;path:string;directory:boolean;size:number;compressedSize:number;method:string;encrypted:boolean;modified:string|null;children:Map<string,ZipNode>};

/** Flatten central-directory ZIP entries into an expandable folder tree. */
export function buildZipTree(entries:ZipEntry[],expanded:ReadonlySet<string>):ZipTreeRow[]{
  const root:Map<string,ZipNode>=new Map();
  function folderAt(map:Map<string,ZipNode>,seg:string,path:string){
    let node=map.get('d:'+seg);
    if(!node){
      node={name:seg,path,directory:true,size:0,compressedSize:0,method:'—',encrypted:false,modified:null,children:new Map()};
      map.set('d:'+seg,node);
    }
    return node;
  }
  for(const entry of entries){
    const raw=entry.name.replace(/\/+$/,'');
    const parts=raw.split('/').filter(Boolean);
    if(!parts.length)continue;
    let level=root,acc='';
    for(let i=0;i<parts.length;i++){
      const seg=parts[i];
      acc=acc?acc+'/'+seg:seg;
      const leaf=i===parts.length-1;
      if(!leaf||entry.directory){
        const dir=folderAt(level,seg,acc);
        if(leaf&&entry.directory&&entry.modified&&!dir.modified)dir.modified=entry.modified;
        level=dir.children;
      }else{
        level.set('f:'+seg,{name:seg,path:acc,directory:false,size:entry.size,compressedSize:entry.compressedSize,method:entry.method,encrypted:entry.encrypted,modified:entry.modified,children:new Map()});
      }
    }
  }
  const rows:ZipTreeRow[]=[];
  function walk(map:Map<string,ZipNode>,depth:number){
    const list=[...map.values()].sort((a,b)=>(Number(b.directory)-Number(a.directory))||a.name.localeCompare(b.name));
    for(const node of list){
      const hasChildren=node.children.size>0;
      const isExpanded=node.directory&&expanded.has(node.path);
      rows.push({key:(node.directory?'d:':'f:')+node.path,name:node.name,path:node.path,depth,directory:node.directory,hasChildren,expanded:isExpanded,size:node.size,compressedSize:node.compressedSize,method:node.method,encrypted:node.encrypted,modified:node.modified});
      if(isExpanded&&hasChildren)walk(node.children,depth+1);
    }
  }
  walk(root,0);
  return rows;
}

const clientCodeExt=/\.(?:js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|kts|swift|c|cpp|cc|h|hpp|m|mm|cs|php|sh|bash|zsh|sql|html|css|scss|less|json|yaml|yml|toml|xml|ini|conf|env|lock)$/i;
const clientNoteExt=/\.(?:txt|md|markdown|rtf|csv|tsv|log|org)$/i;

/** Infer library kind from client-side magic bytes and filename for upload eligibility filtering. */
export function detectClientFileKind(bytes:Uint8Array,name:string):LibraryKind|null{
  if(!bytes?.length)return null;
  const ascii=(start:number,end:number)=>String.fromCharCode(...bytes.subarray(start,Math.min(bytes.length,end)));
  const headText=ascii(0,1024);
  if(headText.includes('%PDF-'))return 'pdfs';
  if(bytes.length>=4&&bytes[0]===0x50&&bytes[1]===0x4b&&((bytes[2]===0x03&&bytes[3]===0x04)||(bytes[2]===0x05&&bytes[3]===0x06)||(bytes[2]===0x07&&bytes[3]===0x08)))return 'zip';
  if(bytes.length>=12&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WAVE')return 'recordings';
  if(bytes.length>=4&&ascii(0,4)==='caff')return 'recordings';
  if(bytes.length>=5&&ascii(0,5)==='#!AMR')return 'recordings';
  if(bytes.length>=36&&ascii(0,4)==='OggS'&&headText.includes('OpusHead'))return 'recordings';
  if((bytes[0]===0xff&&bytes[1]===0xd8)||(bytes[0]===0x89&&bytes[1]===0x50)||(ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')||(ascii(0,4)==='GIF8')||/\.(?:mp4|m4v|mov|webm|heic|heif|png|jpe?g|webp|gif|bmp|tiff?)$/i.test(name)){
    return 'photos';
  }
  if(ascii(0,3)==='ID3'||ascii(0,4)==='fLaC'||(ascii(0,4)==='FORM'&&(ascii(8,12)==='AIFF'||ascii(8,12)==='AIFC'))||(ascii(4,8)==='ftyp'&&(ascii(8,12)==='M4A '||ascii(8,12)==='M4B '))||ascii(0,4)==='OggS')return 'music';
  if(clientCodeExt.test(name))return 'code';
  if(clientNoteExt.test(name)||!/\.[A-Za-z0-9]{1,8}$/.test(name))return 'notes';
  return null;
}

/** Whether a folder can receive all incoming shared files. */
export function isFolderEligibleForUpload(folderKind:string|null|undefined,incomingKinds:(LibraryKind|null)[]){
  if(!folderKind)return true;
  if(incomingKinds.some(k=>!k))return false;
  if(folderKind==='library')return new Set(incomingKinds).size===1;
  return incomingKinds.every(k=>k===folderKind);
}

export type CodeTokenType='plain'|'keyword'|'string'|'comment'|'number'|'type';
export type CodeToken={text:string;type:CodeTokenType};

const keywordSets=new Set([
  'async','await','break','case','catch','class','const','continue','default','defer','delete','do','else','enum','export','extends','false','finally','for','from','fun','func','function','go','if','import','in','interface','is','let','match','mut','new','nil','null','package','private','pub','public','return','select','self','static','struct','super','switch','this','throw','true','try','type','typeof','undefined','val','var','void','while','with','yield','def','elif','except','lambda','None','True','False','SELECT','FROM','WHERE','INSERT','INTO','VALUES','UPDATE','DELETE','CREATE','TABLE','JOIN','ORDER','BY','GROUP','LIMIT',
]);

/** Tokenize one line of code into safe syntax-highlighting spans. */
export function highlightCodeLine(line:string,filename:string):CodeToken[]{
  const ext=(filename.split('.').pop()??'').toLowerCase();
  if(!['js','mjs','cjs','ts','tsx','jsx','py','rb','go','rs','java','kt','kts','swift','c','cpp','cc','h','hpp','m','mm','cs','php','sh','bash','zsh','sql','json','css','scss','yaml','yml','toml','html','xml'].includes(ext)){
    return [{text:line,type:'plain'}];
  }
  const tokens:CodeToken[]=[];
  const push=(text:string,type:CodeTokenType)=>{
    if(!text)return;
    const prev=tokens.at(-1);
    if(prev&&prev.type===type)prev.text+=text;
    else tokens.push({text,type});
  };
  let i=0;
  const hashComment=['py','rb','sh','bash','zsh','yaml','yml','toml'].includes(ext);
  while(i<line.length){
    const ch=line[i];
    if(ch==='/'&&line[i+1]==='/'){push(line.slice(i),'comment');break;}
    if(ch==='/'&&line[i+1]==='*'){
      const end=line.indexOf('*/',i+2);
      const stop=end<0?line.length:end+2;
      push(line.slice(i,stop),'comment');i=stop;continue;
    }
    if(hashComment&&ch==='#'){push(line.slice(i),'comment');break;}
    if(ext==='sql'&&ch==='-'&&line[i+1]==='-'){push(line.slice(i),'comment');break;}
    if(ch==='"'||ch==="'"||ch==='`'){
      let j=i+1;
      while(j<line.length&&line[j]!==ch){
        if(line[j]==='\\')j+=2;
        else j++;
      }
      const stop=Math.min(line.length,j+1);
      push(line.slice(i,stop),'string');i=stop;continue;
    }
    if(/[0-9]/.test(ch)&&(i===0||!/[A-Za-z0-9_$]/.test(line[i-1]))){
      const match=/^(?:0x[0-9a-fA-F_]+|[0-9][0-9_]*(?:\.[0-9_]+)?)/.exec(line.slice(i));
      if(match){push(match[0],'number');i+=match[0].length;continue;}
    }
    if(/[A-Za-z_$]/.test(ch)){
      const match=/^[A-Za-z_$][A-Za-z0-9_$]*/.exec(line.slice(i));
      const word=match?.[0]??ch;
      const type=keywordSets.has(word)?'keyword':/^[A-Z][A-Za-z0-9_]*$/.test(word)?'type':'plain';
      push(word,type);i+=word.length;continue;
    }
    push(ch,'plain');i++;
  }
  return tokens.length?tokens:[{text:line,type:'plain'}];
}

export function hasLibraryTextEditor(kind:LibraryKind,name:string){
  return kind==='notes'||kind==='code'||kind==='vector'&&/\.svg(?:\.xml)?$/i.test(name)||
    kind==='spreadsheets'&&/\.(?:csv|tsv)$/i.test(name)||kind==='presentations'&&/\.slides\.md$/i.test(name);
}
