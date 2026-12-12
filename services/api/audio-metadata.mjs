// SPDX-License-Identifier: AGPL-3.0-only

import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {
  mkdtemp,writeFile,readFile,stat,rm
} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const run=promisify(execFile);

export const audioMetadataLimit=32*1024*1024;

const coverLimit=1024*1024;

const formats=new Map([
  ['audio/mpeg','mp3'],
  ['audio/aac','aac'],
  ['audio/flac','flac'],
  ['audio/aiff','aiff'],
  ['audio/mp4','mov'],
  ['audio/ogg','ogg'],
  ['audio/wav','wav'],
  ['audio/x-caf','caf'],
  ['audio/amr','amr'],
  ['audio/webm','matroska']
]);

function cleanTag(value){
  if(typeof value!=='string')return undefined;

  const cleaned=value
    .replace(/[\u0000-\u001f\u007f]/g,' ')
    .trim()
    .slice(0,300);

  return cleaned||undefined;
}

export async function readAudioMetadata(
  original,mime,includeArtwork=true,includeLyrics=false
){
  const format=formats.get(mime);

  if(!format||
     !original?.length||
     original.length>audioMetadataLimit)
    return {};

  const directory=await mkdtemp(
    join(tmpdir(),'xid-audio-metadata-')
  );

  try{
    const source=join(directory,'original');
    const output=join(directory,'artwork.jpg');

    await writeFile(source,original,{mode:0o600});

    const probe=await run(
      'ffprobe',
      [
        '-v','error',
        '-protocol_whitelist','file,pipe',
        '-f',format,
        '-show_entries',
        'format=duration:format_tags:stream=index,codec_type,width,height:stream_tags:stream_disposition=attached_pic',
        '-of','json',
        source
      ],
      {
        timeout:8000,
        maxBuffer:256*1024,
        killSignal:'SIGKILL'
      }
    );

    const parsed=JSON.parse(probe.stdout);

    const streams=Array.isArray(parsed.streams)
      ?parsed.streams:[];

    const audio=streams.find(
      stream=>stream.codec_type==='audio'
    );

    if(!audio)return {};

    const tags=new Map();

    for(const source of [
      audio.tags,
      parsed.format?.tags
    ]){
      if(!source||typeof source!=='object')continue;

      for(const [key,value] of Object.entries(source)){
        if(typeof value==='string')
          tags.set(key.toLowerCase(),value);
      }
    }

    const duration=Number(parsed.format?.duration);

    const result={
      title:cleanTag(tags.get('title')),
      artist:cleanTag(tags.get('artist'))||
        cleanTag(tags.get('album_artist')),
      album:cleanTag(tags.get('album')),
      duration:Number.isFinite(duration)&&duration>0
        ?duration:undefined
    };

    if(includeLyrics){
      const lyric=tags.get('syncedlyrics')??tags.get('lyrics')??tags.get('unsyncedlyrics')??tags.get('lyric');
      if(lyric&&Buffer.byteLength(lyric)<=128*1024)result.lyrics=lyric;
    }
    if(!includeArtwork)return result;

    const artwork=streams.find(stream=>
      stream.codec_type==='video'&&
      stream.disposition?.attached_pic===1&&
      Number.isSafeInteger(stream.index)&&
      Number.isSafeInteger(stream.width)&&
      Number.isSafeInteger(stream.height)&&
      stream.width>0&&stream.height>0&&
      stream.width*stream.height<=16_000_000
    );

    if(!artwork)return result;

    try{
      const width=Math.min(640,artwork.width);
      const height=Math.min(640,artwork.height);

      await run(
        'ffmpeg',
        [
          '-nostdin',
          '-v','error',
          '-protocol_whitelist','file,pipe',
          '-threads','1',
          '-filter_threads','1',
          '-f',format,
          '-i',source,
          '-map','0:'+artwork.index,
          '-frames:v','1',
          '-an','-sn','-dn',
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
          '-c:v','mjpeg',
          '-q:v','3',
          '-fs',String(coverLimit),
          '-y',output
        ],
        {
          timeout:8000,
          maxBuffer:65536,
          killSignal:'SIGKILL'
        }
      );

      const info=await stat(output);

      if(info.size>0&&info.size<=coverLimit){
        const cover=await readFile(output);

        // Only return a complete JPEG image.
        if(cover[0]===0xff&&cover[1]===0xd8&&
           cover.at(-2)===0xff&&cover.at(-1)===0xd9){
          result.artwork=cover.toString('base64');
        }
      }
    }catch{
      // Metadata remains useful when artwork is unsupported.
    }

    return result;
  }finally{
    await rm(directory,{recursive:true,force:true});
  }
}
