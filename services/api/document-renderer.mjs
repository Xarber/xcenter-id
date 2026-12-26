// SPDX-License-Identifier: AGPL-3.0-only
import {Worker} from 'node:worker_threads';
import {officePreviewLimit} from './office-library.mjs';
import {modelPreviewLimit} from './model-library.mjs';
import {vectorLimit} from './vector-library.mjs';

const limits=new Map([
  ['spreadsheets',officePreviewLimit],['presentations',officePreviewLimit],
  ['models',modelPreviewLimit],['vector',vectorLimit]
]);
export const supportsDocument=kind=>limits.has(kind);
export const documentLimit=kind=>limits.get(kind)??0;

export function documentRequest(query,kind){
  const vector=kind==='vector';
  if(!supportsDocument(kind)||query.get(vector?'vector':'document')!=='1')return null;
  return {
    options:{kind,page:vector?0:Number(query.get('page')??0),raster:vector&&query.get('raster')==='1'},
    limit:documentLimit(kind),
    tooLarge:vector?'Vector preview is limited to 1 MB.':'This file exceeds the preview limit.',
    failure:vector?'This drawing uses unsupported features or cannot be previewed safely. The original file is available for download.':
      'This document cannot be previewed. Use Download to open the original.'
  };
}

// reserveRender owns admission and fairness. Never queue plaintext here.
// Keep parser startup off the request thread, then retire workers after a lull.
export function createDocumentRenderer({idleMs=20_000,timeoutMs=15_000}={}){
  const workers=new Set();
  function retire(slot){
    if(slot.stop)return slot.stop;
    clearTimeout(slot.idle);
    slot.stop=slot.worker.terminate();
    return slot.stop;
  }
  function acquire(){
    for(const slot of workers)if(!slot.stop&&!slot.current){
      clearTimeout(slot.idle);
      slot.worker.ref();
      return slot;
    }
    if(workers.size>=2)throw Error('Document renderer busy.');
    const worker=new Worker(new URL('./document-worker.mjs',import.meta.url),{
      env:{},execArgv:[],resourceLimits:{maxOldGenerationSizeMb:144,maxYoungGenerationSizeMb:16}
    });
    const slot={worker};
    workers.add(slot);
    worker.on('error',()=>{void retire(slot);});
    worker.on('messageerror',()=>{void retire(slot);});
    worker.once('exit',()=>{
      workers.delete(slot);
      clearTimeout(slot.idle);
      slot.current?.(null);
    });
    worker.on('message',result=>{
      if(!slot.current||slot.stop)return;
      worker.unref();
      slot.idle=setTimeout(()=>{void retire(slot);},idleMs).unref();
      slot.current(result);
    });
    return slot;
  }
  return async function render(bytes,{kind,name,page=0,raster=false,thumb=false,mime},response){
    if(!supportsDocument(kind)||!Buffer.isBuffer(bytes)||bytes.length>documentLimit(kind)||
       typeof name!=='string'||!Number.isSafeInteger(page)||page<0)
      throw Error('Unsupported document.');
    // Copy only the exact byte range. Never transfer an entire shared slab
    // or detach a buffer that might still back another open request.
    for(const slot of workers)if(slot.stop)await slot.stop;
    if(response?.destroyed||response?.writableEnded)throw Error('Document unavailable.');
    const slot=acquire();
    const input=Uint8Array.from(bytes).buffer;
    return new Promise((resolve,reject)=>{
      const cancel=()=>{void retire(slot);};
      const timer=setTimeout(cancel,timeoutMs);
      response?.once('close',cancel);
      slot.current=result=>{
        clearTimeout(timer);
        response?.off('close',cancel);
        slot.current=null;
        if(!result?.ok)return reject(Error('Document unavailable.'));
        resolve(thumb&&result.value?Buffer.from(result.value):result.value);
      };
      try{
        slot.worker.postMessage({input,options:{kind,name,page,raster,thumb,mime}},[input]);
      }catch{
        void retire(slot);
      }
    });
  };
}

export const renderDocument=createDocumentRenderer();
