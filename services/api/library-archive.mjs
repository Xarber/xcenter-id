import {createHash} from 'node:crypto';
import {crc32} from 'node:zlib';
import {fileName} from './file-input.mjs';
import {detectLibraryFile,isLibraryKind,readZipDirectory,readZipMember} from './libraries.mjs';

export const libraryArchiveLimit=32*1024*1024;
export const libraryArchiveEntries=256;
const manifestLimit=256*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const memberName=index=>'files/'+index;

function storeZip(members){
  const blocks=[],directory=[];
  let offset=0;
  for(const [name,bytes] of members){
    const filename=Buffer.from(name);
    const crc=crc32(bytes);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt32LE(crc,14);
    local.writeUInt32LE(bytes.length,18);
    local.writeUInt32LE(bytes.length,22);
    local.writeUInt16LE(filename.length,26);
    const record=Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(0x0314,4);
    record.writeUInt16LE(20,6);
    record.writeUInt32LE(crc,16);
    record.writeUInt32LE(bytes.length,20);
    record.writeUInt32LE(bytes.length,24);
    record.writeUInt16LE(filename.length,28);
    record.writeUInt32LE(0o100644*65536,38);
    record.writeUInt32LE(offset,42);
    offset+=local.length+filename.length+bytes.length;
    blocks.push(local,filename,bytes);
    directory.push(record,filename);
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(members.length,8);
  end.writeUInt16LE(members.length,10);
  end.writeUInt32LE(directory.reduce((sum,entry)=>sum+entry.length,0),12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...blocks,...directory,end]);
}

export function exportLibraryArchive(name,kind,files){
  if(!fileName(name)||!isLibraryKind(kind)||files.length>libraryArchiveEntries)
    throw new Error('Unsupported library archive.');
  const manifest={format:'xcenter-library-v1',name,kind,files:files.map(({name,data,favorite},index)=>({
    path:memberName(index),name,size:data.length,sha256:hash(data),favorite:!!favorite,
  }))};
  const archive=storeZip([['manifest.json',Buffer.from(JSON.stringify(manifest))],...files.map(({data},index)=>[memberName(index),data])]);
  if(archive.length>libraryArchiveLimit)throw new Error('The library archive exceeds 32 MiB.');
  return archive;
}

export function importLibraryArchive(bytes){
  if(bytes.length>libraryArchiveLimit)throw new Error('The library archive exceeds 32 MiB.');
  const {entries}=readZipDirectory(bytes,{includeLocations:true});
  if(!entries||entries.length>libraryArchiveEntries+1||entries.some(entry=>{
    const mode=(entry.externalAttributes>>>16)&0o170000;
    return entry.directory||entry.encrypted||(mode&&mode!==0o100000)||!['stored','deflate'].includes(entry.method)||
      entry.size>0&&(!entry.compressedSize||entry.size>entry.compressedSize*64);
  }))throw new Error('The library archive contains unsupported ZIP entries.');
  if(entries.reduce((sum,entry)=>sum+entry.size,0)>libraryArchiveLimit)
    throw new Error('The library archive exceeds safe expansion limits.');
  const metadata=readZipMember(bytes,entries,'manifest.json',manifestLimit);
  if(!metadata)throw new Error('The archive requires a library manifest.');
  const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(metadata));
  if(manifest?.format!=='xcenter-library-v1'||!isLibraryKind(manifest.kind)||!fileName(manifest.name)||
    !Array.isArray(manifest.files)||manifest.files.length!==entries.length-1||manifest.kind==='library'&&manifest.files.length)
    throw new Error('Invalid library manifest.');
  const files=manifest.files.map((file,index)=>{
    const name=fileName(file?.name);
    if(!name||file.path!==memberName(index)||typeof file.favorite!=='boolean'||!Number.isSafeInteger(file.size)||
      file.size<1||!/^[a-f0-9]{64}$/.test(file.sha256??''))throw new Error('Invalid library file metadata.');
    const data=readZipMember(bytes,entries,file.path,libraryArchiveLimit);
    if(!data||data.length!==file.size||hash(data)!==file.sha256||detectLibraryFile(data,name,manifest.kind)?.kind!==manifest.kind)
      throw new Error('A library file failed validation.');
    return {name,data,favorite:file.favorite};
  });
  return {name:fileName(manifest.name),kind:manifest.kind,files,size:files.reduce((sum,file)=>sum+file.data.length,0)};
}
