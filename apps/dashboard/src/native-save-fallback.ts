// SPDX-License-Identifier: AGPL-3.0-only
import {parseViewerWrite} from './offline-viewer-reads.ts';
import {resetUnavailable} from './reset-file-scope.ts';

type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;

// A lost acknowledgement must use the same digest-guarded outbox as an
// intentional offline save. Do not retry arbitrary API writes here.
export function saveThroughOutage(online:Request,local:Request|undefined,
  currentDigest:(id:string)=>string|undefined,connectionLost?:()=>Promise<void>):Request{
  if(!local||!connectionLost)return online;
  return async(path,data,method,signal)=>{
    try{return await online(path,data,method,signal);}
    catch(error){
      const edit=parseViewerWrite(path,data,method);
      if(!edit||signal?.aborted||!resetUnavailable(error)||!edit.baseSha256||
        currentDigest(edit.id)!==edit.baseSha256)throw error;
      const result=await local(path,data,method,signal);
      if(result?.queued!==true)throw error;
      void connectionLost().catch(()=>{});
      return result;
    }
  };
}
