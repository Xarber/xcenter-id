// SPDX-License-Identifier: AGPL-3.0-only
import {mediaType} from './photo-library.mjs';

export const libraryKinds=['photos','music','recordings','notes','pdfs','code'];
const markers=new Map([
  ['library',Buffer.from('xid:library:v1')],
  ['photos',Buffer.from('xid:photos:v1')],
  ['music',Buffer.from('xid:music:v1')],
  ['recordings',Buffer.from('xid:recordings:v1')],
  ['notes',Buffer.from('xid:notes:v1')],
  ['pdfs',Buffer.from('xid:pdfs:v1')],
  ['code',Buffer.from('xid:code:v1')],
]);

export const libraryLabels={
  library:'Library',
  photos:'Photo library',
  music:'Music library',
  recordings:'Recordings library',
  notes:'Notes library',
  pdfs:'PDF library',
  code:'Code library',
};

export const libraryManageScope={
  photos:'manage_photo_libraries',
  music:'manage_music_libraries',
  recordings:'manage_recording_libraries',
  notes:'manage_note_libraries',
  pdfs:'manage_pdf_libraries',
  code:'manage_code_libraries',
};

export const allLibraryManageScopes=Object.values(libraryManageScope);

export const libraryPermissions={
  manage_photo_libraries:['Manage photo libraries','Create, edit, convert and remove photo libraries and edit their media metadata.'],
  manage_music_libraries:['Manage music libraries','Create, edit, convert and remove music libraries in your account or app folders.'],
  manage_recording_libraries:['Manage recording libraries','Create, edit, convert and remove recording libraries in your account or app folders.'],
  manage_note_libraries:['Manage note libraries','Create, edit, convert and remove note libraries in your account or app folders.'],
  manage_pdf_libraries:['Manage PDF libraries','Create, edit, convert and remove PDF libraries in your account or app folders.'],
  manage_code_libraries:['Manage code libraries','Create, edit, convert and remove code libraries in your account or app folders.'],
};

export function isLibraryKind(kind){
  return kind==='library'||libraryKinds.includes(kind);
}

export function libraryMarker(kind){
  return markers.get(kind)??Buffer.alloc(0);
}

export function parseLibraryMarker(bytes){
  if(!bytes?.length)return null;
  for(const [kind,marker] of markers){
    if(bytes.equals(marker))return kind;
  }
  return null;
}

function validUtf8Text(bytes){
  if(!bytes?.length)return false;
  // Trim trailing partial UTF-8 sequence when checking a streamed header slice.
  let limit=Math.min(bytes.length,65536);
  let cut=0;
  while(cut<3&&limit>0&&(bytes[limit-1]&0xc0)===0x80){limit--;cut++;}
  if(limit>0&&(bytes[limit-1]&0xe0)===0xc0||(limit>0&&(bytes[limit-1]&0xf0)===0xe0)||(limit>0&&(bytes[limit-1]&0xf8)===0xf0))limit--;
  const slice=bytes.subarray(0,limit);
  for(let i=0;i<slice.length;i++){
    const b=slice[i];
    if(b===0||(b<32&&b!==9&&b!==10&&b!==12&&b!==13))return false;
  }
  try{
    new TextDecoder('utf-8',{fatal:true}).decode(slice);
    return true;
  }catch{return false;}
}

const codeExtension=/\.(?:[cm]?[jt]sx?|py|rs|swift|go|java|kt|cpp?|hpp?|mm?|css|scss|html?|xml|svg|json|ya?ml|toml|sql|sh|zsh)$/i;
const noteExtension=/\.(?:txt|md|markdown|rtf|csv|tsv|log|org)$/i;

export function detectLibraryFile(bytes,name=''){
  if(!bytes?.length)return null;
  const ascii=(start,end)=>bytes.subarray(start,end).toString('ascii');
  // 1. PDFs (%PDF- in initial header)
  const head=bytes.subarray(0,Math.min(1024,bytes.length));
  if(head.indexOf('%PDF-')!==-1)return {kind:'pdfs',mime:'application/pdf'};
  // 2. Recordings (WAV, CAF, AMR, Ogg Opus, audio-only WebM)
  if(bytes.length>=12&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WAVE')return {kind:'recordings',mime:'audio/wav'};
  if(bytes.length>=4&&ascii(0,4)==='caff')return {kind:'recordings',mime:'audio/x-caf'};
  if(bytes.length>=5&&ascii(0,5)==='#!AMR')return {kind:'recordings',mime:'audio/amr'};
  if(bytes.length>=36&&ascii(0,4)==='OggS'&&bytes.subarray(0,128).indexOf('OpusHead')!==-1){
    return {kind:'recordings',mime:'audio/ogg'};
  }
  if(bytes.length>=4&&bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3){
    const header=bytes.subarray(0,Math.min(1024,bytes.length));
    const hasAudioTrack=header.indexOf('A_OPUS')!==-1||header.indexOf('A_VORBIS')!==-1;
    const hasVideoTrack=header.indexOf('V_VP')!==-1||header.indexOf('V_AV')!==-1||header.indexOf('V_MPEG')!==-1;
    if(/\.(?:weba|opus)$/i.test(name)||(hasAudioTrack&&!hasVideoTrack)){
      return {kind:'recordings',mime:'audio/webm'};
    }
  }
  // 3. Photos & Videos (existing verified magic byte detector)
  const photoOrVideo=mediaType(bytes,name);
  if(photoOrVideo){
    const mime=photoOrVideo==='image'?(
      bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg'
      :bytes[0]===0x89&&bytes[1]===0x50?'image/png'
      :ascii(0,4)==='RIFF'?'image/webp'
      :ascii(4,8)==='ftyp'?'image/heic'
      :ascii(0,2)==='BM'?'image/bmp'
      :'image/tiff'
    ):photoOrVideo;
    return {kind:'photos',mime};
  }
  // 4. Music (ID3/MP3, AAC ADTS, FLAC, AIFF, M4A/M4B, Ogg Vorbis/FLAC)
  if(bytes.length>=3&&ascii(0,3)==='ID3')return {kind:'music',mime:'audio/mpeg'};
  if(bytes.length>=2&&bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0){
    const layer=bytes[1]&0x06;
    if(layer===0x00&&(bytes[1]&0xf6)===0xf0)return {kind:'music',mime:'audio/aac'};
    if(layer!==0x00&&bytes[1]!==0xd8)return {kind:'music',mime:'audio/mpeg'};
  }
  if(bytes.length>=4&&ascii(0,4)==='fLaC')return {kind:'music',mime:'audio/flac'};
  if(bytes.length>=12&&ascii(0,4)==='FORM'&&(ascii(8,12)==='AIFF'||ascii(8,12)==='AIFC'))return {kind:'music',mime:'audio/aiff'};
  if(bytes.length>=12&&ascii(4,8)==='ftyp'&&(ascii(8,12)==='M4A '||ascii(8,12)==='M4B '))return {kind:'music',mime:'audio/mp4'};
  if(bytes.length>=4&&ascii(0,4)==='OggS')return {kind:'music',mime:'audio/ogg'};
  // 5. Verified UTF-8 Notes & Code
  if(validUtf8Text(bytes)){
    if(bytes.length>=5&&ascii(0,5)==='{\\rtf')return {kind:'notes',mime:'application/rtf'};
    if(codeExtension.test(name))return {kind:'code',mime:'text/plain'};
    if(noteExtension.test(name)||!/\.[A-Za-z0-9]{1,8}$/.test(name)){
      const ext=/\.md(?:own)?$/i.test(name)||/\.markdown$/i.test(name);
      return {kind:'notes',mime:ext?'text/markdown':'text/plain'};
    }
  }
  return null;
}

export function folderConversionTarget(entries){
  if(!entries.length)return {kind:'library'};
  let chosen=null;
  for(const entry of entries){
    const detected=entry.detectedKind;
    if(!detected)return {error:'Converting to library is unavailable because some files have an unsupported type.'};
    if(!chosen)chosen=detected;
    else if(chosen!==detected)return {error:'Converting to library is unavailable due to mixed file types.'};
  }
  return {kind:chosen};
}

export function scopeForLibraryOperation(grantedScopes,requiredKind){
  if(!grantedScopes)return true;
  if(requiredKind==='library')return allLibraryManageScopes.some(scope=>grantedScopes.has(scope));
  const scope=libraryManageScope[requiredKind];
  return !!scope&&grantedScopes.has(scope);
}
