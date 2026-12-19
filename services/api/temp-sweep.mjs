// SPDX-License-Identifier: AGPL-3.0-only
// Media processing writes decrypted originals to private mkdtemp directories
// and removes them in `finally`. A crash or kill skips that cleanup, so sweep
// leftovers that are older than any processing run could take.
import {lstat,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export const mediaTempPrefixes=['xid-media-','xid-heic-','xid-audio-metadata-'];
// The longest media job (a video re-encode) times out after two minutes.
export const mediaTempMaxAge=15*60_000;

export async function sweepMediaTemp({directory=tmpdir(),now=Date.now(),maxAge=mediaTempMaxAge,uid=process.getuid?.()}={}){
  let names;
  try{names=await readdir(directory);}catch{return [];}
  const removed=[];
  for(const name of names){
    if(!mediaTempPrefixes.some(prefix=>name.startsWith(prefix)&&/^[a-zA-Z0-9]{6}$/.test(name.slice(prefix.length))))continue;
    const path=join(directory,name);
    try{
      const info=await lstat(path);
      // Only real directories this process's user created, never links.
      if(!info.isDirectory()||info.isSymbolicLink()||(uid!==undefined&&info.uid!==uid))continue;
      if(now-info.mtimeMs<maxAge)continue;
      await rm(path,{recursive:true,force:true});
      removed.push(name);
    }catch{}
  }
  return removed;
}
