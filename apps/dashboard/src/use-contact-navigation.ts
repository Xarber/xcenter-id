// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {Platform} from 'react-native';
export type ContactScreen={kind:'contact'|'contact-edit';id:string};
export type ContactStack={current?:ContactScreen;push:(next:ContactScreen)=>void;back:(count:number)=>void;active:boolean};

export function useContactNavigation(enabled:boolean,native?:ContactStack){
  // History holds an opaque local index only. Do not copy contact names,
  // addresses, search terms or unsaved details into history or URLs.
  const entries=useRef(new Map<string,ContactScreen>());
  const [web,set]=useState<ContactScreen>();
  const scroll=useRef(0);
  useEffect(()=>{
    if(!enabled||Platform.OS!=='web')return;
    function pop(){
      if(location.pathname!=='/contacts')return;
      const next=entries.current.get(history.state?.contactKey);
      set(next);
      requestAnimationFrame(()=>window.scrollTo(0,next?0:scroll.current));
    }
    window.addEventListener('popstate',pop);
    return ()=>window.removeEventListener('popstate',pop);
  },[enabled]);
  return native??{
    current:web,active:true,
    push(next:ContactScreen){
      if(!web)scroll.current=window.scrollY;
      const contactKey=crypto.randomUUID();
      entries.current.set(contactKey,next);
      history.pushState({contactKey},'');
      set(next);
      window.scrollTo(0,0);
    },
    back(count:number){
      if(entries.current.has(history.state?.contactKey))history.go(-count);
      else set(undefined);
    },
  };
}
