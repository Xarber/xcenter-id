// SPDX-License-Identifier: AGPL-3.0-only
import sharp from 'sharp';
// Bounded TIFF IFD parsing; EXIF offsets are untrusted. No geocoding or upload-date guesses.
export async function photoMetadata(original){
 try{
  const raw=(await sharp(original,{limitInputPixels:40_000_000}).metadata()).exif;
  if(!raw||raw.length>1024*1024)return {};
  const b=raw.subarray(raw.subarray(0,6).toString()==='Exif\0\0'?6:0);
  const le=b.subarray(0,2).toString()==='II';
  if(!le&&b.subarray(0,2).toString()!=='MM')return {};
  const u16=o=>le?b.readUInt16LE(o):b.readUInt16BE(o), u32=o=>le?b.readUInt32LE(o):b.readUInt32BE(o);
  if(u16(2)!==42)return {};
  function ifd(offset){
   const map=new Map();if(!offset||offset>b.length-2)return map;
   const count=u16(offset);if(count>512||offset+2+count*12>b.length)return map;
   for(let i=0;i<count;i++){const p=offset+2+i*12,t=u16(p),type=u16(p+2),n=u32(p+4),size=({1:1,2:1,3:2,4:4,5:8,7:1})[type];
    if(!size||n>1024)continue;const length=n*size,o=length<=4?p+8:u32(p+8);if(o>b.length-length)continue;map.set(t,{type,n,o,length});}
   return map;
  }
  const text=e=>e?.type===2?b.subarray(e.o,e.o+e.length).toString('ascii').split('\0')[0].trim():'';
  const pointer=e=>e?.type===4&&e.n===1?u32(e.o):0;
  const root=ifd(u32(4)),exif=ifd(pointer(root.get(0x8769))),gps=ifd(pointer(root.get(0x8825)));
  const time=text(exif.get(0x9003)),result={};
  if(/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(time))result.shootTime=time.replace(/^(.{4}):(.{2}):/,'$1-$2-');
  function coord(e,ref,limit){if(e?.type!==5||e.n!==3||!ref)return null;const values=Array.from({length:3},(_,i)=>u32(e.o+8*i)/u32(e.o+8*i+4));const v=values[0]+values[1]/60+values[2]/3600;return Number.isFinite(v)&&v<=limit&&values[1]<60&&values[2]<60?(ref==='S'||ref==='W'?-v:v):null;}
  const latRef=text(gps.get(1)),lonRef=text(gps.get(3)),lat=coord(gps.get(2),['N','S'].includes(latRef)?latRef:'',90),lon=coord(gps.get(4),['E','W'].includes(lonRef)?lonRef:'',180);
  if(lat!==null&&lon!==null)result.location=lat.toFixed(5)+'°, '+lon.toFixed(5)+'°';
  return result;
 }catch{return {};}
}
