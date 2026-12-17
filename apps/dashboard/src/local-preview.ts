// SPDX-License-Identifier: AGPL-3.0-only
// Only preview content classified by the account API. Never navigate to an
// arbitrary downloaded document or interpret saved markup as HTML.
export function localPreview(kind:string|undefined,name:string,size:number){
  const suffix=name.split('.').pop()?.toLowerCase()??'';
  if(size>=0&&size<=1024*1024){
    if(kind==='spreadsheets'&&suffix==='csv')return 'text/csv';
    if(kind==='spreadsheets'&&suffix==='tsv')return 'text/tab-separated-values';
    if(kind==='presentations'&&/\.slides\.md$/i.test(name))return 'text/markdown';
  }
  if(kind==='pdfs')return 'application/pdf';
  if((kind==='notes'||kind==='code')&&size<=1024*1024)return 'text/plain';
  if(kind==='music'||kind==='recordings'){
    switch(suffix){
      case 'mp3':return 'audio/mpeg';
      case 'm4a':return 'audio/mp4';
      case 'ogg':return 'audio/ogg';
      case 'aac':return 'audio/aac';
      case 'flac':return 'audio/flac';
      case 'wav':return 'audio/wav';
    }
  }
  if(kind==='photos'){
    switch(suffix){
      case 'png':case 'webp':case 'gif':case 'avif':case 'heic':return 'image/'+suffix;
      case 'jpg':case 'jpeg':return 'image/jpeg';
      case 'mp4':case 'm4v':return 'video/mp4';
      case 'mov':return 'video/quicktime';
      case 'webm':return 'video/webm';
    }
  }
  return null;
}
