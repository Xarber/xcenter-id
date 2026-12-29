// SPDX-License-Identifier: AGPL-3.0-only
import {useLayoutEffect,useRef,useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';

export const preferencePath='file-container-preferences';
type Preference='showAll'|'developerRecords';
type Input={developer:boolean;offline:boolean;session?:string};
type Request=(data:Partial<Record<Preference,boolean>>|undefined,signal:AbortSignal)=>Promise<unknown>;
type Preview=(paint:(value:unknown)=>void)=>()=>void;
type State={value?:boolean;pending:boolean;error?:string};

// An unknown value is distinct from an explicit off. A snapshot only supplies
// a label and state. A successful current read enables changes.
export function useContainerPreference({developer,offline,session}:Input,request:Request,preview:Preview){
  const key:Preference=developer?'developerRecords':'showAll';
  const title=developer?accountMessage('uiShowMyAppsRecords',"Show my apps’ records"):accountMessage('uiShowAllAppContainers','Show all app containers');
  const hint=developer?accountMessage('uiDeveloperFilesHint','Browse your own linked apps’ private records and files.'):
    accountMessage('uiIncludePrivateFolders','Include non-browseable app folders that contain data.');
  const [state,update]=useState<State>({pending:true});
  const [attempt,retry]=useState(0);
  const active=useRef<AbortController|null>(null);
  const failure=accountMessage('fiPreferenceRetry','Couldn’t refresh this setting.');
  function read(value:unknown){
    const option=(value as Record<Preference,unknown>|null)?.[key];
    if(typeof option!=='boolean')throw Error(failure);
    return option;
  }
  useLayoutEffect(()=>{
    const controller=new AbortController();
    active.current=controller;
    let waiting=true;
    update({pending:true});
    const stop=offline?undefined:preview(value=>{
      if(!waiting||active.current!==controller)return;
      try{
        const checked=read(value);
        update({value:checked,pending:true});
      }catch{} // Ignore incomplete older snapshots.
    });
    void request(undefined,controller.signal).then(result=>{
      waiting=false;
      if(active.current===controller)update({value:read(result),pending:false});
    }).catch(error=>{
      waiting=false;
      if(active.current===controller)update({pending:false,error:error instanceof Error?localizedProblem(error.message):failure});
    }).finally(()=>{
      stop?.();
      if(active.current===controller)active.current=null;
    });
    return ()=>{
      stop?.();
      controller.abort();
      active.current=null;
    };
  },[key,session,offline,attempt]);
  const disabled=state.pending||state.value===undefined||offline||!!state.error;
  async function change(enabled:boolean){
    if(disabled||active.current||state.value===enabled)return;
    const controller=new AbortController();
    active.current=controller;
    update({...state,pending:true});
    try{
      const result=await request({[key]:enabled},controller.signal);
      if(active.current===controller)update({value:read(result),pending:false});
    }catch(error){
      if(active.current===controller)update({...state,pending:false,error:error instanceof Error?localizedProblem(error.message):failure});
    }finally{
      if(active.current===controller)active.current=null;
    }
  }
  return {...state,title,hint,disabled,change,retry:()=>retry(value=>value+1)};
}
