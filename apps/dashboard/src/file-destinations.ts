import {accountMessage} from './account-locale.ts';
import {
  isLibraryKind,
  isFolderEligibleForUpload,
  type LibraryKind
} from './media-library.ts';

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
  /** Other libraries the server would also accept this file into. */
  alternativeKinds?:LibraryKind[];
};

/**
 * Library kinds a file shared from another app can go into, by name, best
 * match first. Mirrors the server's detection (services/api/libraries.mjs),
 * which still checks the actual bytes on upload.
 */
export function sharedFileKinds(name:string,mime=''):LibraryKind[]{
  if(/\.pdf$/i.test(name))return ['pdfs'];
  if(/\.(?:apk|aab|ipa)$/i.test(name))return ['apps','zip'];
  if(/\.(?:exe|msi|appimage|deb|rpm|pkg)$/i.test(name))return ['apps'];
  if(/\.xls$/i.test(name))return ['spreadsheets'];
  if(/\.pp[ts]$/i.test(name))return ['presentations'];
  if(/\.(?:xlsx|ods)$/i.test(name))return ['spreadsheets','zip'];
  if(/\.(?:pptx|odp|key)$/i.test(name))return ['presentations','zip'];
  if(/\.zip$/i.test(name))return ['zip'];
  if(/\.(?:stl|obj|ply|glb|gltf)$/i.test(name))return ['models'];
  if(/\.(?:svgz|eps|dxf)$/i.test(name))return ['vector'];
  if(/\.svg$/i.test(name))return ['vector','code'];
  if(/\.(wav|caf|amr|opus|weba)$/i.test(name))return ['recordings'];
  if(/\.(mp3|flac|m4a|m4b|aac|ogg|aiff?)$/i.test(name))return ['music'];
  if(/\.slides\.md$/i.test(name))return ['presentations'];
  if(/\.(csv|tsv)$/i.test(name))return ['spreadsheets','notes'];
  if(/\.(txt|md|markdown|rtf|log|org)$/i.test(name))return ['notes'];
  if(/\.(?:[cm]?[jt]sx?|py|rs|swift|go|java|kt|cpp?|hpp?|mm?|css|scss|html?|xml|json|ya?ml|toml|sql|sh|zsh)$/i.test(name))return ['code'];
  if(mime.startsWith('image/')&&/\.(jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp)$/i.test(name))return ['photos'];
  if(mime.startsWith('video/')&&/\.(mp4|m4v|mov|webm)$/i.test(name))return ['photos'];
  return [];
}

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
  // A typed library accepts an item whose alternatives include its kind.
  const kindsFor=(kind:string)=>items.map(item=>
    item.alternativeKinds?.includes(kind as LibraryKind)?kind as LibraryKind:item.libraryKind??null);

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

    return isFolderEligibleForUpload(folder.kind,folder.kind==='library'?
      items.map(item=>item.libraryKind??null):kindsFor(folder.kind));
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
