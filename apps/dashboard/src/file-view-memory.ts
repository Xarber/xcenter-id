export type FolderView={scroll:number;favoritesOnly?:boolean;windowScroll?:number};

export class FileViewMemory{
  private readonly folders=new Map<string,FolderView>();

  get(folder:string|null){
    return this.folders.get(folder??'root');
  }

  update(folder:string|null,view:Partial<FolderView>){
    const key=folder??'root';
    const previous=this.folders.get(key);
    this.folders.delete(key);
    this.folders.set(key,{scroll:0,...previous,...view});
    const first=this.folders.keys().next().value;
    if(this.folders.size>32&&first!==undefined)this.folders.delete(first);
  }

  discard(folder:string|null){this.folders.delete(folder??'root');}
  clear(){this.folders.clear();}
}
