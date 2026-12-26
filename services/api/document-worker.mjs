// SPDX-License-Identifier: AGPL-3.0-only
import {parentPort} from 'node:worker_threads';
import {presentationPreview,workbookPreview} from './office-library.mjs';
import {renderModel} from './textured-model.mjs';
import {vectorPreview} from './vector-library.mjs';
import {thumbnail} from './library-thumbnail.mjs';

// No database handles, session details, file paths or account keys cross this
// boundary. Only one request per worker. Original input bytes are disposable.
async function render(bytes,{kind,name,page,raster,thumb,mime}){
  if(thumb)return thumbnail(bytes,name,kind,mime);
  switch(kind){
    case 'spreadsheets':return workbookPreview(bytes,name,page);
    case 'presentations':return presentationPreview(bytes,page,name);
    case 'models':return renderModel(bytes,name);
    case 'vector':return vectorPreview(bytes,raster);
    default:throw Error('Unsupported document.');
  }
}
parentPort.on('message',async({input,options})=>{
  const bytes=Buffer.from(input);
  try{
    const value=await render(bytes,options);
    parentPort.postMessage({ok:true,value});
  }catch{
    // Do not surface or log parser errors containing any document contents.
    parentPort.postMessage({ok:false});
  }finally{
    bytes.fill(0);
  }
});
