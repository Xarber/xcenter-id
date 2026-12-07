// SPDX-License-Identifier: AGPL-3.0-only
// Only raster photos; never use uploaded names to serve executable content.
export function photoExtension(name){
  return /\.(?:jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp)$/i.test(name);
}
export function photoBytes(bytes){
  if(!bytes||bytes.length<12)return false;
  const ascii=(start,end)=>bytes.toString('ascii',start,end);
  return bytes[0]===255&&bytes[1]===216&&bytes[2]===255||
    bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||
    ['GIF87a','GIF89a'].includes(ascii(0,6))||
    ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP'||
    ascii(4,8)==='ftyp'&&['heic','heix','hevc','hevx','mif1','msf1','avif','avis'].includes(ascii(8,12))||
    bytes.subarray(0,4).equals(Buffer.from([73,73,42,0]))||
    bytes.subarray(0,4).equals(Buffer.from([77,77,0,42]))||ascii(0,2)==='BM';
}

export function videoExtension(name){return /\.(?:mp4|m4v|mov|webm)$/i.test(name);}
export function mediaType(bytes,name){
  if(!bytes||bytes.length<12)return null;
  const ascii=(start,end)=>bytes.toString('ascii',start,end);
  if(['GIF87a','GIF89a'].includes(ascii(0,6))&&/\.gif$/i.test(name))return 'image/gif';
  if(videoExtension(name)){
    if(/\.webm$/i.test(name)&&bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))return 'video/webm';
    if(ascii(4,8)==='ftyp'&&['isom','iso2','iso5','iso6','mp41','mp42','avc1','M4V ','qt  ','dash','hev1','hvc1','3gp4'].includes(ascii(8,12)))return /\.mov$/i.test(name)?'video/quicktime':'video/mp4';
    return null;
  }
  return photoExtension(name)&&photoBytes(bytes)?'image':null;
}
