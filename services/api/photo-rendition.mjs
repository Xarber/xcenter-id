// SPDX-License-Identifier: AGPL-3.0-only
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';

const maxPixels=40_000_000;
const maxBytes=32*1024*1024;
const run=promisify(execFile);
export async function photoRendition(original,full=false){
  const size=full?2048:320;
  const options={limitInputPixels:maxPixels};
  const render=input=>sharp(input,options).rotate().resize(size,size,{fit:'inside',withoutEnlargement:true}).jpeg({quality:full?88:75}).toBuffer();
  try{return await render(original);}
  catch(error){
    // Sharp's bundled libheif supports AVIF but can lack the HEVC plugin.
    // The runtime's bounded thumbnailer handles HEIC without changing the
    // stored original. Its files are on the process's private temporary mount.
    const metadata=await sharp(original,options).metadata();
    if(metadata.format!=='heif'||metadata.compression!=='hevc'||!metadata.width||!metadata.height||
      metadata.width*metadata.height>maxPixels||original.length>maxBytes)throw error;
    const directory=await mkdtemp(join(tmpdir(),'xid-heic-'));
    try{
      const input=join(directory,'original.heic'),output=join(directory,'preview.png');
      await writeFile(input,original,{mode:0o600});
      // No user input appears in shell source. Cap address space and CPU time,
      // leave libheif's own decompression safety limits enabled.
      await run('/bin/sh',['-c','ulimit -v 786432; ulimit -t 12; exec "$@"','xid-heic','/usr/bin/heif-thumbnailer','-p','-s',String(size),input,output],{timeout:15000,killSignal:'SIGKILL',maxBuffer:8192});
      if((await stat(output)).size>maxBytes)throw new Error('Preview output too large.');
      return await render(await readFile(output));
    }finally{await rm(directory,{recursive:true,force:true});}
  }
}
