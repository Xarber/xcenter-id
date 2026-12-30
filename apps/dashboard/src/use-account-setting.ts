// SPDX-License-Identifier: AGPL-3.0-only
import {useLayoutEffect,useRef,useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';

export type SavedPreview=(paint:(value:unknown)=>void)=>()=>void;
type State<Value>={value?:Value;pending:boolean;error?:string};

// An unknown value is distinct from an explicit off. A snapshot only supplies
// read-only state until the current account has a successful live read.
export function useAccountSetting<Value,Change>(
  key:string,session:string|undefined,offline:boolean,preview:SavedPreview,
  read:(result:unknown)=>Value,
  request:(data:Change|undefined,signal:AbortSignal,current?:Value)=>Promise<unknown>
){
  const [state,update]=useState<State<Value>>({pending:true});
  const [attempt,retry]=useState(0);
  const active=useRef<AbortController|null>(null);
  const failure=accountMessage('fiPreferenceRetry','Couldn’t refresh this setting.');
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
      active.current?.abort();
      active.current=null;
    };
  },[key,session,offline,attempt]);
  const disabled=state.pending||state.value===undefined||offline||!!state.error;

  async function save(change:Change){
    if(disabled||active.current||state.value===undefined)return;
    const controller=new AbortController();
    active.current=controller;
    update({...state,pending:true});
    try{
      const result=await request(change,controller.signal,state.value);
      if(active.current===controller)update({value:read(result),pending:false});
    }catch(error){
      if(active.current===controller)update({...state,pending:false,error:error instanceof Error?localizedProblem(error.message):failure});
    }finally{
      if(active.current===controller)active.current=null;
    }
  }
  return {...state,disabled,save,retry:()=>retry(value=>value+1)};
}
