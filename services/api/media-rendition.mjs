// SPDX-License-Identifier: AGPL-3.0-only
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';

const run=promisify(execFile);
const maxBytes=128*1024*1024;
const validNumber=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export async function processMedia(original,options,type='video/mp4'){
  if(!options||!['preview','crop','trim','frame'].includes(options.kind)||original.length>maxBytes)throw Error('Invalid media operation');
  const video=type?.startsWith('video/');
  if(!video&&options.kind==='crop'&&type==='image'){
    const image=sharp(original,{limitInputPixels:40_000_000}).autoOrient();
    const raster=await image.toBuffer({resolveWithObject:true});
    const crop=normalizedCrop(options.crop);
    const {width,height}=raster.info;
    const left=Math.floor(crop.x*width),top=Math.floor(crop.y*height);
    const result=await sharp(raster.data).extract({left,top,width:Math.max(1,Math.min(width-left,Math.floor(crop.width*width))),height:Math.max(1,Math.min(height-top,Math.floor(crop.height*height)))}).png().toBuffer();
    if(result.length>maxBytes)throw Error('Output too large');
    return {bytes:result,extension:'.png'};
  }
  if(!video&&type!=='image/gif')throw Error('Unsupported media');
  if(options.kind==='crop'&&!options.crop)throw Error('Invalid crop');
  const directory=await mkdtemp(join(tmpdir(),'xid-media-'));
  try{
    const source=join(directory,'original');
    const format=type==='video/webm'?'matroska':type==='image/gif'?'gif':'mov';
    await writeFile(source,original,{mode:0o600});
    const probe=await run('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-f',format,'-select_streams','v:0','-show_entries','stream=width,height:format=duration','-of','json',source],{timeout:10000,maxBuffer:65536});
    const metadata=JSON.parse(probe.stdout),track=metadata.streams?.[0],duration=Number(metadata.format?.duration);
    if(!track||track.width*track.height>40_000_000||!Number.isFinite(duration)||duration<=0)throw Error('Unsupported video');
    const preview=options.kind==='preview',frame=options.kind==='frame';
    const extension=preview||frame?'.jpg':video?'.mp4':'.gif';
    const output=join(directory,'output'+extension);
    const args=['-nostdin','-v','error','-protocol_whitelist','file,pipe','-threads','2','-filter_threads','2','-f',format,'-i',source];
    if(frame){if(!validNumber(options.time,0,duration))throw Error('Invalid time');args.push('-ss',String(Math.min(options.time,Math.max(0,duration-.025))));}
    if(preview||frame){
      if(preview){
        const maximum=options.full===true?1920:320;
        const width=Math.max(1,Math.min(maximum,track.width));
        const height=Math.max(1,Math.min(maximum,track.height));

        args.push(
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=decrease`
        );
      }

      args.push(
        '-frames:v','1',
        '-an','-q:v',
        preview&&options.full===true?'2':'3'
      );
    }
    else{
      if(options.kind==='trim'){
        if(!video||!validNumber(options.start,0,duration)||!validNumber(options.end,0,duration)||options.end-options.start<.05)throw Error('Invalid trim');
        args.push('-ss',String(options.start),'-t',String(options.end-options.start));
      }
      if(options.crop){const c=normalizedCrop(options.crop);args.push('-vf',`crop=min(iw-trunc(iw*${c.x}/2)*2\\,max(2\\,trunc(iw*${c.width}/2)*2)):min(ih-trunc(ih*${c.y}/2)*2\\,max(2\\,trunc(ih*${c.height}/2)*2)):trunc(iw*${c.x}/2)*2:trunc(ih*${c.y}/2)*2`);}
      if(video)args.push('-map','0:v:0','-map','0:a:0?','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-c:a','aac','-movflags','+faststart');
    }
    await run('ffmpeg',[...args,'-fs',String(maxBytes+1),'-y',output],{timeout:preview||frame?15000:120000,killSignal:'SIGKILL',maxBuffer:65536});
    const size=(await stat(output)).size;
    if(!size||size>maxBytes)throw Error('Output too large');
    return {bytes:await readFile(output),duration,extension};
  }finally{await rm(directory,{recursive:true,force:true});}
}
function normalizedCrop(c){
  if(!c||!validNumber(c.x,0,.99)||!validNumber(c.y,0,.99)||!validNumber(c.width,.01,1)||!validNumber(c.height,.01,1)||c.x+c.width>1.000001||c.y+c.height>1.000001)throw Error('Invalid crop');
  return c;
}
