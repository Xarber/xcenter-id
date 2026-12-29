// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef,useState} from 'react';
import {accountLocale,accountMessage,localizedProblem} from './account-locale';
import {bookPath,linkPath} from './contact-association';
import {contactPicker,type ContactChoice} from './contact-picker';
import {useListPage} from './list-page';

type Info={collections:{id:string;label:string}[];link:{collection:string;uid:string}|null};
type Request=(path:string,data?:object,method?:string)=>Promise<any>;

// Mounted only while the sheet is open. Do not retain names in the
// friends list or persist link choices in the offline dashboard.
export function useDavContactLink(friend:string,request:Request){
  const [info,setInfo]=useState<Info>();
  const [contacts,setContacts]=useState<ContactChoice[]>([]);
  const [truncated,setTruncated]=useState(false);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [query,search]=useState('');
  const sequence=useRef(0),working=useRef(false);
  const path=linkPath(friend);
  const book=info?.collections[0]?.id??'';
  const bookLabel=info?.collections[0]?.label??'';
  const bookNote=bookLabel?accountMessage('clBook','Choosing from your “{name}” address book.').replace('{name}',bookLabel)+
    ((info?.collections.length??0)>1?' '+accountMessage('clOtherBooks','Other address books aren’t used for friend links.'):''):'';
  const locale=accountLocale();
  const match=useMemo(()=>contactPicker(contacts,locale),[contacts,locale]);
  const matches=useMemo(()=>match(query),[match,query]);
  const pages=useListPage(matches.length,query);
  const visible=matches.slice(pages.start,pages.end);
  const selected=(entry:ContactChoice)=>info?.link?.collection===book&&info.link.uid===entry.uid&&!entry.ambiguous;

  async function load(write?:()=>Promise<unknown>){
    if(working.current)return;
    const run=++sequence.current;
    working.current=true;
    setBusy(true);
    setError('');
    try{
      if(write)await write();
      if(run!==sequence.current)return;
      const next:Info=await request(path);
      if(run!==sequence.current)return;
      const id=next.collections[0]?.id;
      const result=id?await request(bookPath(friend,id)+'?view=picker'):{contacts:[],truncated:false};
      if(run!==sequence.current)return;
      setInfo(next);
      setContacts(result.contacts);
      setTruncated(result.truncated);
    }catch(error){
      if(run!==sequence.current)return;
      setError(error instanceof Error?localizedProblem(error.message):accountMessage('clFailed','Could not update the contact link.'));
    }finally{
      if(run===sequence.current){working.current=false;setBusy(false);}
    }
  }
  useEffect(()=>{
    void load();
    return ()=>{sequence.current++;working.current=false;};
  },[friend,request]);
  return {
    info,bookNote,matches,contacts:visible,truncated,busy,error,pages,query,search,selected,searchable:contacts.length>10,
    retry:()=>load(),
    link:(entry:ContactChoice)=>{
      if(!book||entry.ambiguous||selected(entry))return;
      return load(()=>request(bookPath(friend,book),{name:entry.name,uid:entry.uid},'PUT'));
    },
    unlink:()=>load(()=>request(path,{},'DELETE')),
  };
}
