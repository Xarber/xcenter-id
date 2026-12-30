// SPDX-License-Identifier: AGPL-3.0-only
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {fileDownloadHeaders} from './file-input.mjs';
import {encryptedStream,exportIdentity} from './sealed-stream.mjs';

export async function sendServiceExport({res,headers,key,client,name,size,chunks,live}){
  const identity=await exportIdentity(key,'service',client);
  const stream=await encryptedStream(identity,chunks);
  try{
    if(res.destroyed||!await live()){
      await stream.cancel().catch(()=>{});
      if(!res.destroyed)res.writeHead(403,{'Cache-Control':'no-store'}).end();
      return;
    }
    res.writeHead(200,{...headers,...fileDownloadHeaders(name+'.age',stream.size(size))});
    await pipeline(Readable.fromWeb(stream),res);
  }catch(error){
    await stream.cancel().catch(()=>{});
    if(!res.headersSent)throw error;
    res.destroy();
  }
}
