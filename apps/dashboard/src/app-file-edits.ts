import {accountMessage,localizedProblem} from './account-locale.ts';
import {useState} from 'react';
import type {ContainerFile,ContainerFolder} from './account-file-containers';

type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<{id?:string;chunkSize?:number}>;

export function useAppFileEdits(path:string,request:Request,reload:()=>void){
  const [rename,setRename]=useState<{file:ContainerFile;name:string}>();
  const [folderDraft,setFolderDraft]=useState<{name:string;parent:string|null;item?:ContainerFolder;library?:boolean}>();
  const [moving,setMoving]=useState<{id:string;name:string;parent:string|null;directory:boolean}>();
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const report=(error:unknown)=>setFailure(error instanceof Error?localizedProblem(error.message):accountMessage('uiFileUpdateError','Could not update this file.'));
  async function change(file:ContainerFile,method:'PUT'|'DELETE',data:object){
    setBusy(true);
    setFailure('');
    try{
      await request(path+'/'+file.id,data,method);
      setRename(undefined);
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  async function changeFolder(item:ContainerFolder|undefined,method:'POST'|'PATCH'|'DELETE',data:object){
    setBusy(true);
    setFailure('');
    try{
      await request(path+'/folders'+(item?'/'+item.id:''),data,method);
      setFolderDraft(undefined);
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  function saveFolder(){
    if(!folderDraft||busy)return;
    const {item,name,parent,library}=folderDraft;
    void changeFolder(item,item?'PATCH':'POST',item?{name}:{name,folder:parent,...(library?{kind:'library'}:{})});
  }
  async function moveHere(parent:string|null){
    if(!moving||busy||parent===moving.parent)return;
    setBusy(true);
    setFailure('');
    try{
      await request(path+(moving.directory?'/folders/':'/')+moving.id,{folder:parent},'PATCH');
      setMoving(undefined);
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  return {rename,setRename,busy,failure,change,report,folderDraft,setFolderDraft,changeFolder,saveFolder,
    moving,setMoving,moveHere};
}
