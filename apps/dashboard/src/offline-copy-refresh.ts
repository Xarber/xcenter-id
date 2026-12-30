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
type Change={attempts:number;digest?:string};
const stale=new Map<string,Change>();
const pending=new Set<(owner:string)=>void>();
const running=new Set<string>();

// Wake only the copy worker for this account, without running the upload,
// mail or calendar queues. Coalesce folder-by-folder index refreshes.
const onIdle=new Set<(owner:string)=>void>();
export function watchChangedCopies(owner:string,refresh:()=>Promise<unknown>){
  let timer:ReturnType<typeof setTimeout>|undefined,closed=false;
  const signal=(changed:string)=>{
    if(changed!==owner||closed||timer!==undefined)return;
    timer=setTimeout(()=>{
      timer=undefined;
      if(running.has(owner)){onIdle.add(whenIdle);return;}
      if(!closed)void refresh().catch(()=>{});
    },80);
  };
  const whenIdle=(finished:string)=>{
    if(finished!==owner)return;
    onIdle.delete(whenIdle);
    signal(owner);
  };
  pending.add(signal);
  return ()=>{
    closed=true;pending.delete(signal);onIdle.delete(whenIdle);
    if(timer!==undefined)clearTimeout(timer);
  };
}
const listeners=new Set<(owner:string)=>void>();

export function markStaleCopies(owner:string,files:readonly string[]){
  for(const id of files)stale.set(owner+'/'+id,{attempts:0});
}

// Compare a fresh listing with the kept downloads of the same folder.
export function markChangedCopies(owner:string,listing:Listing,kept:readonly KeptCopy[]){
  const current=new Map(listing.files.map(file=>[file.id,file.sha256]));
  let changed=false;
  for(const copy of kept){
    if(copy.storage!=='file'||copy.folder!==listing.folder)continue;
    const sha256=current.get(copy.id),key=owner+'/'+copy.id;
    if(sha256&&sha256!==copy.sha256&&stale.get(key)?.digest!==sha256){
      stale.set(key,{attempts:0,digest:sha256});changed=true;
    }
  }
  if(changed)for(const signal of pending)signal(owner);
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
  if(running.has(owner)||!live())return 0;
  const mine=[...stale].filter(([key])=>key.startsWith(owner+'/'));
  if(!mine.length)return 0;
  running.add(owner);
  let refreshed=0;
  try{
    const copies=await kept();
    if(!live())return 0;
    const byId=new Map(copies.map(item=>[owner+'/'+item.id,item]));
    for(const [key,change] of mine){
      if(!live()||busy())break;
      if(stale.get(key)!==change)continue;
      const copy=byId.get(key);
      try{
        if(copy&&(!change.digest||change.digest!==copy.sha256)){
          await download(copy);refreshed++;
        }
        // A later edit may have arrived while this download was in flight.
        if(stale.get(key)===change)stale.delete(key);
      }catch{
        if(live()&&stale.get(key)===change&&++change.attempts>=maximumAttempts)stale.delete(key);
      }
    }
    if(refreshed&&live())downloadsUpdated(owner);
    return refreshed;
  }finally{
    running.delete(owner);
    for(const wake of onIdle)wake(owner);
  }
}
