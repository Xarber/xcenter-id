export type FolderView={scroll:number;favoritesOnly?:boolean;windowScroll?:number};

export class FileViewMemory{
  private readonly folders=new Map<string,FolderView>();
  private readonly drafts=new Map<string,{folder:string;file:string;base:string;text:string}>();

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

  writeDraft(folder:string,file:string,base:string,text:string){
    const key=folder+'/'+file;
    this.drafts.delete(key);
    if(text===base||base.length+text.length>4_200_000)return;
    this.drafts.set(key,{folder,file,base,text});
    const oldest=this.drafts.keys().next().value;
    if(this.drafts.size>4&&oldest!==undefined)this.drafts.delete(oldest);
  }

  lastDraft(folder:string){
    return [...this.drafts.values()].findLast(draft=>draft.folder===folder)?.file;
  }

  restoreDraft(folder:string,file:string,base:string){
    const saved=this.drafts.get(folder+'/'+file);
    if(saved&&saved.base!==base){
      this.forgetDraft(folder,file);
      return {conflict:true} as const;
    }
    return saved?{text:saved.text}:undefined;
  }

  forgetDraft(folder:string,file:string){this.drafts.delete(folder+'/'+file);}

  discard(folder:string|null){
    this.folders.delete(folder??'root');
    for(const [key,draft] of this.drafts)if(draft.folder===folder)this.drafts.delete(key);
  }

  clear(){
    this.folders.clear();
    this.drafts.clear();
  }
}
