export type OfflineDirectoryEntry={id:string;name:string;size:number;sha256?:string};
export type OfflineDirectory={folder:string|null;name:string;folders:OfflineDirectoryEntry[];files:OfflineDirectoryEntry[]};
type ListedEntry=OfflineDirectoryEntry&{secure?:boolean;hidden?:boolean};

export function ordinaryOfflineDirectory(folder:string|null,listing:{
  breadcrumbs:ListedEntry[];folders:ListedEntry[];files:ListedEntry[];
}):OfflineDirectory|null{
  if(listing.breadcrumbs.some(item=>item.secure||item.hidden)||
    (listing.breadcrumbs.at(-1)?.id??null)!==folder)return null;
  const ordinary=(items:ListedEntry[])=>items.filter(item=>!item.secure&&!item.hidden)
    .map(({id,name,size,sha256})=>({id,name,size,sha256}));
  return {folder,name:listing.breadcrumbs.at(-1)?.name??'Your files',
    folders:ordinary(listing.folders),files:ordinary(listing.files)};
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
