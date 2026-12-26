import {accountMessage,localizedProblem} from './account-locale.ts';
import {useEffect,useState} from 'react';

type Kind='caldav'|'carddav';
export type DavEntry={id:string;kind:Kind;component?:'VEVENT'|'VTODO'|'VCARD';label:string;endpoint:string;enabled:boolean};
export const collectionLabel=(entry:DavEntry)=>{
  if(entry.component==='VTODO'&&entry.label==='Reminders')return accountMessage('todoHeading','Reminders');
  if(entry.component==='VEVENT'&&entry.label==='Calendar')return accountMessage('calendar','Calendar');
  if(entry.component==='VCARD'&&entry.label==='Contacts')return accountMessage('contacts','Contacts');
  return entry.label;
};
export type DavAppGrant={client:string;name:string;canRead:boolean;canWrite:boolean;read:boolean;write:boolean};
type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
const path='dav-accounts';

export function useDavSettings(request:Request,confirmWrite:()=>Promise<boolean>){
  const [entries,setEntries]=useState<DavEntry[]>([]);
  const [grants,setGrants]=useState<{id:string;apps:DavAppGrant[]}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    void request(path,undefined,'GET',controller.signal).then(result=>{
      if(!controller.signal.aborted)setEntries(result.entries);
    }).catch(error=>{
      if(!controller.signal.aborted)setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiDavLoadError','Could not load DAV accounts.'));
    });
    return ()=>controller.abort();
  },[request]);

  async function run(work:()=>Promise<void>){
    if(busy)return;
    setBusy(true);
    setError('');
    setMessage('');
    try{await work();}
    catch(error){setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiDavUpdateError','Could not update the DAV account.'));}
    finally{setBusy(false);}
  }
  return {
    entries,grants,busy,error,message,
    showGrants:(entry:DavEntry)=>run(async()=>{
      if(grants?.id===entry.id){setGrants(undefined);return;}
      const data=await request(path+'/'+entry.id+'/grants');
      setGrants({id:entry.id,apps:data.apps});
    }),
    changeGrant:(entry:DavEntry,app:DavAppGrant,permission:'read'|'write',enabled:boolean)=>run(async()=>{
      if(permission==='write'&&enabled&&!await confirmWrite())return;
      const updated={read:app.read,write:app.write,[permission]:enabled};
      await request(path+'/'+entry.id+'/grants',{client:app.client,...updated},'PUT');
      setGrants(previous=>previous?.id===entry.id?{
        ...previous,apps:previous.apps.map(item=>item.client===app.client?{...item,...updated}:item),
      }:previous);
    }),
  };
}
