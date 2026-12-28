// SPDX-License-Identifier: AGPL-3.0-only
import {execFile} from 'node:child_process';
import {desktopNavigation} from './navigation.mjs';

const validId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value);
function run(binary,request,signal){
  return new Promise((resolve,reject)=>{
    const process=execFile(binary,[],{timeout:170000,maxBuffer:16384,signal},(error,stdout)=>{
      if(error?.code===3||error?.code==='ENOENT')return resolve(null);
      if(error)return reject(new Error('Local summary failed'));
      resolve(stdout.trim());
    });
    process.stdin?.on('error',()=>{}); // Early exit is handled by the callback.
    process.stdin?.end(JSON.stringify(request));
  });
}

// Never pass input to a shell, launch a model downloader, read files supplied
// by the page, or make this bridge available to a second window or iframe.
export function createDesktopSummary({binary,currentWindow,generate=run}){
  let active;
  function trusted(event){
    const target=currentWindow();
    if(!target||target.isDestroyed())return false;
    const owner=target.webContents;
    return event.sender===owner&&!!event.senderFrame&&event.senderFrame===owner.mainFrame&&
      desktopNavigation(event.senderFrame.url)&&desktopNavigation(owner.getURL());
  }
  function stop(owner){
    if(active&&active.owner===owner){
      active.controller.abort();
      active=null;
    }
  }
  return {
    async generate(event,id,notes,language){
      if(!trusted(event)||!validId(id)||typeof notes!=='string'||!notes.trim()||notes.length>1400||
        !['en','it','fr','de','es','pt'].includes(language))return null;
      if(active)throw Error('Local summary busy');
      const job={id,owner:event.sender,controller:new AbortController()};
      active=job;
      try{
        const text=await generate(binary,{notes,language},job.controller.signal);
        return active===job&&trusted(event)?text:null;
      }finally{
        if(active===job)active=null;
      }
    },
    cancel(event,id){if(trusted(event)&&id===active?.id)stop(event.sender);},
    stop,
  };
}
