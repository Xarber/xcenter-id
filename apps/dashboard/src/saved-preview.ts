// SPDX-License-Identifier: AGPL-3.0-only
import type {ApplicationPackageInfo,VectorPreview,ZipEntry} from './media-library';
import type {DocumentPage} from './library-document';

import type {LyricDocument} from './lyrics-player';

export type SavedAudio={type:'music';details:{title?:string;artist?:string;album?:string;artwork?:string};lyrics?:LyricDocument};
export type SavedPreview=
  |SavedAudio
  |{type:'document';pages:DocumentPage[]}
  |{type:'vector';image:VectorPreview}
  |{type:'apps';info:ApplicationPackageInfo}
  |{type:'zip';entries:ZipEntry[];total:number;documentText?:string};

export const renderedMime='application/x-xid-rendered';
// The file download has a separate quota. Pages either fit as a complete
// rendition or are omitted, so navigation never leads into a partial deck.
export const maxPreviewBytes=8*1024*1024;
const maxOwnerPreviews=128*1024*1024;
const encodedSize=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
type Cost={id:string;rendered?:boolean;previewBytes?:number};
export function fitsSavedPreview(tracks:Cost[],id:string,bytes:number){
  if(!Number.isSafeInteger(bytes)||bytes<=0||bytes>maxPreviewBytes)return false;
  let total=bytes;
  for(const entry of tracks){
    if(entry.id===id||!entry.rendered)continue;
    const cost=entry.previewBytes;
    // Older versions limited JSON by UTF-16 length. Budget up to three
    // UTF-8 bytes per code unit until the download is refreshed.
    total+=cost===undefined?3*1024*1024:
      Number.isSafeInteger(cost)&&cost>0&&cost<=maxPreviewBytes?cost:maxPreviewBytes;
    if(total>maxOwnerPreviews)return false;
  }
  return true;
}
export async function collectPreview(kind:string,name:string,request:(query:string)=>Promise<any>):Promise<SavedPreview|undefined>{
  // Keep the original downloadable even when the preview service cannot
  // interpret a file. Never extract archives or run markup on the client.
  if(/\.(csv|tsv|slides\.md)$/i.test(name))return;
  const max=maxPreviewBytes-256;
  try{
    let preview:SavedPreview;
    if(kind==='music'){
      const [tags,document]=await Promise.all(['audioMetadata=1','lyrics=1'].map(async part=>{
        try{return await request(part);}catch{return null;}
      }));
      const label=(value:unknown)=>typeof value==='string'?value.slice(0,300):undefined;
      const artwork=typeof tags?.artwork==='string'&&tags.artwork.length<=352000&&/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(tags.artwork)?tags.artwork:undefined;
      const lyrics=Array.isArray(document?.lyrics?.lines)&&JSON.stringify(document.lyrics).length<=256*1024?document.lyrics:undefined;
      preview={type:'music',details:{title:label(tags?.title),artist:label(tags?.artist),album:label(tags?.album),artwork},lyrics};
    }else if(kind==='apps')preview={type:'apps',info:await request('appInfo=1')};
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
      let sheetNames:string|undefined;
      for(let page=0;page<count;page++){
        const data=await request('document=1&page='+page);
        if(page===0){
          count=kind==='presentations'?data.count:kind==='spreadsheets'?data.sheets?.length:1;
          const limit=kind==='presentations'?200:kind==='spreadsheets'?100:1;
          if(!Number.isSafeInteger(count)||count<1||count>limit)return;
          if(kind==='spreadsheets')sheetNames=JSON.stringify(data.sheets);
        }
        if(kind==='presentations'&&(data.slide!==page||data.count!==count)||
          kind==='spreadsheets'&&(data.sheet!==page||!Array.isArray(data.sheets)||JSON.stringify(data.sheets)!==sheetNames)||
          kind==='models'&&!Array.isArray(data.triangles))return;
        remaining-=encodedSize(data);
        if(remaining<0)return;
        pages.push(data);
      }
      preview={type:'document',pages};
    }else return;
    if(encodedSize(preview)<=max)return preview;
  }catch{return;}
}

// Store only a bounded JPEG. Camera location and other preview metadata stay out.
export async function collectThumbnail(kind:string,request:(query:string)=>Promise<any>){
  if(!['photos','pdfs','music','recordings','code','notes','models','zip','vector','presentations','spreadsheets','apps'].includes(kind))return;
  try{
    const {preview}=await request(kind==='photos'?'preview=1':'thumbnail=1');
    if(typeof preview==='string'&&preview.length<=256*1024&&/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(preview))return preview;
  }catch{/* An unavailable renderer must never prevent keeping the original. */}
}
