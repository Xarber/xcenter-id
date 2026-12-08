export const isVideo=(name:string)=>/\.(mp4|m4v|mov|webm)$/i.test(name);
export const isGif=(name:string)=>/\.gif$/i.test(name);
export type LibraryKind='library'|'photos'|'music'|'recordings'|'notes'|'pdfs'|'code'|'zip';

export function isLibraryKind(kind?:string|null):kind is LibraryKind{
  return kind==='library'||kind==='photos'||kind==='music'||kind==='recordings'||kind==='notes'||kind==='pdfs'||kind==='code'||kind==='zip';
}

export function libraryLabel(kind?:string|null){
  switch(kind){
    case 'photos':return 'Photo library';
    case 'music':return 'Music library';
    case 'recordings':return 'Recordings library';
    case 'notes':return 'Notes library';
    case 'pdfs':return 'PDF library';
    case 'code':return 'Code library';
    case 'zip':return 'ZIP library';
    case 'library':return 'Library';
    default:return 'Folder';
  }
}

export function libraryAccept(kind?:string|null){
  switch(kind){
    case 'photos':return 'image/*,video/mp4,video/quicktime,video/webm';
    case 'music':return 'audio/mpeg,audio/flac,audio/mp4,audio/aac,audio/ogg,audio/aiff,.mp3,.flac,.m4a,.m4b,.aac,.ogg,.aiff';
    case 'recordings':return 'audio/wav,audio/x-caf,audio/amr,audio/ogg,audio/webm,.wav,.caf,.amr,.opus,.weba';
    case 'notes':return 'text/plain,text/markdown,application/rtf,.txt,.md,.markdown,.rtf,.csv,.tsv,.log,.org';
    case 'pdfs':return 'application/pdf,.pdf';
    case 'zip':return 'application/zip,application/x-zip-compressed,.zip';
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
