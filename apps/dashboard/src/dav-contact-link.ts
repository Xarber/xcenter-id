import {useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';

type Contact={name:string;uid:string;label:string;ambiguous:boolean};
type Info={collections:{id:string;label:string}[];link:{collection:string;uid:string}|null};
type Request=(path:string,data?:object,method?:string)=>Promise<any>;
export function useDavContactLink(friend:string,request:Request){
  const [info,setInfo]=useState<Info>();
  const [book,setBook]=useState('');
  const [contacts,setContacts]=useState<Contact[]>([]);
  const [truncated,setTruncated]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const path='friends/'+encodeURIComponent(friend)+'/contact-link';
  const bookLabel=info?.collections.find(item=>item.id===book)?.label??'';
  // Friend links use one address book. Name it, and say when others exist.
  const bookNote=bookLabel?accountMessage('clBook','Choosing from your “{name}” address book.').replace('{name}',bookLabel)+
    ((info?.collections.length??0)>1?' '+accountMessage('clOtherBooks','Other address books aren’t used for friend links.'):''):'';

  async function run(work:()=>Promise<void>){
    if(busy)return;
    setBusy(true);
    setError('');
    try{await work();}
    catch(error){setError(error instanceof Error?localizedProblem(error.message):accountMessage('clFailed','Could not update the contact link.'));}
    finally{setBusy(false);}
  }
  async function load(){
    const next:Info=await request(path);
    setInfo(next);
    const id=next.collections[0]?.id;
    setContacts([]);setTruncated(false);setBook(id??'');
    if(!id)return;
    const result=await request(path+'/'+encodeURIComponent(id));
    setContacts(result.contacts);
    setTruncated(result.truncated);
  }
  return {
    info,book,bookLabel,bookNote,contacts,truncated,busy,error,
    toggle:()=>run(async()=>{
      if(info){setInfo(undefined);setBook('');setContacts([]);}
      else await load();
    }),
    link:(entry:Contact)=>run(async()=>{
      await request(path+'/'+encodeURIComponent(book),{name:entry.name,uid:entry.uid},'PUT');
      await load();
    }),
    unlink:()=>run(async()=>{await request(path,{},'DELETE');await load();}),
  };
}
