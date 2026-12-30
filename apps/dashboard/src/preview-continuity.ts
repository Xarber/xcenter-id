// SPDX-License-Identifier: AGPL-3.0-only
import type {LibraryKind} from './media-library';

type FileIdentity={id:string;size:number;sha256?:string;libraryKind?:LibraryKind;favorite?:boolean};
type Directory={id:string;kind?:LibraryKind|'folder';secure?:boolean;hidden?:boolean};

// A reconnect bookmark never contains file contents, names, credentials,
// URLs, an API client or callbacks belonging to the previous access scope.
export type PreviewBookmark={
  owner:string;path:string[];id:string;size:number;sha256:string;
  kind:LibraryKind;standalone:boolean;favorites:boolean;playing?:boolean;
};
export function bookmark(owner:string|undefined,path:readonly string[],file:FileIdentity|undefined,
  kind:LibraryKind,standalone:boolean,favorites=false):PreviewBookmark|undefined{
  if(!owner||!file?.id||!file.sha256||!/^[a-f0-9]{64}$/i.test(file.sha256)||
    !Number.isSafeInteger(file.size)||file.size<0||kind==='library')return;
  return {owner,path:[...path],id:file.id,size:file.size,sha256:file.sha256,kind,standalone,favorites};
}

export function resumeFile<T extends FileIdentity>(anchor:PreviewBookmark,owner:string|undefined,
  page:{breadcrumbs:readonly Directory[];files:readonly T[]},available?:(file:T)=>boolean):T|undefined{
  const path=page.breadcrumbs;
  if(!owner||owner!==anchor.owner||path.length!==anchor.path.length||
    path.some((d,index)=>d.secure||d.hidden||d.id!==anchor.path[index]))return;
  const file=page.files.find(row=>row.id===anchor.id);
  if(!file||file.size!==anchor.size||file.sha256!==anchor.sha256||
    (anchor.favorites&&!file.favorite)||available&&!available(file))return;
  const kind=path.at(-1)?.kind;
  if(anchor.standalone?(kind&&kind!=='folder'||file.libraryKind!==anchor.kind):kind!==anchor.kind)return;
  return file;
}
