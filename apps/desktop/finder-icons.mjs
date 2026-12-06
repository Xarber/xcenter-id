// SPDX-License-Identifier: AGPL-3.0-only
// Native Finder aliases live only for the current mount; cloud data is never copied.
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const helper=process.resourcesPath&&!process.defaultApp?join(process.resourcesPath,'xid-icon'):fileURLToPath(new URL('./macos/xid-icon',import.meta.url));
const limit=2*1024*1024;
export async function loadIcon(request,icon){
  if(!icon||typeof icon!=='string')return null;
  let png;
  if(/^\/public\/app-icons\/[A-Za-z0-9_-]+\?v=[a-f0-9]+$/.test(icon)){
    const response=await request(icon,{signal:AbortSignal.timeout(8000)});
    const chunks=[];let length=0;
    for await(const chunk of response.body){length+=chunk.length;if(length>limit)return null;chunks.push(chunk);}
    png=Buffer.concat(chunks);
  }else if(icon.length<Math.ceil(limit/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(icon))png=Buffer.from(icon,'base64');
  return png?.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?png.toString('base64'):null;
}
export async function nativeFinderIcon({target,destination,icon,kind='alias',fallback,clear=false}){
  return new Promise((resolve,reject)=>{
    const child=spawn(helper,[],{stdio:['pipe','ignore','ignore']});
    const timer=setTimeout(()=>child.kill(),15000);
    child.on('error',reject);
    child.on('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(new Error('Could not create a Finder shortcut.'));});
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({target,destination,icon,kind,fallback,clear}));
  });
}
export function createFinderShortcuts(request){
  let directory,closed=false;
  let pending=Promise.resolve();
  return {
    async refresh(volume,entries){
      const work=pending.then(async()=>{
        if(closed)throw new Error('Finder disconnected.');
        directory??=await mkdtemp(join(tmpdir(),'xid-app-shortcuts-'));
        const old=join(directory,'App containers');
        await rm(old,{recursive:true,force:true});
        await mkdir(old,{mode:0o700});
        for(const entry of entries){
          if(closed)throw new Error('Finder disconnected.');
          const icon=await loadIcon(request,entry.icon).catch(()=>null);
          await nativeFinderIcon({target:join(volume,entry.name),destination:join(old,entry.name),icon});
        }
        return old;
      });
      pending=work.catch(()=>{});
      return work;
    },
    async close(){closed=true;await pending;if(directory)await rm(directory,{recursive:true,force:true});}
  };
}
