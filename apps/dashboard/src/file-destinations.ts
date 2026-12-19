import {accountMessage} from './account-locale';
import {
  isLibraryKind,
  isFolderEligibleForUpload,
  type LibraryKind
} from './media-library';

export type FolderDestination={
  id:string;
  name:string;
  parent:string|null;
  kind?:string|null;
  secure?:boolean;
  hidden?:boolean;
};

export type DestinationItem={
  id?:string;
  folder?:boolean;
  libraryKind?:LibraryKind|null;
};

export type DestinationPickerProps={
  folders:FolderDestination[];
  items:DestinationItem[];
  current?:string|null;
  incoming?:boolean;
  busy?:boolean;
  actionLabel?:string;
  onConfirm:(id:string|null)=>void;
  onCancel?:()=>void;
};

export function destinationLabels(folders:FolderDestination[],excluded?:string|readonly string[]){
  const excludedIds=new Set(typeof excluded==='string'?[excluded]:excluded);
  const byId=new Map(folders.map(folder=>[folder.id,folder]));
  return folders.flatMap(folder=>{
    const labels=[];
    let node:FolderDestination|undefined=folder;
    while(node&&labels.length<8){
      if(excludedIds.has(node.id))return [];
      labels.unshift(node.name);
      node=node.parent?byId.get(node.parent):undefined;
    }
    return [{id:folder.id,label:labels.join(' / ')}];
  }).sort((left,right)=>left.label.localeCompare(right.label));
}


/** Prefer the actual server-detected file classification. */
export function destinationFile(
  item:{id:string;folder?:boolean},
  sourceKind?:string|null
):DestinationItem{
  if(item.folder)return {id:item.id,folder:true};

  const detected=(
    item as {libraryKind?:unknown}
  ).libraryKind;

  const fallback=isLibraryKind(sourceKind)&&
    sourceKind!=='library'
      ?sourceKind:null;

  return {
    id:item.id,
    libraryKind:detected===undefined
      ?fallback
      :isLibraryKind(detected)&&detected!=='library'
        ?detected:null
  };
}

/**
 * The server-provided list is the authorization boundary.
 * Never synthesize missing ancestors or destinations.
 */
export function eligibleDestinations(
  folders:FolderDestination[],
  items:DestinationItem[],
  incoming=false
):FolderDestination[]{
  if(!items.length)return [];

  const excluded=new Set(
    items.filter(item=>item.folder).map(item=>item.id)
  );

  const byId=new Map(
    folders.map(folder=>[folder.id,folder])
  );

  const containsFolder=items.some(item=>item.folder);
  const kinds=items.map(item=>item.libraryKind??null);

  function accessible(folder:FolderDestination){
    const visited=new Set<string>();
    let node:FolderDestination|undefined=folder;

    while(node){
      if(visited.has(node.id)||
         excluded.has(node.id)||
         incoming&&(node.secure||node.hidden))
        return false;

      visited.add(node.id);

      if(!node.parent)return true;

      node=byId.get(node.parent);
    }

    return false;
  }

  return folders.filter(folder=>{
    if(!accessible(folder))return false;

    if(!folder.kind||folder.kind==='regular')
      return true;

    if(containsFolder)return false;
    if(!isLibraryKind(folder.kind))return false;

    return isFolderEligibleForUpload(folder.kind,kinds);
  });
}

export function destinationPath(
  folders:FolderDestination[],
  id:string|null
):FolderDestination[]{
  const byId=new Map(
    folders.map(folder=>[folder.id,folder])
  );

  const path:FolderDestination[]=[];
  const visited=new Set<string>();

  let node=id?byId.get(id):undefined;

  while(node){
    if(visited.has(node.id))return [];

    visited.add(node.id);
    path.unshift(node);

    if(!node.parent)return path;

    node=byId.get(node.parent);

    if(!node)return [];
  }

  return [];
}

export function destinationChildren(
  folders:FolderDestination[],
  parent:string|null
){
  return folders
    .filter(folder=>folder.parent===parent)
    .sort((a,b)=>
      Number(!!a.kind&&a.kind!=='regular')-
      Number(!!b.kind&&b.kind!=='regular')||
      a.name.localeCompare(b.name)
    );
}

export function destinationKindLabel(kind?:string|null){
  switch(kind){
    case 'library':return accountMessage('libLibrary','Library');
    case 'photos':return accountMessage('libPhotos','Photo library');
    case 'music':return accountMessage('libMusic','Music library');
    case 'recordings':return accountMessage('dpAudioLibrary','Audio library');
    case 'notes':return accountMessage('libNotes','Notes library');
    case 'pdfs':return accountMessage('libPdfs','PDF library');
    case 'code':return accountMessage('libCode','Code library');
    case 'zip':return accountMessage('libZip','ZIP library');
    default:return accountMessage('libFolder','Folder');
  }
}
