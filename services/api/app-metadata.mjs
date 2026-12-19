// SPDX-License-Identifier: AGPL-3.0-only
// Bounded readers for application package metadata: Apple property lists
// (XML and binary), Apple-optimized "CgBI" PNG icons, macOS ICNS icons and
// Android binary XML manifests with their compiled resource tables.
// Every reader treats its input as untrusted and returns null (or skips the
// value) on malformed data instead of throwing.
import {inflateRawSync,deflateSync,crc32} from 'node:zlib';

const plistLimits={objects:50_000,depth:32,string:64*1024,decoded:2*1024*1024};

/** Parse an XML or binary property list. Returns a plain JS value or null. */
export function readPlist(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<8)return null;
  try{
    if(bytes.subarray(0,8).toString('latin1')==='bplist00')return binaryPlist(bytes);
    const text=bytes.toString('utf8');
    return text.includes('<plist')?xmlPlist(text):null;
  }catch{return null;}
}

function binaryPlist(bytes){
  if(bytes.length<40)return null;
  const trailer=bytes.length-32;
  const offsetSize=bytes[trailer+6],refSize=bytes[trailer+7];
  const count=Number(bytes.readBigUInt64BE(trailer+8));
  const top=Number(bytes.readBigUInt64BE(trailer+16));
  const tableStart=Number(bytes.readBigUInt64BE(trailer+24));
  if(![1,2,4,8].includes(offsetSize)||![1,2,4,8].includes(refSize)||count<1||count>plistLimits.objects||
    top>=count||tableStart<8||tableStart+count*offsetSize>trailer)return null;
  const uint=(at,size)=>{
    if(at<0||at+size>trailer)throw new Error('range');
    let value=0;
    for(let k=0;k<size;k++)value=value*256+bytes[at+k];
    return value;
  };
  const offsets=Array.from({length:count},(_,k)=>uint(tableStart+k*offsetSize,offsetSize));
  let visited=0,decoded=0;
  // Shared references reuse the decoded value; the budget bounds total output.
  const memo=new Map();
  const spend=bytes=>{decoded+=bytes;if(decoded>plistLimits.decoded)throw new Error('size');};
  const read=(ref,depth,trail)=>{
    if(ref>=count||depth>plistLimits.depth||trail.has(ref)||++visited>plistLimits.objects)throw new Error('structure');
    if(memo.has(ref)){spend(8);return memo.get(ref);}
    const value=decode(ref,depth,trail);
    memo.set(ref,value);
    return value;
  };
  const decode=(ref,depth,trail)=>{
    const at=offsets[ref];
    if(at<8||at>=tableStart)throw new Error('range');
    const marker=bytes[at],kind=marker>>4,info=marker&15;
    const length=()=>{
      if(info!==15)return {length:info,start:at+1};
      const head=bytes[at+1];
      if(head>>4!==1)throw new Error('length');
      const size=1<<(head&15);
      return {length:uint(at+2,size),start:at+2+size};
    };
    switch(kind){
      case 0:return info===8?false:info===9?true:null;
      case 1:{
        const size=1<<info;
        if(size>8)throw new Error('int');
        if(size===8){const value=bytes.readBigInt64BE(at+1);return Number(value);}
        return uint(at+1,size);
      }
      case 2:return info===2?bytes.readFloatBE(at+1):info===3?bytes.readDoubleBE(at+1):null;
      case 3:return new Date(978307200000+bytes.readDoubleBE(at+1)*1000).toISOString();
      case 4:{const {length:n,start}=length();if(start+n>tableStart||n>plistLimits.string)throw new Error('data');spend(n);return bytes.subarray(start,start+n);}
      case 5:{const {length:n,start}=length();if(start+n>tableStart||n>plistLimits.string)throw new Error('string');spend(n);return bytes.subarray(start,start+n).toString('latin1');}
      case 6:{
        const {length:n,start}=length();
        if(start+2*n>tableStart||n>plistLimits.string)throw new Error('string');
        spend(2*n);
        const copy=Buffer.from(bytes.subarray(start,start+2*n));
        return copy.swap16().toString('utf16le');
      }
      case 8:return uint(at+1,info+1);
      case 10:case 12:{
        const {length:n,start}=length();
        if(n>plistLimits.objects)throw new Error('array');
        const next=new Set(trail).add(ref);
        return Array.from({length:n},(_,k)=>read(uint(start+k*refSize,refSize),depth+1,next));
      }
      case 13:{
        const {length:n,start}=length();
        if(n>plistLimits.objects)throw new Error('dict');
        const next=new Set(trail).add(ref);
        const result=Object.create(null);
        for(let k=0;k<n;k++){
          const key=read(uint(start+k*refSize,refSize),depth+1,next);
          if(typeof key!=='string')throw new Error('key');
          result[key]=read(uint(start+(n+k)*refSize,refSize),depth+1,next);
        }
        return result;
      }
      default:throw new Error('type');
    }
  };
  return read(top,0,new Set());
}

const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
const decodeXml=text=>text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,(whole,name)=>{
  if(name[0]==='#'){
    const code=name[1]==='x'||name[1]==='X'?parseInt(name.slice(2),16):parseInt(name.slice(1),10);
    return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';
  }
  return entities[name.toLowerCase()]??whole;
});

// Remove comments, processing instructions and the doctype in one linear pass
// (regular expressions here can be quadratic on unclosed markers).
function stripXmlDeclarations(text){
  let out='',at=0;
  for(;;){
    const open=text.indexOf('<',at);
    if(open<0)return out+text.slice(at);
    out+=text.slice(at,open);
    const close=text.startsWith('<!--',open)?['-->',3]:text.startsWith('<?',open)?['?>',2]:
      text.slice(open,open+9).toUpperCase()==='<!DOCTYPE'?['>',1]:null;
    if(!close){out+='<';at=open+1;continue;}
    const end=text.indexOf(close[0],open+2);
    if(end<0)return null;
    at=end+close[1];
  }
}

function xmlPlist(text){
  const tokens=stripXmlDeclarations(text)?.match(/<\/?[A-Za-z]+\s*\/?>|[^<]+/g);
  if(!tokens)return null;
  if(tokens.length>plistLimits.objects*4)return null;
  let index=0,objects=0;
  const tag=()=>{
    while(index<tokens.length&&!tokens[index].startsWith('<'))index++;
    return tokens[index++];
  };
  const textUntil=close=>{
    let value='';
    while(index<tokens.length&&tokens[index]!==close){value+=tokens[index++];}
    if(tokens[index++]!==close)throw new Error('close');
    if(value.length>plistLimits.string)throw new Error('string');
    return decodeXml(value);
  };
  const value=(open,depth)=>{
    if(!open||depth>plistLimits.depth||++objects>plistLimits.objects)throw new Error('structure');
    const name=/^<([A-Za-z]+)/.exec(open)[1];
    if(open.endsWith('/>')){
      if(name==='true')return true;
      if(name==='false')return false;
      if(name==='dict')return Object.create(null);
      if(name==='array')return [];
      if(name==='string')return '';
      throw new Error('empty');
    }
    switch(name){
      case 'string':return textUntil('</string>');
      case 'integer':{const n=Number(textUntil('</integer>').trim());return Number.isFinite(n)?n:null;}
      case 'real':{const n=Number(textUntil('</real>').trim());return Number.isFinite(n)?n:null;}
      case 'date':return textUntil('</date>').trim();
      case 'data':return Buffer.from(textUntil('</data>').replace(/\s+/g,''),'base64');
      case 'array':{
        const list=[];
        for(let next=tag();next!=='</array>';next=tag())list.push(value(next,depth+1));
        return list;
      }
      case 'dict':{
        const result=Object.create(null);
        for(let next=tag();next!=='</dict>';next=tag()){
          if(next!=='<key>')throw new Error('key');
          const key=textUntil('</key>');
          result[key]=value(tag(),depth+1);
        }
        return result;
      }
      default:throw new Error('element');
    }
  };
  try{
    let open=tag();
    if(open?.startsWith('<plist'))open=tag();
    return value(open,0);
  }catch{return null;}
}

const short=(value,limit=800)=>typeof value==='string'&&value.trim()?value.trim().slice(0,limit):undefined;

/** Read the fields shown in the Apps preview from an Info.plist dictionary. */
export function appleBundleFields(plist){
  if(!plist||typeof plist!=='object'||Array.isArray(plist))return {};
  const fields={
    title:short(plist.CFBundleDisplayName)??short(plist.CFBundleName),
    version:short(plist.CFBundleShortVersionString)??short(plist.CFBundleVersion),
    build:short(plist.CFBundleVersion),
    identifier:short(plist.CFBundleIdentifier),
    description:short(plist.CFBundleGetInfoString),
    developer:short(plist.NSHumanReadableCopyright),
  };
  return Object.fromEntries(Object.entries(fields).filter(([,value])=>value!==undefined));
}

/** Icon file stems an Apple bundle declares, most specific first. */
export function appleIconNames(plist){
  if(!plist||typeof plist!=='object')return [];
  const names=[];
  const add=value=>{if(typeof value==='string')names.push(value);};
  for(const group of [plist.CFBundleIcons,plist['CFBundleIcons~ipad']]){
    const primary=group&&typeof group==='object'?group.CFBundlePrimaryIcon:null;
    if(primary&&typeof primary==='object'){
      if(Array.isArray(primary.CFBundleIconFiles))primary.CFBundleIconFiles.forEach(add);
      add(primary.CFBundleIconName);
    }else add(primary);
  }
  if(Array.isArray(plist.CFBundleIconFiles))plist.CFBundleIconFiles.forEach(add);
  add(plist.CFBundleIconFile);
  add(plist.CFBundleIconName);
  return [...new Set(names.filter(name=>/^[A-Za-z0-9_. -]{1,100}$/.test(name)&&!name.includes('..')))];
}

/**
 * Convert an Apple-optimized PNG (CgBI chunk, raw deflate, premultiplied BGRA)
 * into a standard PNG. Standard PNGs are returned unchanged. Returns null when
 * the input cannot be converted within the pixel limit.
 */
export function normalizeApplePng(bytes,maxPixels=1024*1024){
  const signature='89504e470d0a1a0a';
  if(!Buffer.isBuffer(bytes)||bytes.length<16||bytes.subarray(0,8).toString('hex')!==signature)return null;
  if(bytes.subarray(12,16).toString('latin1')!=='CgBI')return bytes;
  try{
    const chunks=[];
    let at=8,header=null;
    const idat=[];
    while(at+12<=bytes.length){
      const length=bytes.readUInt32BE(at),type=bytes.subarray(at+4,at+8).toString('latin1');
      if(at+12+length>bytes.length)return null;
      const data=bytes.subarray(at+8,at+8+length);
      if(type==='IHDR')header=data;
      else if(type==='IDAT')idat.push(data);
      else if(type==='IEND')break;
      at+=12+length;
    }
    if(!header||header.length<13||!idat.length)return null;
    const width=header.readUInt32BE(0),height=header.readUInt32BE(4);
    const depth=header[8],color=header[9],interlace=header[12];
    if(depth!==8||color!==6||interlace!==0||!width||!height||width*height>maxPixels)return null;
    const stride=width*4;
    const raw=inflateRawSync(Buffer.concat(idat),{maxOutputLength:(stride+1)*height});
    if(raw.length!==(stride+1)*height)return null;
    const pixels=Buffer.alloc(stride*height);
    for(let y=0;y<height;y++){
      const filter=raw[y*(stride+1)],line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1));
      const out=pixels.subarray(y*stride,(y+1)*stride),prev=y?pixels.subarray((y-1)*stride,y*stride):null;
      for(let x=0;x<stride;x++){
        const a=x>=4?out[x-4]:0,b=prev?prev[x]:0,c=prev&&x>=4?prev[x-4]:0;
        let predictor=0;
        if(filter===1)predictor=a;
        else if(filter===2)predictor=b;
        else if(filter===3)predictor=(a+b)>>1;
        else if(filter===4){
          const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
          predictor=pa<=pb&&pa<=pc?a:pb<=pc?b:c;
        }else if(filter!==0)return null;
        out[x]=(line[x]+predictor)&255;
      }
    }
    const filtered=Buffer.alloc((stride+1)*height);
    for(let y=0;y<height;y++){
      const row=y*(stride+1);
      for(let x=0;x<width;x++){
        const source=y*stride+x*4,target=row+1+x*4;
        const alpha=pixels[source+3];
        const unpremultiply=value=>alpha?Math.min(255,Math.round(value*255/alpha)):0;
        filtered[target]=unpremultiply(pixels[source+2]);
        filtered[target+1]=unpremultiply(pixels[source+1]);
        filtered[target+2]=unpremultiply(pixels[source]);
        filtered[target+3]=alpha;
      }
    }
    const chunk=(type,data)=>{
      const length=Buffer.alloc(4);length.writeUInt32BE(data.length);
      const body=Buffer.concat([Buffer.from(type,'latin1'),data]);
      const check=Buffer.alloc(4);check.writeUInt32BE(crc32(body));
      return Buffer.concat([length,body,check]);
    };
    chunks.push(Buffer.from(signature,'hex'),chunk('IHDR',header.subarray(0,13)),
      chunk('IDAT',deflateSync(filtered)),chunk('IEND',Buffer.alloc(0)));
    return Buffer.concat(chunks);
  }catch{return null;}
}

/** Return the largest PNG image stored inside an ICNS icon file, or null. */
export function icnsPng(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<8||bytes.subarray(0,4).toString('latin1')!=='icns')return null;
  const total=Math.min(bytes.readUInt32BE(4),bytes.length);
  let at=8,best=null,bestSize=0;
  for(let count=0;at+8<=total&&count<256;count++){
    const length=bytes.readUInt32BE(at+4);
    if(length<8||at+length>total)break;
    const data=bytes.subarray(at+8,at+length);
    if(data.length>24&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'){
      const size=data.readUInt32BE(16)*data.readUInt32BE(20);
      if(size>bestSize){best=data;bestSize=size;}
    }
    at+=length;
  }
  return best;
}

// --- Android binary XML and resource tables -------------------------------

const androidAttributes={label:0x01010001,icon:0x01010002,versionCode:0x0101021b,versionName:0x0101021c,
  drawable:0x01010199};

function stringPool(bytes,at){
  if(at+28>bytes.length||bytes.readUInt16LE(at)!==0x0001)return null;
  const headerSize=bytes.readUInt16LE(at+2),size=bytes.readUInt32LE(at+4);
  const count=bytes.readUInt32LE(at+8),flags=bytes.readUInt32LE(at+16);
  const stringsStart=bytes.readUInt32LE(at+20);
  if(at+size>bytes.length||count>500_000||at+headerSize+count*4>at+size)return null;
  const utf8=!!(flags&0x100),end=at+size,base=at+stringsStart;
  const cache=new Map();
  const get=index=>{
    if(!Number.isInteger(index)||index<0||index>=count)return undefined;
    if(cache.has(index))return cache.get(index);
    let offset=base+bytes.readUInt32LE(at+headerSize+index*4),value;
    try{
      if(utf8){
        const skip=bytes[offset]&0x80?2:1;
        offset+=skip;
        let length=bytes[offset];
        if(length&0x80){length=((length&0x7f)<<8)|bytes[offset+1];offset+=2;}else offset+=1;
        if(offset+length>end)return undefined;
        value=bytes.subarray(offset,offset+length).toString('utf8');
      }else{
        let length=bytes.readUInt16LE(offset);
        if(length&0x8000){length=((length&0x7fff)<<16)|bytes.readUInt16LE(offset+2);offset+=4;}else offset+=2;
        if(offset+length*2>end)return undefined;
        value=bytes.subarray(offset,offset+length*2).toString('utf16le');
      }
    }catch{return undefined;}
    if(value.length>plistLimits.string)return undefined;
    cache.set(index,value);
    return value;
  };
  return {get,count,size};
}

function typedValue(bytes,at,strings){
  const type=bytes[at+3],data=bytes.readUInt32LE(at+4);
  if(type===0x03)return {type:'string',value:strings?.get(data)};
  if(type===0x01)return {type:'reference',value:data};
  if(type===0x10)return {type:'number',value:data|0};
  if(type===0x11)return {type:'number',value:data};
  if(type===0x12)return {type:'boolean',value:data!==0};
  if(type>=0x1c&&type<=0x1f)return {type:'color',value:data};
  return {type:'other',value:data};
}

/** Parse Android binary XML into a list of elements with their attributes. */
export function readAndroidXml(bytes,maxElements=20_000){
  if(!Buffer.isBuffer(bytes)||bytes.length<8||bytes.readUInt16LE(0)!==0x0003)return null;
  try{
    const total=Math.min(bytes.readUInt32LE(4),bytes.length);
    let at=bytes.readUInt16LE(2),strings=null,ids=[];
    const elements=[],stack=[];
    while(at+8<=total){
      const type=bytes.readUInt16LE(at),headerSize=bytes.readUInt16LE(at+2),size=bytes.readUInt32LE(at+4);
      if(size<8||at+size>total)return null;
      if(type===0x0001)strings=stringPool(bytes,at);
      else if(type===0x0180)ids=Array.from({length:Math.min((size-headerSize)/4|0,100_000)},(_,k)=>bytes.readUInt32LE(at+headerSize+k*4));
      else if(type===0x0102){
        if(elements.length>=maxElements)return null;
        const ext=at+headerSize;
        const name=strings?.get(bytes.readUInt32LE(ext+4));
        const attributeStart=bytes.readUInt16LE(ext+8),attributeSize=bytes.readUInt16LE(ext+10),count=bytes.readUInt16LE(ext+12);
        if(attributeSize<20||ext+attributeStart+count*attributeSize>at+size)return null;
        const attributes=[];
        for(let k=0;k<count;k++){
          const a=ext+attributeStart+k*attributeSize;
          const nameIndex=bytes.readUInt32LE(a+4),raw=bytes.readUInt32LE(a+8);
          const typed=typedValue(bytes,a+12,strings);
          if(raw!==0xffffffff&&typed.type!=='string'){
            const rawText=strings?.get(raw);
            if(rawText!==undefined)typed.raw=rawText;
          }
          attributes.push({name:strings?.get(nameIndex)??'',id:ids[nameIndex],...typed});
        }
        const element={name,depth:stack.length,attributes};
        elements.push(element);
        stack.push(element);
      }else if(type===0x0103)stack.pop();
      at+=size;
    }
    return elements;
  }catch{return null;}
}

const attribute=(element,name)=>element?.attributes.find(item=>item.id===androidAttributes[name])??
  element?.attributes.find(item=>item.name===name&&(item.id===undefined||item.id===androidAttributes[name]));

/**
 * Parse an Android resources.arsc table. Returns a lookup from resource id to
 * every configured value: {value, type, density, language}.
 */
export function readResourceTable(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.readUInt16LE(0)!==0x0002)return null;
  try{
    const total=Math.min(bytes.readUInt32LE(4),bytes.length);
    let at=bytes.readUInt16LE(2),globals=null;
    const values=new Map();
    let stored=0,visits=0;
    while(at+8<=total){
      const type=bytes.readUInt16LE(at),size=bytes.readUInt32LE(at+4);
      if(size<8||at+size>total)return null;
      if(type===0x0001&&!globals)globals=stringPool(bytes,at);
      else if(type===0x0200){
        const packageId=bytes.readUInt32LE(at+8),headerSize=bytes.readUInt16LE(at+2);
        let inner=at+headerSize;
        while(inner+8<=at+size){
          const innerType=bytes.readUInt16LE(inner),innerHeader=bytes.readUInt16LE(inner+2),innerSize=bytes.readUInt32LE(inner+4);
          if(innerSize<8||inner+innerSize>at+size)return null;
          if(innerType===0x0201){
            const typeId=bytes[inner+8],flags=bytes[inner+9];
            const entryCount=bytes.readUInt32LE(inner+12),entriesStart=bytes.readUInt32LE(inner+16);
            const config=inner+20,configSize=bytes.readUInt32LE(config);
            const language=configSize>=12?bytes.readUInt16LE(config+8):0;
            const density=configSize>=16?bytes.readUInt16LE(config+14):0;
            const sparse=!!(flags&1),offset16=!!(flags&2);
            const offsets=inner+innerHeader,entries=inner+entriesStart;
            // The offset table must sit inside this chunk, before the entries.
            if(entryCount>100_000||entries>inner+innerSize||offsets+entryCount*(offset16?2:4)>entries)return null;
            if((visits+=entryCount)>1_000_000)return null;
            for(let k=0;k<entryCount;k++){
              let index=k,offset;
              if(sparse){index=bytes.readUInt16LE(offsets+k*4);offset=bytes.readUInt16LE(offsets+k*4+2)*4;}
              else if(offset16){offset=bytes.readUInt16LE(offsets+k*2);if(offset===0xffff)continue;offset*=4;}
              else{offset=bytes.readUInt32LE(offsets+k*4);if(offset===0xffffffff)continue;}
              const entry=entries+offset;
              if(entry+8>inner+innerSize)continue;
              const entryFlags=bytes.readUInt16LE(entry+2);
              let value;
              if(entryFlags&0x08){
                const dataType=entryFlags>>8,data=bytes.readUInt32LE(entry+4);
                const fake=Buffer.alloc(8);fake[3]=dataType;fake.writeUInt32LE(data,4);
                value=typedValue(fake,0,globals);
              }else{
                if(entryFlags&0x01)continue;
                const entrySize=bytes.readUInt16LE(entry);
                if(entry+entrySize+8>inner+innerSize)continue;
                value=typedValue(bytes,entry+entrySize,globals);
              }
              if(++stored>500_000)return null;
              const id=((packageId&0xff)<<24|typeId<<16|index)>>>0;
              if(!values.has(id))values.set(id,[]);
              values.get(id).push({...value,density,language});
            }
          }
          inner+=innerSize;
        }
      }
      at+=size;
    }
    return values;
  }catch{return null;}
}

/** Resolve a manifest attribute to a string, following references in the table. */
function resolveString(attributeValue,table){
  let current=attributeValue;
  for(let depth=0;depth<6&&current;depth++){
    if(current.type==='string')return short(current.value,200);
    if(current.type!=='reference'||!table)return undefined;
    const options=table.get(current.value)??[];
    current=options.find(item=>!item.language&&item.type!=='reference')??options.find(item=>!item.language)??options[0];
  }
  return undefined;
}

/** Candidate icon files for a resource reference, best (highest density) first. */
function resolveFiles(reference,table,depth=0){
  if(!table||reference?.type!=='reference'||depth>4)return [];
  const options=table.get(reference.value)??[];
  const files=[];
  for(const option of options){
    if(option.type==='string'&&typeof option.value==='string')files.push({path:option.value,density:option.density||160});
    else if(option.type==='reference')files.push(...resolveFiles(option,table,depth+1));
  }
  const rank=density=>density===0xfffe||density===0xffff?0:density;
  return files.sort((a,b)=>rank(b.density)-rank(a.density));
}

/**
 * Read package fields from an APK's manifest and resource table.
 * `readMember(path, limit)` returns archive bytes or null.
 * Returns {fields, icon: {bitmap?, foreground?, background?}}.
 */
export function androidPackageFields(manifestBytes,tableBytes,readMember){
  return packageFields(readAndroidXml(manifestBytes),tableBytes?readResourceTable(tableBytes):null,
    path=>readAndroidXml(readMember(path,256*1024)));
}

/**
 * Read the same fields from an Android App Bundle module, whose manifest and
 * resource table are aapt2 protocol buffers. Paths returned for icons are
 * relative to the module (prefix them with "base/").
 */
export function bundlePackageFields(manifestBytes,tableBytes,readMember){
  return packageFields(readProtoXml(manifestBytes),tableBytes?readProtoTable(tableBytes):null,
    path=>readProtoXml(readMember(path,256*1024)));
}

function packageFields(elements,table,readXml){
  const manifest=elements?.find(element=>element.name==='manifest'&&element.depth===0);
  if(!manifest)return null;
  const application=elements.find(element=>element.name==='application'&&element.depth===1);
  const packageName=manifest.attributes.find(item=>item.name==='package'&&item.type==='string')?.value;
  const versionName=resolveString(attribute(manifest,'versionName'),table);
  const versionCode=attribute(manifest,'versionCode');
  const fields={
    title:resolveString(attribute(application,'label'),table),
    identifier:short(packageName,200),
    ...(versionCode?.type==='number'?{build:String(versionCode.value)}:{}),
    version:versionName??(versionCode?.type==='number'?String(versionCode.value):undefined),
  };
  const icon={};
  const files=resolveFiles(attribute(application,'icon'),table);
  const bitmap=files.find(file=>/\.(?:png|webp)$/i.test(file.path));
  if(bitmap)icon.bitmap=bitmap.path;
  else{
    const adaptive=files.find(file=>/\.xml$/i.test(file.path));
    const xml=adaptive&&readXml(adaptive.path);
    if(xml){
      for(const layer of ['background','foreground']){
        const element=xml.find(item=>item.name===layer);
        const drawable=attribute(element,'drawable');
        if(drawable?.type==='color')icon[layer]={color:drawable.value};
        else{
          const file=resolveFiles(drawable,table).find(candidate=>/\.(?:png|webp)$/i.test(candidate.path));
          if(file)icon[layer]={path:file.path};
          else if(drawable?.type==='reference'){
            const color=(table?.get(drawable.value)??[]).find(item=>item.type==='color');
            if(color)icon[layer]={color:color.value};
          }
        }
      }
    }
  }
  return {fields:Object.fromEntries(Object.entries(fields).filter(([,value])=>value!==undefined)),icon};
}

// --- aapt2 protocol buffers (Android App Bundles) ---------------------------

const protoLimits={fields:200_000,depth:64};

/** Decode one protobuf message into [{field, wire, value}] (value: number or Buffer). */
function protoFields(bytes,budget){
  const fields=[];
  let at=0;
  const varint=()=>{
    let value=0,scale=1;
    for(let k=0;k<10;k++){
      if(at>=bytes.length)throw new Error('varint');
      const byte=bytes[at++];
      value+=(byte&127)*scale;scale*=128;
      if(!(byte&128))return value;
    }
    throw new Error('varint');
  };
  while(at<bytes.length){
    if(++budget.count>protoLimits.fields)throw new Error('size');
    const key=varint(),field=Math.floor(key/8),wire=key%8;
    if(wire===0)fields.push({field,wire,value:varint()});
    else if(wire===2){
      const length=varint();
      if(at+length>bytes.length)throw new Error('length');
      fields.push({field,wire,value:bytes.subarray(at,at+length)});at+=length;
    }else if(wire===5){if(at+4>bytes.length)throw new Error('fixed');fields.push({field,wire,value:bytes.readUInt32LE(at)});at+=4;}
    else if(wire===1){if(at+8>bytes.length)throw new Error('fixed');at+=8;}
    else throw new Error('wire');
  }
  return fields;
}

const protoOne=(fields,number)=>fields.find(item=>item.field===number)?.value;
const protoAll=(fields,number)=>fields.filter(item=>item.field===number).map(item=>item.value);
const protoText=value=>Buffer.isBuffer(value)?value.toString('utf8'):undefined;

// Item → the same {type,value} shape the binary readers produce.
function protoItem(bytes,budget){
  const item=protoFields(bytes,budget);
  const reference=protoOne(item,1);
  if(Buffer.isBuffer(reference)){
    const id=protoOne(protoFields(reference,budget),2);
    return typeof id==='number'?{type:'reference',value:id>>>0}:null;
  }
  for(const number of [2,3]){
    const text=protoOne(item,number);
    if(Buffer.isBuffer(text))return {type:'string',value:protoText(protoOne(protoFields(text,budget),1))??''};
  }
  const file=protoOne(item,5);
  if(Buffer.isBuffer(file))return {type:'string',value:protoText(protoOne(protoFields(file,budget),1))??''};
  const primitive=protoOne(item,7);
  if(Buffer.isBuffer(primitive)){
    const value=protoFields(primitive,budget)[0];
    if(!value||typeof value.value!=='number')return null;
    if(value.field===6)return {type:'number',value:value.value|0};
    if(value.field===7)return {type:'number',value:value.value>>>0};
    if(value.field===8)return {type:'boolean',value:value.value!==0};
    if(value.field===9)return {type:'color',value:value.value>>>0};
    if(value.field===10)return {type:'color',value:(0xff000000|value.value)>>>0};
    if(value.field===11||value.field===12){
      // #argb / #rgb: widen each 4-bit channel to 8 bits.
      const v=value.value,nibble=shift=>((v>>>shift)&15)*17;
      const alpha=value.field===11?nibble(12):255;
      return {type:'color',value:((alpha<<24)|(nibble(8)<<16)|(nibble(4)<<8)|nibble(0))>>>0};
    }
  }
  return null;
}

/** Parse an aapt2 proto XmlNode into the element list readAndroidXml returns. */
export function readProtoXml(bytes,maxElements=20_000){
  if(!Buffer.isBuffer(bytes)||!bytes.length)return null;
  try{
    const budget={count:0},elements=[];
    const visit=(node,depth)=>{
      if(depth>protoLimits.depth||elements.length>=maxElements)throw new Error('structure');
      const element=protoOne(protoFields(node,budget),1);
      if(!Buffer.isBuffer(element))return;
      const fields=protoFields(element,budget);
      const attributes=protoAll(fields,4).map(raw=>{
        const attribute=protoFields(raw,budget);
        const compiled=protoOne(attribute,6);
        const text=protoText(protoOne(attribute,3));
        const typed=(Buffer.isBuffer(compiled)&&protoItem(compiled,budget))||{type:'string',value:text??''};
        const id=protoOne(attribute,5);
        return {name:protoText(protoOne(attribute,2))??'',id:typeof id==='number'&&id?id>>>0:undefined,...typed,
          ...(text!==undefined&&typed.type!=='string'?{raw:text}:{})};
      });
      elements.push({name:protoText(protoOne(fields,3)),depth,attributes});
      for(const child of protoAll(fields,5))visit(child,depth+1);
    };
    visit(bytes,0);
    return elements.length?elements:null;
  }catch{return null;}
}

/** Parse an aapt2 proto ResourceTable into the lookup readResourceTable returns. */
export function readProtoTable(bytes){
  if(!Buffer.isBuffer(bytes)||!bytes.length)return null;
  try{
    const budget={count:0},values=new Map();
    for(const pack of protoAll(protoFields(bytes,budget),2)){
      const packageFields=protoFields(pack,budget);
      const packageId=protoOne(protoFields(protoOne(packageFields,1)??Buffer.alloc(0),budget),1)??0x7f;
      for(const type of protoAll(packageFields,3)){
        const typeFields=protoFields(type,budget);
        const typeId=protoOne(protoFields(protoOne(typeFields,1)??Buffer.alloc(0),budget),1)??0;
        for(const entry of protoAll(typeFields,3)){
          const entryFields=protoFields(entry,budget);
          const entryId=protoOne(protoFields(protoOne(entryFields,1)??Buffer.alloc(0),budget),1)??0;
          const id=((packageId&0xff)<<24|(typeId&0xff)<<16|(entryId&0xffff))>>>0;
          for(const configured of protoAll(entryFields,6)){
            const configuredFields=protoFields(configured,budget);
            const config=protoFields(protoOne(configuredFields,1)??Buffer.alloc(0),budget);
            const item=protoOne(protoFields(protoOne(configuredFields,2)??Buffer.alloc(0),budget),4);
            const value=Buffer.isBuffer(item)&&protoItem(item,budget);
            if(!value)continue;
            if(!values.has(id))values.set(id,[]);
            values.get(id).push({...value,density:protoOne(config,18)??0,language:protoText(protoOne(config,3))?1:0});
          }
        }
      }
    }
    return values;
  }catch{return null;}
}

export const argbHex=value=>'#'+[16,8,0].map(shift=>((value>>>shift)&255).toString(16).padStart(2,'0')).join('')+
  ((value>>>24)&255).toString(16).padStart(2,'0');

