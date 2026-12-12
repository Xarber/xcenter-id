// SPDX-License-Identifier: AGPL-3.0-only

const peArchitectures=new Map([
  [0x014c,'x86'],[0x01c4,'ARM'],[0x8664,'x86-64'],[0xaa64,'ARM64'],
]);
const elfArchitectures=new Map([
  [3,'x86'],[40,'ARM'],[62,'x86-64'],[183,'ARM64'],[243,'RISC-V'],
]);
const zipPackages=new Map([
  ['apk',['Android','APK']],['aab',['Android','Android App Bundle']],
  ['ipa',['iOS','IPA']],['app',['macOS','Archived application bundle']],
]);

export function applicationPackage(bytes,name){
  const suffix=name.toLowerCase().split('.').at(-1);
  const ascii=(start,end)=>bytes.subarray(start,end).toString('ascii');
  if(suffix==='exe'&&bytes.length>=64&&ascii(0,2)==='MZ'){
    const offset=bytes.readUInt32LE(60);
    if(offset>=64&&offset<=bytes.length-6&&bytes.readUInt32LE(offset)===0x4550){
      const architecture=peArchitectures.get(bytes.readUInt16LE(offset+4));
      return {platform:'Windows',format:'Portable Executable',architecture};
    }
  }
  if(suffix==='msi'&&bytes.length>=8&&bytes.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1'){
    return {platform:'Windows',format:'MSI installer'};
  }
  if(suffix==='appimage'&&bytes.length>=20&&bytes[0]===0x7f&&ascii(1,4)==='ELF'&&ascii(8,10)==='AI'&&
    [1,2].includes(bytes[10])&&[1,2].includes(bytes[5])){
    const machine=bytes[5]===1?bytes.readUInt16LE(18):bytes.readUInt16BE(18);
    return {platform:'Linux',format:'AppImage',architecture:elfArchitectures.get(machine)};
  }
  if(suffix==='deb'&&bytes.length>=21&&ascii(0,8)==='!<arch>\n'&&ascii(8,21)==='debian-binary'){
    return {platform:'Linux',format:'Debian package'};
  }
  if(suffix==='rpm'&&bytes.length>=4&&bytes.readUInt32BE(0)===0xedabeedb){
    return {platform:'Linux',format:'RPM package'};
  }
  if(suffix==='pkg'&&bytes.length>=28&&ascii(0,4)==='xar!'&&bytes.readUInt16BE(4)>=28){
    return {platform:'macOS',format:'Installer package'};
  }
  const signature=ascii(0,4);
  const tuple=(signature==='PK\x03\x04'||signature==='PK\x05\x06')&&zipPackages.get(suffix);
  if(tuple){
    const [platform,format]=tuple;
    return {platform,format,archive:true};
  }
  return null;
}
