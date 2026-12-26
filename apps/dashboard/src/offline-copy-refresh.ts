// SPDX-License-Identifier: AGPL-3.0-only
// Kept downloads whose server version has moved on: after an offline edit
// syncs, after an online save, or after a change on another device. They are
// fetched again on the next sync so a later offline visit shows the current
// text instead of an old copy that would turn the next offline edit into a
// conflict. Only plain file downloads are compared: music can be stored as a
// transcoded copy whose checksum never matches the listing.
type KeptCopy={id:string;folder:string|null;sha256:string;storage?:string};
type Listing={folder:string|null;files:readonly {id:string;sha256?:string}[]};

// A copy that cannot be stored (over the device quota, too large) is given up
// after a few syncs instead of being downloaded again every minute. A later
// change marks it again. Marks are in memory; after a restart the background
// listing refresh marks changed copies again.
const maximumAttempts=3;
const stale=new Map<string,number>();
const listeners=new Set<(owner:string)=>void>();

export function markStaleCopies(owner:string,files:readonly string[]){
  for(const id of files)stale.set(owner+'/'+id,0);
}

// Compare a fresh listing with the kept downloads of the same folder.
export function markChangedCopies(owner:string,listing:Listing,kept:readonly KeptCopy[]){
  const current=new Map(listing.files.map(file=>[file.id,file.sha256]));
  for(const copy of kept){
    if(copy.storage!=='file'||copy.folder!==listing.folder)continue;
    const sha256=current.get(copy.id),key=owner+'/'+copy.id;
    if(sha256&&sha256!==copy.sha256&&!stale.has(key))stale.set(key,0);
  }
}

// Download lists reload when copies were replaced behind them.
export function onCopiesRefreshed(listener:(owner:string)=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}

export function downloadsUpdated(owner:string){
  for(const listener of [...listeners]){try{listener(owner);}catch{}}
}

// Download each stale copy again. `busy` defers the rest to the next sync
// (for example while the user's own download is running).
export async function refreshStaleCopies<T extends KeptCopy>(owner:string,kept:()=>Promise<readonly T[]>,
  download:(copy:T)=>Promise<unknown>,live:()=>boolean,busy:()=>boolean=()=>false){
  const mine=[...stale.keys()].filter(key=>key.startsWith(owner+'/'));
  if(!mine.length)return 0;
  const copies=await kept();
  let refreshed=0;
  for(const key of mine){
    if(!live()||busy())break;
    const copy=copies.find(item=>owner+'/'+item.id===key);
    try{
      if(copy){await download(copy);refreshed++;}
      stale.delete(key);
    }catch{
      const attempts=(stale.get(key)??0)+1;
      if(attempts>=maximumAttempts)stale.delete(key);else stale.set(key,attempts);
    }
  }
  if(refreshed)downloadsUpdated(owner);
  return refreshed;
}
