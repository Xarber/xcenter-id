// SPDX-License-Identifier: AGPL-3.0-only
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';

export function parseDesktopPreferences(value){
  return {
    runInBackground:typeof value?.runInBackground==='boolean'?value.runInBackground:true,
    finderEnabled:typeof value?.finderEnabled==='boolean'?value.finderEnabled:true,
    autoCheck:value?.autoCheck!==false,
    autoDownload:value?.autoDownload!==false,
    requestedUpdate:typeof value?.requestedUpdate==='string'&&
      /^[a-f0-9]{64}$/.test(value.requestedUpdate)?value.requestedUpdate:null,
  };
}
export async function readDesktopPreferences(path){
  try{return parseDesktopPreferences(JSON.parse(await readFile(path,'utf8')));}
  catch{return parseDesktopPreferences(null);}
}
export async function saveDesktopPreferences(path,value){
  const temporary=path+'.'+randomUUID();
  await writeFile(temporary,JSON.stringify(parseDesktopPreferences(value)),{mode:0o600,flag:'wx'});
  try{await rename(temporary,path);}finally{await unlink(temporary).catch(()=>{});}
}
