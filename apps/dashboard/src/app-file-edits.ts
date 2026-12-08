import {useState} from 'react';
import {useFileTransfers,type Source} from './file-transfers';
import type {ContainerFile} from './account-file-containers';

type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<{id?:string;chunkSize?:number}>;

export function useAppFileEdits(path:string,request:Request,reload:()=>void){
  const [rename,setRename]=useState<{file:ContainerFile;name:string}>();
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const transfer=useFileTransfers();
  const report=(error:unknown)=>setFailure(error instanceof Error?error.message:'Could not update this file.');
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
  async function createFolder(name:string,library:boolean,parentId:string|null){
    setBusy(true);setFailure('');
    try{
      await request(path+'/folders',{name,folder:parentId,kind:library?'library':'regular'},'POST');
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  async function convertFolder(id:string,kind:'regular'|'library'){
    setBusy(true);setFailure('');
    try{
      await request(path+'/folders/'+id,{kind},'PATCH');
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  async function renameFolder(id:string,name:string){
    setBusy(true);setFailure('');
    try{
      await request(path+'/folders/'+id,{name},'PATCH');
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  async function deleteFolder(id:string){
    setBusy(true);setFailure('');
    try{
      await request(path+'/folders/'+id+'?recursive=1',{},'DELETE');
      reload();
    }catch(error){report(error);}
    finally{setBusy(false);}
  }
  function uploadFiles(sources:Source[],folderId:string|null){
    setFailure('');
    transfer.add(sources,folderId,request,reload,report,source=>({path:path+'/uploads',body:{name:source.name,size:source.size,folder:folderId}}));
  }
  function replace(file:ContainerFile,source:Source){
    setFailure('');
    transfer.add([source],null,request,reload,report,()=>({path:path+'/uploads',body:{replace:file.id,size:source.size}}));
  }
  return {rename,setRename,busy,failure,change,replace,uploadFiles,createFolder,convertFolder,renameFolder,deleteFolder,transfer,report};
}
