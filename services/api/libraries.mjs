// SPDX-License-Identifier: AGPL-3.0-only
import {crc32,inflateRawSync} from 'node:zlib';
import sharp from 'sharp';
import {applicationPackage} from './application-package.mjs';
import {debianPackageDetails,macInstallerDetails,rpmPackageDetails,windowsExecutableDetails} from './installer-metadata.mjs';
import {androidPackageFields,appleBundleFields,bundlePackageFields,appleIconNames,argbHex,icnsPng,normalizeApplePng,readPlist} from './app-metadata.mjs';
import {isModelHeader} from './model-library.mjs';
import {isVectorHeader} from './vector-library.mjs';
import {mediaType} from './photo-library.mjs';
import {isCompoundFile} from './legacy-office.mjs';

export const libraryKinds=['photos','music','recordings','notes','pdfs','code','zip','apps','vector','spreadsheets','presentations','models'];
const markers=new Map([
  ['library',Buffer.from('xid:library:v1')],
  ['photos',Buffer.from('xid:photos:v1')],
  ['music',Buffer.from('xid:music:v1')],
  ['recordings',Buffer.from('xid:recordings:v1')],
  ['notes',Buffer.from('xid:notes:v1')],
  ['pdfs',Buffer.from('xid:pdfs:v1')],
  ['code',Buffer.from('xid:code:v1')],
  ['zip',Buffer.from('xid:zip:v1')],
  ['apps',Buffer.from('xid:apps:v1')],
  ['vector',Buffer.from('xid:vector:v1')],
  ['spreadsheets',Buffer.from('xid:spreadsheets:v1')],
  ['presentations',Buffer.from('xid:presentations:v1')],
  ['models',Buffer.from('xid:models:v1')],
]);

export const libraryLabels={
  library:'Library',
  photos:'Photo library',
  music:'Music library',
  recordings:'Recordings library',
  notes:'Notes library',
  pdfs:'PDF library',
  code:'Code library',
  zip:'ZIP library',
  apps:'Apps library',
  vector:'Vector library',
  spreadsheets:'Spreadsheet library',
  presentations:'Presentation library',
  models:'3D model library',
};

export const libraryManageScope={
  photos:'manage_photo_libraries',
  music:'manage_music_libraries',
  recordings:'manage_recording_libraries',
  notes:'manage_note_libraries',
  pdfs:'manage_pdf_libraries',
  code:'manage_code_libraries',
  zip:'manage_zip_libraries',
  apps:'manage_app_libraries',
  vector:'manage_vector_libraries',
  spreadsheets:'manage_spreadsheet_libraries',
  presentations:'manage_presentation_libraries',
  models:'manage_model_libraries',
};

export const allLibraryManageScopes=Object.values(libraryManageScope);

export const libraryPermissions={
  manage_photo_libraries:['Manage photo libraries','Create, edit, convert and remove photo libraries and edit their media metadata.'],
  manage_music_libraries:['Manage music libraries','Create, edit, convert and remove music libraries in your account or app folders.'],
  manage_recording_libraries:['Manage recording libraries','Create, edit, convert and remove recording libraries in your account or app folders.'],
  manage_note_libraries:['Manage note libraries','Create, edit, convert and remove note libraries in your account or app folders.'],
  manage_pdf_libraries:['Manage PDF libraries','Create, edit, convert and remove PDF libraries in your account or app folders.'],
  manage_code_libraries:['Manage code libraries','Create, edit, convert and remove code libraries in your account or app folders.'],
  manage_zip_libraries:['Manage ZIP libraries','Create, remove and browse ZIP libraries in your account or app folders without expanding archives.'],
  manage_app_libraries:['Manage Apps libraries','Create and manage application package libraries in your account or app folders.'],
  manage_vector_libraries:['Manage vector libraries','Create and manage vector graphics libraries in your account or app folders.'],
  manage_spreadsheet_libraries:['Manage spreadsheet libraries','Create and manage spreadsheet libraries in your account or app folders.'],
  manage_presentation_libraries:['Manage presentation libraries','Create and manage presentation libraries in your account or app folders.'],
  manage_model_libraries:['Manage 3D model libraries','Create and manage 3D model libraries in your account or app folders.'],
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

export function detectLibraryFile(bytes,name='',expectedKind){
  if(!bytes?.length)return null;
  const ascii=(start,end)=>bytes.subarray(start,end).toString('ascii');
  // PDFs (%PDF- in the initial header)
  const head=bytes.subarray(0,Math.min(1024,bytes.length));
  if(head.indexOf('%PDF-')!==-1)return {kind:'pdfs',mime:'application/pdf'};
  if(expectedKind!=='zip'&&applicationPackage(bytes,name))return {kind:'apps',mime:'application/octet-stream'};
  // Office 97–2003 workbooks and decks (Compound File Binary container).
  if(isCompoundFile(bytes)&&/\.xls$/i.test(name))return {kind:'spreadsheets',mime:'application/vnd.ms-excel'};
  if(isCompoundFile(bytes)&&/\.pp[ts]$/i.test(name))return {kind:'presentations',mime:'application/vnd.ms-powerpoint'};
  const zipSignature=ascii(0,4);
  if(zipSignature==='PK\x03\x04'||zipSignature==='PK\x05\x06'||zipSignature==='PK\x07\x08'){
    if(expectedKind!=='zip'&&/\.ods$/i.test(name))return {kind:'spreadsheets',mime:'application/vnd.oasis.opendocument.spreadsheet'};
    if(expectedKind!=='zip'&&/\.odp$/i.test(name))return {kind:'presentations',mime:'application/vnd.oasis.opendocument.presentation'};
    if(expectedKind!=='zip'&&/\.xlsx$/i.test(name))return {kind:'spreadsheets',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
    if(expectedKind!=='zip'&&/\.pptx$/i.test(name))return {kind:'presentations',mime:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
    if(expectedKind!=='zip'&&/\.key$/i.test(name)&&readZipDirectory(bytes).entries?.some(entry=>entry.name==='Index/Document.iwa'))
      return {kind:'presentations',mime:'application/vnd.apple.keynote'};
    return {kind:'zip',mime:'application/zip'};
  }
  if(expectedKind!=='code'&&isVectorHeader(bytes,name))return {kind:'vector',mime:/\.eps$/i.test(name)?'application/postscript':/\.dxf$/i.test(name)?'image/vnd.dxf':'image/svg+xml'};
  if(isModelHeader(bytes,name))return {kind:'models',mime:'application/octet-stream'};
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
    if(/\.slides\.md$/i.test(name))return {kind:'presentations',mime:'text/markdown'};
    if(/\.(?:xls|xml)$/i.test(name)&&/urn:schemas-microsoft-com:office:spreadsheet/.test(bytes.subarray(0,4096).toString('utf8')))
      return {kind:'spreadsheets',mime:'application/xml'};
    if(expectedKind!=='notes'&&/\.(?:csv|tsv)$/i.test(name))return {kind:'spreadsheets',mime:'text/plain'};
    if(bytes.length>=5&&ascii(0,5)==='{\\rtf')return {kind:'notes',mime:'application/rtf'};
    if(codeExtension.test(name))return {kind:'code',mime:'text/plain'};
    if(noteExtension.test(name)||!/\.[A-Za-z0-9]{1,8}$/.test(name)){
      const ext=/\.md(?:own)?$/i.test(name)||/\.markdown$/i.test(name);
      return {kind:'notes',mime:ext?'text/markdown':'text/plain'};
    }
  }
  return null;
}

const zipLimits={maxEntries:5000,maxCentralDirectory:4*1024*1024,maxName:1024};

function zipDate(date,time){
  const year=1980+((date>>9)&0x7f),month=(date>>5)&0x0f,day=date&0x1f;
  if(!month||!day||month>12||day>31)return null;
  const pad=n=>String(n).padStart(2,'0');
  return year+'-'+pad(month)+'-'+pad(day)+'T'+pad((time>>11)&0x1f)+':'+pad((time>>5)&0x3f)+':'+pad((time&0x1f)*2);
}

// Reads only the ZIP central directory. Archive payloads are never expanded,
// so a crafted archive cannot exhaust CPU, memory or disk on the server.
export function readZipDirectory(bytes,{includeLocations=false}={}){
  if(!bytes?.length||bytes.length<22)return {error:'This ZIP archive is too small to inspect.'};
  const floor=Math.max(0,bytes.length-65557);
  let eocd=-1;
  for(let offset=bytes.length-22;offset>=floor;offset--){
    if(bytes.readUInt32LE(offset)===0x06054b50&&offset+22+bytes.readUInt16LE(offset+20)===bytes.length){eocd=offset;break;}
  }
  if(eocd<0)return {error:'This ZIP archive has no readable central directory.'};
  const disk=bytes.readUInt16LE(eocd+4),directoryDisk=bytes.readUInt16LE(eocd+6);
  const diskEntries=bytes.readUInt16LE(eocd+8),total=bytes.readUInt16LE(eocd+10);
  const directorySize=bytes.readUInt32LE(eocd+12),directoryOffset=bytes.readUInt32LE(eocd+16);
  if(disk||directoryDisk||diskEntries!==total)return {error:'Multi-disk ZIP archives are not supported.'};
  if(total===0xffff||directorySize===0xffffffff||directoryOffset===0xffffffff)return {error:'ZIP64 archives are not supported.'};
  if(total>zipLimits.maxEntries)return {error:'This ZIP archive has too many entries to preview.'};
  if(directorySize>zipLimits.maxCentralDirectory)return {error:'This ZIP central directory is too large to preview.'};
  if(directoryOffset+directorySize>eocd)return {error:'This ZIP archive is truncated.'};
  const entries=[];
  let offset=directoryOffset,totalUncompressed=0;
  for(let index=0;index<total;index++){
    if(offset+46>directoryOffset+directorySize||bytes.readUInt32LE(offset)!==0x02014b50)return {error:'This ZIP central directory is malformed.'};
    const flags=bytes.readUInt16LE(offset+8);
    const method=bytes.readUInt16LE(offset+10);
    const time=bytes.readUInt16LE(offset+12),date=bytes.readUInt16LE(offset+14);
    const compressedSize=bytes.readUInt32LE(offset+20),size=bytes.readUInt32LE(offset+24);
    const nameLength=bytes.readUInt16LE(offset+28),extraLength=bytes.readUInt16LE(offset+30),commentLength=bytes.readUInt16LE(offset+32);
    if(!nameLength||nameLength>zipLimits.maxName)return {error:'This ZIP archive contains an invalid entry name.'};
    const next=offset+46+nameLength+extraLength+commentLength;
    if(next>directoryOffset+directorySize)return {error:'This ZIP central directory is malformed.'};
    const name=bytes.subarray(offset+46,offset+46+nameLength).toString('utf8');
    if(/[\u0000-\u001f\u007f\\]/.test(name)||name.startsWith('/')||/^[A-Za-z]:/.test(name)||/(^|\/)\.\.(\/|$)/.test(name)){
      return {error:'This ZIP archive contains an unsafe entry path.'};
    }
    const directory=name.endsWith('/');
    if(!directory){
      totalUncompressed+=size;
      if(totalUncompressed>4*1024*1024*1024||(compressedSize>0&&size/compressedSize>250&&size>10*1024*1024)){
        return {error:'This ZIP archive exceeds safe expansion limits.'};
      }
    }
    entries.push({name,size:directory?0:size,compressedSize:directory?0:compressedSize,
      method:method===0?'stored':method===8?'deflate':'method '+method,
      encrypted:!!(flags&1),directory,modified:zipDate(date,time),
      ...(includeLocations?{offset:bytes.readUInt32LE(offset+42),checksum:bytes.readUInt32LE(offset+16),externalAttributes:bytes.readUInt32LE(offset+38),directoryOffset}:{}),
    });
    offset=next;
  }
  return {entries,total};
}

// Return one bounded, validated archive member without writing an archive to disk.
export function readZipMember(bytes,entries,name,limit){
  const matches=entries.filter(entry=>entry.name===name);
  if(matches.length!==1)return null;
  const [entry]=matches;
  const {offset,directoryOffset}=entry;
  if(entry.directory||entry.encrypted||entry.size>limit||entry.compressedSize>limit||
    !Number.isSafeInteger(offset)||offset<0||offset+30>directoryOffset||
    bytes.readUInt32LE(offset)!==0x04034b50)return null;
  const flags=bytes.readUInt16LE(offset+6);
  const method=bytes.readUInt16LE(offset+8);
  const nameLength=bytes.readUInt16LE(offset+26);
  const start=offset+30+nameLength+bytes.readUInt16LE(offset+28);
  const end=start+entry.compressedSize;
  if(flags&1||end>directoryOffset||!bytes.subarray(offset+30,offset+30+nameLength).equals(Buffer.from(name)))return null;
  try{
    const compressed=bytes.subarray(start,end);
    const data=method===0&&entry.method==='stored'?compressed:
      method===8&&entry.method==='deflate'?inflateRawSync(compressed,{maxOutputLength:Math.max(entry.size,1)}):null;
    return data&&data.length===entry.size&&crc32(data)===entry.checksum?data:null;
  }catch{return null;}
}

export const appPackagePreviewLimit=32*1024*1024;

export async function appPackageDetails(header,name,readArchive,readRange){
  const info=applicationPackage(header,name);
  if(info&&!info.archive)return installerDetails(info,header,readArchive,readRange);
  const archive=readArchive?.();
  if(!archive)return info;
  const {entries}=readZipDirectory(archive,{includeLocations:true});
  if(!entries)return info;
  if(info.platform==='Android'){
    const architectures=new Set(entries.flatMap(entry=>{
      const match=/^(?:base\/)?lib\/(arm64-v8a|armeabi-v7a|x86_64|x86|riscv64)\/[^/]+\.so$/.exec(entry.name);
      return match?[match[1]]:[];
    }));
    const withArchitecture=architectures.size?{...info,architecture:[...architectures].sort().join(', ')}:info;
    // App bundles keep the base module under base/ as aapt2 protocol buffers.
    const bundle=info.format!=='APK';
    const member=(path,limit)=>readZipMember(archive,entries,(bundle?'base/':'')+path,limit);
    const read=bundle?bundlePackageFields:androidPackageFields;
    const android=read(member(bundle?'manifest/AndroidManifest.xml':'AndroidManifest.xml',2*1024*1024),
      member(bundle?'resources.pb':'resources.arsc',24*1024*1024),member);
    if(!android)return withArchitecture;
    const icon=await androidIcon(android.icon,member);
    return {...withArchitecture,...android.fields,...(icon?{icon}:{})};
  }

  const appleBundle=entries.find(entry=>/^(?:Payload\/[^/]+\.app\/|[^/]+\.app\/Contents\/)Info\.plist$/.test(entry.name));
  if(!appleBundle)return info;
  const plist=readPlist(readZipMember(archive,entries,appleBundle.name,256*1024));
  if(!plist)return info;
  const icon=await appleIcon(appleIconNames(plist),appleBundle.name.slice(0,-'Info.plist'.length),entries,archive);
  return {...info,...appleBundleFields(plist),...(icon?{icon}:{})};
}

const installerReaders=new Map([
  ['Portable Executable',windowsExecutableDetails],['Debian package',debianPackageDetails],
  ['RPM package',rpmPackageDetails],['Installer package',macInstallerDetails],
]);

// Installers that are not ZIP archives. RPM headers and the Debian control
// archive sit at the start of the file. Installer resources of Windows programs
// sit in the program image near the start, ahead of any appended payload. A
// macOS package keeps its Distribution file at the end of the heap; it is
// read as a range.
async function installerDetails(info,header,readArchive,readRange){
  const read=installerReaders.get(info.format);
  if(!read)return info;
  // Files over the preview limit are read from their first 8 MB. A file
  // replaced mid-read only loses its details.
  let details;
  try{details=read(readArchive?.()??readRange?.(0,8*1024*1024)??header,readRange);}catch{}
  if(!details)return info;
  let icon;
  try{
    if(details.icon?.png)icon=(await iconPng(details.icon.png)).toString('base64');
    else if(details.icon?.raw){
      const {raw,width,height}=details.icon;
      icon=(await sharp(raw,{raw:{width,height,channels:4}}).resize(128,128,{fit:'inside',withoutEnlargement:true}).png().toBuffer()).toString('base64');
    }
  }catch{}
  return {...info,...(!info.architecture&&details.architecture?{architecture:details.architecture}:{}),...details.fields,...(icon?{icon}:{})};
}

const iconPixels=1024*1024;
const iconPng=image=>sharp(image,{limitInputPixels:iconPixels}).resize(128,128,{fit:'inside',withoutEnlargement:true}).png().toBuffer();

// iOS bundles keep icons beside Info.plist (often Apple-optimized PNGs, with
// @2x/@3x/~ipad suffixes); macOS bundles keep an ICNS file in Resources.
async function appleIcon(names,folder,entries,archive){
  const resources=folder.endsWith('/Contents/')?folder+'Resources/':folder;
  for(const stem of names){
    const base=stem.replace(/\.(?:png|icns)$/i,'');
    const candidates=entries.filter(entry=>{
      if(!entry.name.startsWith(resources)||entry.directory)return false;
      const sibling=entry.name.slice(resources.length);
      return !sibling.includes('/')&&sibling.startsWith(base)&&/^(?:@[23]x)?(?:~ip(?:ad|hone))?\.(?:png|icns)$/i.test(sibling.slice(base.length));
    }).sort((a,b)=>b.size-a.size);
    for(const candidate of candidates){
      const raw=readZipMember(archive,entries,candidate.name,1024*1024);
      const png=/\.icns$/i.test(candidate.name)?icnsPng(raw):normalizeApplePng(raw,iconPixels);
      if(!png)continue;
      try{return (await iconPng(png)).toString('base64');}catch{}
    }
  }
  return undefined;
}

async function androidIcon(icon,member){
  const image=path=>{
    if(!/^res\/[A-Za-z0-9_./-]{1,200}\.(?:png|webp)$/.test(path)||path.includes('..'))return null;
    return member(path,1024*1024);
  };
  try{
    if(icon.bitmap){
      const raw=image(icon.bitmap);
      return raw?(await iconPng(raw)).toString('base64'):undefined;
    }
    if(!icon.foreground)return undefined;
    // Adaptive icons: 108dp layers with the visible 72dp centre, drawn on a 128px tile.
    const size=128,layer=Math.round(size*108/72);
    const fill=async part=>{
      if(part?.color!==undefined)return sharp({create:{width:layer,height:layer,channels:4,background:argbHex(part.color)}}).png().toBuffer();
      const raw=part?.path&&image(part.path);
      return raw?sharp(raw,{limitInputPixels:iconPixels}).resize(layer,layer,{fit:'cover'}).png().toBuffer():null;
    };
    const [background,foreground]=await Promise.all([fill(icon.background),fill(icon.foreground)]);
    if(!foreground)return undefined;
    const offset=-Math.round((layer-size)/2);
    const base=background??await sharp({create:{width:layer,height:layer,channels:4,background:'#ffffff'}}).png().toBuffer();
    const stacked=await sharp(base).composite([{input:foreground}]).png().toBuffer();
    return (await sharp(stacked).extract({left:-offset,top:-offset,width:size,height:size}).png().toBuffer()).toString('base64');
  }catch{return undefined;}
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

export function parseFolderSuffix(rawName,normalize){
  if(!rawName)return {name:rawName,targetKind:null,suffix:null};
  for(const [suffix,targetKind] of [['.library','library'],['.folder','regular']]){
    if(rawName.toLowerCase().endsWith(suffix)){
      return {name:normalize(rawName.slice(0,-suffix.length).trim()),targetKind,suffix};
    }
  }
  return {name:rawName,targetKind:null,suffix:null};
}
