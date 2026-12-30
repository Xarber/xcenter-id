import {useEffect,useRef,useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';

export type SelectionItem={id:string;name:string;folder?:boolean;secure?:boolean;hidden?:boolean};
export function useFileSelection(scope:string) {
  const [selection,setSelection]=useState<Set<string>|null>(null);
  const [working,setWorking]=useState(false);
  const running=useRef(false);
  useEffect(()=>setSelection(null),[scope]);
  function toggle(id:string) {
    setSelection(previous=>{
      const next=new Set(previous);
      if(next.has(id))next.delete(id);
      else next.add(id);
      return next;
    });
  }
  async function apply(items:SelectionItem[], action:(item:SelectionItem)=>Promise<unknown>) {
    if(running.current)return '';
    running.current=true;
    setWorking(true);
    const failed=new Set<string>();
    let error='';
    try {
      for(const item of items) {
        try {await action(item);}
        catch(reason){failed.add(item.id);error=reason instanceof Error?localizedProblem(reason.message):accountMessage('shActionFailed','Action failed.');}
      }
      setSelection(previous=>previous===null?null:failed.size?failed:null);
      return failed.size?accountMessage('fiPartial','{done} of {total} completed. {error}').replace('{done}',String(items.length-failed.size)).replace('{total}',String(items.length)).replace('{error}',()=>error):'';
    } finally {running.current=false;setWorking(false);}
  }
  return {selection,working,toggle,apply,select:(items:SelectionItem[])=>setSelection(new Set(items.map(item=>item.id))),cancel:()=>setSelection(null)};
}

export const selectionPath=(item:SelectionItem)=>'files/'+(item.folder?'folders/':'')+item.id;
