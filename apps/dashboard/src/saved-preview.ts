// SPDX-License-Identifier: AGPL-3.0-only
import type {ApplicationPackageInfo,VectorPreview,ZipEntry} from './media-library';
import type {DocumentPage} from './library-document';

export type SavedPreview=
  |{type:'document';pages:DocumentPage[]}
  |{type:'vector';image:VectorPreview}
  |{type:'apps';info:ApplicationPackageInfo}
  |{type:'zip';entries:ZipEntry[];total:number;documentText?:string};

export const renderedMime='application/x-xid-rendered';
export async function collectPreview(kind:string,name:string,request:(query:string)=>Promise<any>):Promise<SavedPreview|undefined>{
  // Keep the original downloadable even when the preview service cannot
  // interpret a file. Never extract archives or run markup on the client.
  if(/\.(csv|tsv|slides\.md)$/i.test(name))return;
  const max=1024*1024-256;
  try{
    let preview:SavedPreview;
    if(kind==='apps')preview={type:'apps',info:await request('appInfo=1')};
    else if(kind==='vector'){
      const image=await request('vector=1&raster=1');
      if(image.mime!=='image/png')return;
      preview={type:'vector',image};
    }else if(kind==='zip'){
      const {entries,total,documentText}=await request('zip=1');
      if(!Array.isArray(entries))return;
      preview={type:'zip',entries,total,documentText};
    }else if(['presentations','spreadsheets','models'].includes(kind)){
      const pages:DocumentPage[]=[];
      let remaining=max;
      let count=1;
      for(let page=0;page<count;page++){
        const data=await request('document=1&page='+page);
        if(page===0){
          count=kind==='presentations'?data.count:kind==='spreadsheets'?data.sheets?.length:1;
          if(!Number.isSafeInteger(count)||count<1||count>64)return;
        }
        if(kind==='presentations'&&data.slide!==page||kind==='spreadsheets'&&data.sheet!==page||
          kind==='models'&&!Array.isArray(data.triangles))return;
        remaining-=JSON.stringify(data).length;
        if(remaining<0)return;
        pages.push(data);
      }
      preview={type:'document',pages};
    }else return;
    if(JSON.stringify(preview).length<=max)return preview;
  }catch{return;}
}

// Store only a bounded JPEG. Camera location and other preview metadata stay out.
export async function collectThumbnail(kind:string,request:(query:string)=>Promise<any>){
  if(!['photos','pdfs','music','recordings','code','notes','models','zip','vector','presentations','spreadsheets'].includes(kind))return;
  try{
    const {preview}=await request(kind==='photos'?'preview=1':'thumbnail=1');
    if(typeof preview==='string'&&preview.length<=256*1024&&/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(preview))return preview;
  }catch{/* An unavailable renderer must never prevent keeping the original. */}
}
