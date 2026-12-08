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
