export type OfflineDirectoryEntry={id:string;name:string;size:number;sha256?:string;created?:number;kind?:string;favorite?:boolean};
export type OfflineDirectory={folder:string|null;name:string;breadcrumbs?:OfflineDirectoryEntry[];folders:OfflineDirectoryEntry[];files:OfflineDirectoryEntry[]};
type ListedEntry=OfflineDirectoryEntry&{secure?:boolean;hidden?:boolean};

export function ordinaryOfflineDirectory(folder:string|null,listing:{
  breadcrumbs:ListedEntry[];folders:ListedEntry[];files:ListedEntry[];
}):OfflineDirectory|null{
  if(listing.breadcrumbs.some(item=>item.secure||item.hidden)||
    (listing.breadcrumbs.at(-1)?.id??null)!==folder)return null;
  const ordinary=(items:ListedEntry[])=>items.filter(item=>!item.secure&&!item.hidden)
    .map(({id,name,size,sha256,created,kind,favorite})=>({id,name,size,sha256,created,kind,favorite}));
  return {folder,name:listing.breadcrumbs.at(-1)?.name??'Your files',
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
    appContainers:[],categories:{},limit:0,used:0,total:listing.files.length,secureFolders:false};
}
