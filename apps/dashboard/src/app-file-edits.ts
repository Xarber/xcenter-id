import {useState} from 'react';
import type {ContainerFile} from './account-file-containers';

type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<{id?:string;chunkSize?:number}>;

export function useAppFileEdits(path:string,request:Request,reload:()=>void){
  const [rename,setRename]=useState<{file:ContainerFile;name:string}>();
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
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
  return {rename,setRename,busy,failure,change,report};
}
