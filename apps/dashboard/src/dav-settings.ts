import {useEffect,useState} from 'react';

type Kind='caldav'|'carddav';
export type DavEntry={id:string;kind:Kind;label:string;endpoint:string;username:string;enabled:boolean};
type Draft=Omit<DavEntry,'id'>&{id?:string;password?:string};
export type DavAppGrant={client:string;name:string;canRead:boolean;canWrite:boolean;read:boolean;write:boolean};
type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;
const path='dav-accounts';

export function useDavSettings(request:Request,confirmWrite:()=>Promise<boolean>){
  const [entries,setEntries]=useState<DavEntry[]>([]);
  const [draft,setDraft]=useState<Draft>();
  const [grants,setGrants]=useState<{id:string;apps:DavAppGrant[]}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    void request(path,undefined,'GET',controller.signal).then(result=>{
      if(!controller.signal.aborted)setEntries(result.entries);
    }).catch(error=>{
      if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Could not load DAV accounts.');
    });
    return ()=>controller.abort();
  },[request]);

  async function run(work:()=>Promise<void>){
    if(busy)return;
    setBusy(true);
    setError('');
    setMessage('');
    try{await work();}
    catch(error){setError(error instanceof Error?error.message:'Could not update the DAV account.');}
    finally{setBusy(false);}
  }
  async function save(entry:Draft){
    const {id,password,...settings}=entry;
    const saved:DavEntry=await request(id?path+'/'+id:path,{...settings,...(password?{password}:{})},id?'PUT':'POST');
    setEntries(previous=>[...previous.filter(item=>item.id!==saved.id),saved]);
  }
  return {
    entries,draft,setDraft,grants,busy,error,message,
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
    add:()=>setDraft({kind:'caldav',label:'',endpoint:'',username:'',enabled:true}),
    save:()=>run(async()=>{if(draft){await save(draft);setDraft(undefined);setGrants(undefined);}}),
    toggle:(entry:DavEntry)=>run(async()=>{await save({...entry,enabled:!entry.enabled});}),
    remove:(id:string)=>run(async()=>{
      await request(path+'/'+id,{},'DELETE');
      setEntries(previous=>previous.filter(item=>item.id!==id));
      setDraft(previous=>previous?.id===id?undefined:previous);
      setGrants(previous=>previous?.id===id?undefined:previous);
    }),
    test:(entry:DavEntry)=>run(async()=>{
      await request(path+'/'+entry.id+'/test',{},'POST');
      setMessage(entry.label+' responded successfully.');
    }),
  };
}
