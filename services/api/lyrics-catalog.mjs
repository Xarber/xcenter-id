// SPDX-License-Identifier: AGPL-3.0-only
import {lyricsLimit,parseLyrics} from './music-lyrics.mjs';

export function configureLyricsCatalog(env=process.env,fetcher=fetch){
  const endpoint=env.XID_LYRICS_CATALOG_URL;
  const provider=env.XID_LYRICS_CATALOG_NAME?.trim();
  if(!endpoint||!provider||provider.length>80||env.XID_LYRICS_CATALOG_DISPLAY_APPROVED!=='1')return null;
  let url;
  try{url=new URL(endpoint);}catch{return null;}
  if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password)return null;
  const token=env.XID_LYRICS_CATALOG_TOKEN;
  const maximum=lyricsLimit*2;
  const equal=(left,right)=>typeof left==='string'&&left.normalize('NFKC').trim().toLowerCase()===
    right.normalize('NFKC').trim().toLowerCase();

  return {
    provider,
    async lookup({title,artist}){
      if(!title||!artist)return null;
      const response=await fetcher(url,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
        headers:{'content-type':'application/json',accept:'application/json',...(token?{authorization:'Bearer '+token}:{})},
        body:JSON.stringify({title,artist}),
      });
      if(response.status===404){await response.body?.cancel();return null;}
      if(!response.ok||!response.body||!/^(application\/json)(?:;|$)/i.test(response.headers.get('content-type')??'')||
        Number(response.headers.get('content-length'))>maximum){
        await response.body?.cancel();
        throw new Error('Lyrics catalog temporarily unavailable.');
      }
      const chunks=[];
      let size=0;
      for await(const chunk of response.body){
        size+=chunk.byteLength;
        if(size>maximum)throw new Error('Lyrics catalog response exceeds its limit.');
        chunks.push(chunk);
      }
      const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)));
      if(!equal(result.title,title)||!equal(result.artist,artist))return null;
      return {...parseLyrics(result.content,result.format),source:'catalog',provider};
    },
  };
}
