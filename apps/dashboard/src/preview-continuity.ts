// SPDX-License-Identifier: AGPL-3.0-only
import type {LibraryKind} from './media-library';

type FileIdentity={id:string;size:number;sha256?:string;libraryKind?:LibraryKind;favorite?:boolean};
type Directory={id:string;kind?:LibraryKind|'folder';secure?:boolean;hidden?:boolean};
export type QueuedRevision={id:string;base:string;size:number;sha256:string};
export type ReaderRevision=Pick<QueuedRevision,'id'|'size'|'sha256'>;

// One settlement per transition to an authenticated online session. Only an
// open, locally edited document waits. A hung upload can't trap navigation.
export function editReplay(){
  let settle!:(ids:readonly string[])=>void;
  const completed=new Promise<readonly string[]>(resolve=>{settle=resolve;});
  return {
    settle,
    async applied(id:string,timeout=5000){
      let timer:ReturnType<typeof setTimeout>|undefined;
      try{
        const deadline=new Promise<false>(resolve=>{timer=setTimeout(()=>resolve(false),timeout);});
        return await Promise.race([completed.then(ids=>ids.includes(id)),deadline]);
      }finally{clearTimeout(timer);}
    }
  };
}

// A confirmed read can finish after the directory response, particularly
// while a previous edit is being replayed. Keep the two toolbar identities
// (download state and return bookmark) tied to what is actually on screen.
export function displayedRevision<T extends FileIdentity>(item:T,read?:ReaderRevision):T{
  return read&&item.id===read.id&&item.sha256!==read.sha256&&/^[a-f0-9]{64}$/.test(read.sha256)&&
    Number.isSafeInteger(read.size)&&read.size>=0?{...item,size:read.size,sha256:read.sha256}:item;
}

// A reconnect bookmark never contains file contents, names, credentials,
// URLs, an API client or callbacks belonging to the previous access scope.
export type PreviewBookmark={
  owner:string;path:string[];id:string;size:number;sha256:string;
  kind:LibraryKind;standalone:boolean;favorites:boolean;playing?:boolean;queued?:QueuedRevision;
};
export function bookmark(owner:string|undefined,path:readonly string[],file:FileIdentity|undefined,
  kind:LibraryKind,standalone:boolean,favorites=false,queued?:QueuedRevision):PreviewBookmark|undefined{
  if(!owner||!file?.id||!file.sha256||!/^[a-f0-9]{64}$/i.test(file.sha256)||
    !Number.isSafeInteger(file.size)||file.size<0||kind==='library')return;
  const saved=queued&&!standalone&&path.length&&queued.id===file.id&&queued.base===file.sha256&&
    Number.isSafeInteger(queued.size)&&queued.size>=0&&/^[a-f0-9]{64}$/.test(queued.sha256)?
    {id:file.id,base:file.sha256,size:queued.size,sha256:queued.sha256}:undefined;
  return {owner,path:[...path],id:file.id,size:file.size,sha256:file.sha256,kind,standalone,favorites,
    ...(saved?{queued:saved}:{})};
}

export function resumeFile<T extends FileIdentity>(anchor:PreviewBookmark,owner:string|undefined,
  page:{breadcrumbs:readonly Directory[];files:readonly T[]},available?:(file:T)=>boolean):T|undefined{
  const path=page.breadcrumbs;
  if(!owner||owner!==anchor.owner||path.length!==anchor.path.length||
    path.some((d,index)=>d.secure||d.hidden||d.id!==anchor.path[index]))return;
  const file=page.files.find(row=>row.id===anchor.id);
  if(!file||(anchor.favorites&&!file.favorite)||available&&!available(file))return;
  // Replay can finish before the listing comes back. Accept only the original
  // revision or exactly the bytes this reader saved to its encrypted outbox.
  const same=file.size===anchor.size&&file.sha256===anchor.sha256;
  const queued=anchor.queued;
  if(!same&&(available||!queued||queued.id!==file.id||queued.base!==anchor.sha256||
    file.sha256!==queued.sha256||file.size!==queued.size))return;
  const kind=path.at(-1)?.kind;
  if(anchor.standalone?(kind&&kind!=='folder'||file.libraryKind!==anchor.kind):kind!==anchor.kind)return;
  return file;
}
