// SPDX-License-Identifier: AGPL-3.0-only
// Kept downloads whose server version has moved on: after an offline edit
// syncs, after an online save, or after a change on another device. They are
// fetched again on the next sync so a later offline visit shows the current
// text instead of an old copy that would turn the next offline edit into a
// conflict. Only plain file downloads are compared: music can be stored as a
// rendered copy whose checksum never matches the listing.
type KeptCopy={id:string;folder:string|null;sha256:string;storage?:string;rendered?:boolean};
type Listing={folder:string|null;files:readonly {id:string;sha256?:string}[]};

const stale=new Set<string>();

export function markStaleCopies(owner:string,files:readonly string[]){
  for(const id of files)stale.add(owner+'/'+id);
}

// Compare a fresh listing with the kept downloads of the same folder.
export function markChangedCopies(owner:string,listing:Listing,kept:readonly KeptCopy[]){
  const current=new Map(listing.files.map(file=>[file.id,file.sha256]));
  for(const copy of kept){
    if(copy.storage!=='file'||copy.rendered||copy.folder!==listing.folder)continue;
    const sha256=current.get(copy.id);
    if(sha256&&sha256!==copy.sha256)stale.add(owner+'/'+copy.id);
  }
}

// Download each stale copy again; ones that fail stay marked for next time.
export async function refreshStaleCopies<T extends KeptCopy>(owner:string,kept:()=>Promise<readonly T[]>,
  download:(copy:T)=>Promise<unknown>,live:()=>boolean){
  const mine=[...stale].filter(key=>key.startsWith(owner+'/'));
  if(!mine.length)return 0;
  const copies=await kept();
  let refreshed=0;
  for(const key of mine){
    if(!live())break;
    const copy=copies.find(item=>owner+'/'+item.id===key);
    try{
      if(copy){await download(copy);refreshed++;}
      stale.delete(key);
    }catch{}
  }
  return refreshed;
}
