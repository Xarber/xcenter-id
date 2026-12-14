export type OfflineDirectoryEntry={id:string;name:string;size:number;libraryKind?:string;sha256?:string;created?:number;kind?:string;favorite?:boolean};
type StorageSnapshot={
  appContainers?:{client:string;name:string;bytes:number;icon?:string|null;showInFiles?:boolean}[];
  limit?:number;used?:number;total?:number;categories?:Record<string,number>;
};
export type OfflineDirectory=StorageSnapshot&{folder:string|null;name:string;breadcrumbs?:OfflineDirectoryEntry[];folders:OfflineDirectoryEntry[];files:OfflineDirectoryEntry[]};
type ListedEntry=OfflineDirectoryEntry&{secure?:boolean;hidden?:boolean};

export function ordinaryOfflineDirectory(folder:string|null,listing:StorageSnapshot&{
  breadcrumbs:ListedEntry[];folders:ListedEntry[];files:ListedEntry[];
}):OfflineDirectory|null{
  if(listing.breadcrumbs.some(item=>item.secure||item.hidden)||
    (listing.breadcrumbs.at(-1)?.id??null)!==folder)return null;
  const ordinary=(items:ListedEntry[])=>items.filter(item=>!item.secure&&!item.hidden)
    .map(({id,name,size,sha256,created,kind,libraryKind,favorite})=>({id,name,size,sha256,created,kind,libraryKind,favorite}));
  const storage=folder===null?{
    limit:listing.limit,used:listing.used,total:listing.total,categories:listing.categories,
    appContainers:listing.appContainers?.map(({client,name,bytes,showInFiles,icon})=>({
      client,name,bytes,showInFiles,icon:icon?.startsWith('data:image/')&&icon.length<=32768?icon:null
    }))
  }:{};
  return {...storage,folder,name:listing.breadcrumbs.at(-1)?.name??'Your files',
    breadcrumbs:ordinary(listing.breadcrumbs),folders:ordinary(listing.folders),files:ordinary(listing.files)};
}

export function scheduleOfflineExpiry(expires:number,callback:()=>void){
  let timer:ReturnType<typeof setTimeout>;
  function schedule(){
    timer=setTimeout(()=>{
      if(Date.now()>=expires)callback();
      else schedule();
    },Math.min(2147483647,Math.max(0,expires-Date.now())));
  }
  schedule();
  return ()=>clearTimeout(timer);
}


export function offlineFilesPage(listing:OfflineDirectory){
  return {folders:listing.folders,files:listing.files,breadcrumbs:listing.breadcrumbs??[],
    appContainers:listing.appContainers??[],categories:listing.categories??{},limit:listing.limit??0,
    used:listing.used??0,total:listing.total??listing.files.length,secureFolders:false};
}

// A previously ordinary folder can acquire a lock on this or another device.
// Drop only its saved tree, preserving unrelated downloads and queued uploads.
export async function forgetProtectedTree(root:string,read:(folder:string)=>Promise<OfflineDirectory|null>,
  remove:(folder:string)=>Promise<void>,tracks:readonly {id:string;folder:string|null}[],
  removeTrack:(id:string)=>Promise<void>){
  const folders=new Set([root]);
  for(const id of folders){
    const snapshot=await read(id);
    for(const child of snapshot?.folders??[])folders.add(child.id);
    await remove(id);
  }
  for(const track of tracks)if(track.folder&&folders.has(track.folder))await removeTrack(track.id);
}


// Hidden folders disappear entirely from refreshed listings. Reconcile against
// the previous parent before replacing it, while we can still find descendants.
export async function reconcileDirectory(previous:OfflineDirectory|null,next:OfflineDirectory,
  forgetFolder:(id:string)=>Promise<void>,forgetFile:(id:string)=>Promise<void>,
  downloads:readonly {id:string;folder:string|null}[]){
  if(!previous||previous.folder!==next.folder)return;
  const folders=new Set(next.folders.map(item=>item.id));
  const files=new Set(next.files.map(item=>item.id));
  for(const item of previous.folders)if(!folders.has(item.id))await forgetFolder(item.id);
  for(const item of downloads)if(item.folder===next.folder&&!files.has(item.id))await forgetFile(item.id);
}
