// SPDX-License-Identifier: AGPL-3.0-only
// Name, version, developer, description and icon from installer formats that
// are not ZIP archives: Windows executables (version and icon resources),
// Debian packages (the control file), RPM packages (the header) and macOS
// installer packages (the xar table of contents and Distribution file).
// Everything is parsed as untrusted bytes with fixed limits; nothing is run.
import {gunzipSync,inflateSync} from 'node:zlib';
import * as zlib from 'node:zlib';
import {xzDecompress} from './xz-decode.mjs';

const text=(value,limit=800)=>{
  if(typeof value!=='string')return undefined;
  const clean=value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim();
  return clean?clean.slice(0,limit):undefined;
};
const compact=fields=>Object.fromEntries(Object.entries(fields).filter(([,value])=>value!==undefined));
// "Jane Doe <jane@example.com>" shows as "Jane Doe".
const person=value=>text(typeof value==='string'?value.replace(/\s*<[^>]*>\s*$/,''):value,200);

// ---------------------------------------------------------------- Windows PE

function peResources(bytes){
  if(bytes.length<64||bytes.toString('ascii',0,2)!=='MZ')return null;
  const pe=bytes.readUInt32LE(60);
  if(pe<64||pe+24>bytes.length||bytes.readUInt32LE(pe)!==0x4550)return null;
  const sectionCount=bytes.readUInt16LE(pe+6);
  const optionalSize=bytes.readUInt16LE(pe+20);
  const optional=pe+24;
  if(optional+optionalSize>bytes.length||sectionCount>96)return null;
  const magic=bytes.readUInt16LE(optional);
  const directories=magic===0x10b?optional+96:magic===0x20b?optional+112:-1;
  if(directories<0||directories+24>optional+optionalSize)return null;
  const resourceRva=bytes.readUInt32LE(directories+16);
  const sections=[];
  for(let k=0;k<sectionCount;k++){
    const at=optional+optionalSize+k*40;
    if(at+40>bytes.length)return null;
    sections.push({address:bytes.readUInt32LE(at+12),virtualSize:bytes.readUInt32LE(at+8),
      rawSize:bytes.readUInt32LE(at+16),raw:bytes.readUInt32LE(at+20)});
  }
  const offset=(rva,size=0)=>{
    for(const section of sections){
      const span=Math.max(section.virtualSize,section.rawSize);
      if(rva>=section.address&&rva+size<=section.address+span){
        const at=section.raw+(rva-section.address);
        return at+size<=bytes.length&&rva-section.address+size<=section.rawSize?at:-1;
      }
    }
    return -1;
  };
  const base=offset(resourceRva,16);
  if(!resourceRva||base<0)return null;
  // Each lookup walks the tree afresh, with its own loop guard and entry budget.
  let budget=0,visited=new Set();
  const directory=at=>{
    if(at<0||at+16>bytes.length||visited.has(at)||budget<=0)return [];
    visited.add(at);
    const count=bytes.readUInt16LE(at+12)+bytes.readUInt16LE(at+14);
    const entries=[];
    for(let k=0;k<count&&budget-->0;k++){
      const entry=at+16+k*8;
      if(entry+8>bytes.length)break;
      const name=bytes.readUInt32LE(entry),target=bytes.readUInt32LE(entry+4);
      entries.push({id:name&0x80000000?null:name,directory:!!(target&0x80000000),at:base+(target&0x7fffffff)});
    }
    return entries;
  };
  // The first language of each resource of a type: Map<id, Buffer>.
  return type=>{
    budget=4096;visited=new Set();
    const found=new Map();
    const level1=directory(base).find(entry=>entry.id===type&&entry.directory);
    if(!level1)return found;
    for(const item of directory(level1.at)){
      if(!item.directory)continue;
      const language=directory(item.at).find(entry=>!entry.directory);
      if(!language||language.at+16>bytes.length)continue;
      const size=bytes.readUInt32LE(language.at+4);
      if(size>4*1024*1024)continue;
      const at=offset(bytes.readUInt32LE(language.at),size);
      if(at>=0)found.set(item.id,bytes.subarray(at,at+size));
    }
    return found;
  };
}

// VS_VERSIONINFO is a tree of {length, value length, type, UTF-16 key, value, children}.
function versionNodes(data,start,end,depth,visit){
  let at=start;
  while(at+6<=end&&depth<4){
    const length=data.readUInt16LE(at);
    if(length<6||at+length>end)return;
    const valueLength=data.readUInt16LE(at+2),type=data.readUInt16LE(at+4);
    let keyEnd=at+6;
    while(keyEnd+1<at+length&&data.readUInt16LE(keyEnd)!==0)keyEnd+=2;
    const key=data.toString('utf16le',at+6,keyEnd);
    const value=(keyEnd+2+3)&~3;
    const valueBytes=type===1?valueLength*2:valueLength;
    const children=(value+valueBytes+3)&~3;
    visit({key,depth,value,valueBytes:Math.min(valueBytes,Math.max(0,at+length-value)),type});
    if(children<at+length)versionNodes(data,children,at+length,depth+1,visit);
    at=(at+length+3)&~3;
  }
}

function peVersion(data){
  const strings={};
  let fixed;
  versionNodes(data,0,data.length,0,node=>{
    if(node.depth===0&&node.key==='VS_VERSION_INFO'&&node.valueBytes>=52&&data.readUInt32LE(node.value)===0xfeef04bd){
      const part=at=>data.readUInt32LE(node.value+at);
      const join=(high,low)=>[high>>>16,high&0xffff,low>>>16,low&0xffff].join('.');
      fixed=join(part(16),part(20))==='0.0.0.0'?join(part(8),part(12)):join(part(16),part(20));
    }
    // StringFileInfo > table (for example 040904b0) > named strings; the first table wins.
    if(node.depth===3&&node.type===1&&strings[node.key]===undefined){
      strings[node.key]=data.toString('utf16le',node.value,node.value+node.valueBytes).replace(/\u0000+$/,'');
    }
  });
  const title=text(strings.ProductName,200)??text(strings.FileDescription,200);
  const description=text(strings.FileDescription);
  return compact({
    title,
    version:text(strings.ProductVersion,100)??text(strings.FileVersion,100)??fixed,
    developer:text(strings.CompanyName,200),
    description:description!==title?description:undefined,
  });
}

// An icon resource is a PNG or a BMP "DIB" (XOR colour bitmap plus a 1-bit AND mask).
function iconImage(data){
  if(data.length>8&&data.readUInt32BE(0)===0x89504e47)return {png:data};
  if(data.length<40||data.readUInt32LE(0)<40)return null;
  const width=data.readInt32LE(4),height=Math.floor(data.readInt32LE(8)/2);
  const bits=data.readUInt16LE(14),compression=data.readUInt32LE(16);
  if(width<1||width>256||height<1||height>256||compression!==0||![1,4,8,24,32].includes(bits))return null;
  const paletteSize=bits<=8?(data.readUInt32LE(32)||1<<bits):0;
  const palette=data.readUInt32LE(0);
  const pixels=palette+paletteSize*4;
  const stride=((width*bits+31)>>>5)*4,maskStride=((width+31)>>>5)*4;
  const mask=pixels+stride*height;
  if(mask>data.length)return null;
  const hasMask=mask+maskStride*height<=data.length;
  const raw=Buffer.alloc(width*height*4);
  let alpha=false;
  for(let y=0;y<height;y++){
    const row=pixels+(height-1-y)*stride,maskRow=mask+(height-1-y)*maskStride;
    for(let x=0;x<width;x++){
      const out=(y*width+x)*4;
      let b,g,r,a=255;
      if(bits===32){b=data[row+x*4];g=data[row+x*4+1];r=data[row+x*4+2];a=data[row+x*4+3];if(a)alpha=true;}
      else if(bits===24){b=data[row+x*3];g=data[row+x*3+1];r=data[row+x*3+2];}
      else{
        const index=bits===8?data[row+x]:bits===4?(data[row+(x>>>1)]>>>(x&1?0:4))&15:(data[row+(x>>>3)]>>>(7-(x&7)))&1;
        if(index>=paletteSize)return null;
        b=data[palette+index*4];g=data[palette+index*4+1];r=data[palette+index*4+2];
      }
      raw[out]=r;raw[out+1]=g;raw[out+2]=b;raw[out+3]=a;
    }
  }
  // Without real alpha the AND mask says which pixels are transparent.
  if(!alpha&&hasMask){
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const transparent=(data[mask+(height-1-y)*maskStride+(x>>>3)]>>>(7-(x&7)))&1;
      raw[(y*width+x)*4+3]=transparent?0:255;
    }
  }else if(bits===32&&!alpha)for(let k=3;k<raw.length;k+=4)raw[k]=255;
  return {raw,width,height};
}

function peIcon(resources){
  const icons=resources(3);
  let attempts=16;
  for(const group of resources(14).values()){
    if(attempts<=0)break;
    if(group.length<6||group.readUInt16LE(2)!==1)continue;
    const count=Math.min(group.readUInt16LE(4),64);
    const entries=[];
    for(let k=0;k<count&&6+k*14+14<=group.length;k++){
      const at=6+k*14;
      entries.push({size:group[at]||256,bits:group.readUInt16LE(at+6),id:group.readUInt16LE(at+12)});
    }
    entries.sort((a,b)=>b.size-a.size||b.bits-a.bits);
    // At most 16 decodes in total, however many groups a file declares.
    for(const entry of entries){
      const data=icons.get(entry.id);
      if(data&&attempts--<=0)break;
      const image=data&&iconImage(data);
      if(image)return image;
    }
  }
  return undefined;
}

export function windowsExecutableDetails(bytes){
  try{
    const resources=peResources(bytes);
    if(!resources)return null;
    const version=resources(16).values().next().value;
    const fields=version?peVersion(version):{};
    const icon=peIcon(resources);
    return {fields,...(icon?{icon}:{})};
  }catch{return null;}
}

// ------------------------------------------------------------ Debian (.deb)

function tarFile(tar,wanted){
  for(let at=0;at+512<=tar.length;){
    const header=tar.subarray(at,at+512);
    if(header.every(byte=>byte===0))return null;
    const field=(start,end)=>header.toString('latin1',start,end).replace(/\0.*$/s,'');
    const prefix=field(345,500),name=(prefix?prefix+'/':'')+field(0,100);
    const size=parseInt(field(124,136).trim()||'0',8);
    if(!Number.isSafeInteger(size)||size<0)return null;
    const type=header[156];
    if((type===0||type===0x30)&&wanted.includes(name))return at+512+size<=tar.length?tar.subarray(at+512,at+512+size):null;
    at+=512+Math.ceil(size/512)*512;
  }
  return null;
}

// "Field: value" with indented continuation lines; " ." marks a blank line.
export function debianControl(source){
  const fields={};
  let current;
  for(const line of source.split(/\r?\n/)){
    if(!line.trim()){if(Object.keys(fields).length)break;continue;}
    if(/^[ \t]/.test(line)&&current){fields[current]+='\n'+(line.trim()==='.'?'':line.trim());continue;}
    const match=/^([A-Za-z0-9][A-Za-z0-9-]*):\s*(.*)$/.exec(line);
    if(!match)continue;
    current=match[1].toLowerCase();
    if(!(current in fields))fields[current]=match[2];
  }
  return fields;
}

const controlLimit=4*1024*1024;
function decompressControl(name,data){
  if(name.endsWith('.gz'))return gunzipSync(data,{maxOutputLength:controlLimit});
  if(name.endsWith('.xz'))return xzDecompress(data,{limit:controlLimit});
  if(name.endsWith('.zst')){
    if(typeof zlib.zstdDecompressSync!=='function')return null;
    return zlib.zstdDecompressSync(data,{maxOutputLength:controlLimit});
  }
  return name==='control.tar'?data:null;
}

export function debianPackageDetails(bytes){
  try{
    if(bytes.length<8||bytes.toString('latin1',0,8)!=='!<arch>\n')return null;
    for(let at=8,members=0;at+60<=bytes.length&&members<8;members++){
      const name=bytes.toString('latin1',at,at+16).trim().replace(/\/$/,'');
      const size=Number(bytes.toString('latin1',at+48,at+58).trim());
      if(!Number.isSafeInteger(size)||size<0||bytes.toString('latin1',at+58,at+60)!=='`\n')return null;
      const start=at+60;
      if(name.startsWith('control.tar')){
        if(start+size>bytes.length)return null;
        const tar=decompressControl(name,bytes.subarray(start,start+size));
        const control=tar&&tarFile(tar,['./control','control']);
        if(!control)return null;
        const fields=debianControl(control.toString('utf8'));
        const [summary]=(fields.description??'').split('\n');
        return {fields:compact({
          title:text(fields.package,200),
          identifier:text(fields.package,200),
          version:text(fields.version,100),
          developer:person(fields.maintainer),
          description:text(summary),
        }),architecture:text(fields.architecture,40)};
      }
      at=start+size+(size&1);
    }
    return null;
  }catch{return null;}
}

// ------------------------------------------------------------------- RPM

const rpmTags={name:1000,version:1001,release:1002,summary:1004,vendor:1011,packager:1015,arch:1022};

function rpmHeader(bytes,at){
  if(at+16>bytes.length||bytes.readUInt32BE(at)!==0x8eade801)return null;
  const count=bytes.readUInt32BE(at+8),size=bytes.readUInt32BE(at+12);
  if(count>65536||size>64*1024*1024)return null;
  const store=at+16+count*16;
  if(store+size>bytes.length)return null;
  return {at,count,size,store,end:store+size};
}

export function rpmPackageDetails(bytes){
  try{
    if(bytes.length<96||bytes.readUInt32BE(0)!==0xedabeedb)return null;
    const signature=rpmHeader(bytes,96);
    if(!signature)return null;
    const header=rpmHeader(bytes,(signature.end+7)&~7);
    if(!header)return null;
    const values={};
    const wanted=new Map(Object.entries(rpmTags).map(([key,tag])=>[tag,key]));
    for(let k=0;k<header.count;k++){
      const entry=header.at+16+k*16;
      const key=wanted.get(bytes.readUInt32BE(entry));
      const type=bytes.readUInt32BE(entry+4);
      // Each wanted tag is read once, and only its first 4 KB are searched.
      if(!key||values[key]!==undefined||![6,8,9].includes(type))continue;
      const start=header.store+bytes.readUInt32BE(entry+8);
      if(start>=header.end)continue;
      const window=bytes.subarray(start,Math.min(header.end,start+4096));
      const stop=window.indexOf(0);
      values[key]=window.toString('utf8',0,stop<0?window.length:stop);
    }
    const version=text(values.version,100);
    return {fields:compact({
      title:text(values.name,200),
      identifier:text(values.name,200),
      version:version&&values.release?version+'-'+text(values.release,60):version,
      developer:person(values.vendor)??person(values.packager),
      description:text(values.summary),
    }),architecture:text(values.arch,40)};
  }catch{return null;}
}

// --------------------------------------------------- macOS installer (.pkg)

const entities=value=>value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,entity)=>{
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[entity.toLowerCase()];
  if(named)return named;
  const code=entity[1]==='x'||entity[1]==='X'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
  return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';
});
const attribute=(tag,name)=>{
  const match=new RegExp('\\s'+name+'\\s*=\\s*("([^"]*)"|\'([^\']*)\')').exec(tag);
  return match?entities(match[2]??match[3]):undefined;
};
// Opening tags found with indexOf, each at most 4 KB long: regular expressions
// over the whole document would rescan it from every unclosed tag.
function tags(source,name,limit=256){
  const found=[];
  for(let at=source.indexOf('<'+name);at>=0&&found.length<limit;at=source.indexOf('<'+name,at+1)){
    const next=source[at+name.length+1];
    if(next!==' '&&next!=='>'&&next!=='/'&&next!=='\t'&&next!=='\n'&&next!=='\r')continue;
    const end=source.indexOf('>',at);
    if(end<0)break;
    if(end-at<=4096)found.push(source.slice(at,end+1));
  }
  return found;
}
function element(source,name){
  const start=source.indexOf('<'+name+'>');
  if(start<0)return undefined;
  const end=source.indexOf('</'+name+'>',start);
  return end<0||end-start>4096?undefined:source.slice(start+name.length+2,end);
}

function xarMember(bytes,toc,heap,name,range){
  const marker='<name>'+name+'</name>';
  const at=toc.indexOf(marker);
  if(at<0)return null;
  const start=toc.lastIndexOf('<file',at),end=toc.indexOf('</file>',at);
  if(start<0||end<0||toc.slice(at,end).includes('<file'))return null;
  if(end-start>64*1024)return null;
  const data=element(toc.slice(start,end),'data');
  if(!data)return null;
  const number=tag=>Number(element(data,tag));
  const offset=number('offset'),length=number('length'),size=number('size');
  const encoding=attribute(tags(data,'encoding',1)[0]??'','style')??'application/octet-stream';
  if(![offset,length,size].every(Number.isSafeInteger)||length>1024*1024||size>4*1024*1024)return null;
  const position=heap+offset;
  const raw=position+length<=bytes.length?bytes.subarray(position,position+length):range?.(position,length);
  if(!raw||raw.length!==length)return null;
  if(encoding==='application/octet-stream')return raw;
  // xar's "x-gzip" is a zlib stream.
  if(encoding==='application/x-gzip')return inflateSync(raw,{maxOutputLength:4*1024*1024});
  return null;
}

export function macInstallerDetails(bytes,range){
  try{
    if(bytes.length<28||bytes.toString('ascii',0,4)!=='xar!')return null;
    const headerSize=bytes.readUInt16BE(4);
    const compressed=Number(bytes.readBigUInt64BE(8));
    if(headerSize<28||!Number.isSafeInteger(compressed)||compressed>4*1024*1024||headerSize+compressed>bytes.length)return null;
    const toc=inflateSync(bytes.subarray(headerSize,headerSize+compressed),{maxOutputLength:16*1024*1024}).toString('utf8');
    const heap=headerSize+compressed;
    const distribution=xarMember(bytes,toc,heap,'Distribution',range)?.toString('utf8');
    if(distribution){
      const product=tags(distribution,'product',1)[0];
      // Package references often carry a placeholder version of 0; the bundles
      // they install carry the real one.
      const references=tags(distribution,'pkg-ref');
      const reference=references.find(tag=>(attribute(tag,'version')??'0')!=='0');
      const bundle=tags(distribution,'bundle',1)[0];
      const title=element(distribution,'title');
      const options=tags(distribution,'options',1)[0];
      return {fields:compact({
        // A localization key (SU_TITLE) is not a name.
        title:title&&!/^[A-Z0-9_]+$/.test(title.trim())?text(entities(title),200):undefined,
        identifier:text((product&&attribute(product,'id'))??(reference&&attribute(reference,'id'))??
          attribute(references[0]??'','id'),200),
        version:text((product&&attribute(product,'version'))??(reference&&attribute(reference,'version'))??
          (bundle&&(attribute(bundle,'CFBundleShortVersionString')??attribute(bundle,'CFBundleVersion'))),100),
      }),architecture:text(options&&attribute(options,'hostArchitectures'),40)?.replace(/,\s*/g,', ')};
    }
    const info=xarMember(bytes,toc,heap,'PackageInfo',range)?.toString('utf8');
    const tag=info&&tags(info,'pkg-info',1)[0];
    if(!tag)return null;
    return {fields:compact({identifier:text(attribute(tag,'identifier'),200),version:text(attribute(tag,'version'),100)})};
  }catch{return null;}
}
