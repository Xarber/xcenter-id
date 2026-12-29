// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {accountMessage as t} from './account-locale';
import {accountGroupSnapshot} from './offline-dashboard-data';

export type GroupIcon={name:string;iconUrl?:string|null};
export type Group={id:string;name:string;version?:string;apps:(string|GroupIcon)[];developer?:string;enabled?:boolean};
export type GroupApp={id:string;name:string;groupId:string|null;icon?:string|null};
type Snapshot={verified?:boolean;groups:Group[];apps?:GroupApp[]};
type Edit={name:string;apps:string[];id?:string;version?:string};
export type GroupOptions={developer?:boolean;offline:boolean;origin?:string;token?:string;apps?:GroupAppIcon[];owner?:string};
type GroupAppIcon={id:string;icon?:string|null};

export function useSignInGroups({developer,offline,token,origin,apps,owner}:GroupOptions,
  request:(data:object|undefined,signal:AbortSignal)=>Promise<unknown>,
  preview:(paint:(value:unknown)=>void)=>()=>void){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [draft,edit]=useState<Edit|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [fresh,setFresh]=useState(false);
  const current=useRef<AbortController|null>(null);
  const live=useRef(false);
  async function portal(data:object|undefined,signal:AbortSignal){
    const response=await fetch((origin??'')+'/account/developer/sign-in-groups',{
      method:data?'POST':'GET',cache:'no-store',signal,credentials:token?'omit':'same-origin',
      headers:{'X-AuthNJS-Request':'developer-portal',
        ...(token?{'X-AuthNJS-Native':'account-manager',Authorization:'Bearer '+token}:{}),
        ...(data?{'Content-Type':'application/json'}:{})},
      ...(data?{body:JSON.stringify(data)}:{}),
    });
    const result=await response.json();
    if(!response.ok||!Array.isArray(result?.groups))throw Error();
    return result as Snapshot;
  }
  async function load(data?:object){
    if(offline&&(developer||data)||!live.current||current.current)return;
    const controller=new AbortController();
    current.current=controller;
    setError('');setBusy(true);
    const stop=!developer&&!offline&&!data?preview(value=>{
      const cached=accountGroupSnapshot(value);
      if(cached&&cached.owner===owner&&current.current===controller)setSnapshot(cached);
    }):undefined;
    try{
      let result:Snapshot;
      if(developer)result=await portal(data,controller.signal);
      else{
        const reply=await request(data,controller.signal);
        // Legacy providers omit owner. Their online display remains available,
        // but the storage adapter rejects those replies for offline use.
        const account=accountGroupSnapshot(offline?reply:{owner,...reply as object});
        if(!account||account.owner!==owner)throw Error();
        result=account;
      }
      if(current.current===controller){setSnapshot(result);setFresh(!offline);edit(null);}
    }catch{
      if(current.current===controller){
        setFresh(false);
        if(!offline)setError(developer&&data?t('sgFailed','Could not save. Check the name and reload the available apps.'):t('sgUnavailable','Shared sign-in is unavailable.'));
      }
    }finally{
      stop?.();
      if(current.current===controller){current.current=null;setBusy(false);}
    }
  }
  useEffect(()=>{
    live.current=true;setSnapshot(null);edit(null);setBusy(false);setError('');setFresh(false);
    void load();
    return ()=>{live.current=false;current.current?.abort();current.current=null;};
  },[developer,offline,token,origin,owner]);
  const artwork=new Map(apps?.map(app=>[app.id,app.icon]));
  const choices=(snapshot?.apps??[]).map(app=>({...app,icon:artwork.get(app.id)}));
  function toggle(id:string){
    edit(old=>old&&({...old,apps:old.apps.includes(id)?old.apps.filter(a=>a!==id):[...old.apps,id]}));
  }
  return {groups:snapshot?.groups??[],verified:snapshot?.verified,loaded:!!snapshot,choices,draft,busy,error,
    readOnly:busy||offline||!fresh,change:(id:string,enabled:boolean)=>fresh&&owner&&load({id,enabled,owner}),reload:()=>load(),
    start:(group?:Group)=>{setError('');edit(group?{...group,apps:group.apps.filter((id):id is string=>typeof id==='string')}:{name:'',apps:[]});},
    name:(name:string)=>edit(old=>old&&({...old,name})),toggle,
    cancel:()=>{setError('');edit(null);},
    save:()=>draft?.name.trim()&&load({...draft,action:'save'}),
    remove:()=>draft?.id&&load({action:'delete',id:draft.id,version:draft.version}),
    icons:(group:Group):GroupIcon[]=>developer?choices.filter(app=>app.groupId===group.id).map(a=>({name:a.name,iconUrl:a.icon?'data:image/png;base64,'+a.icon:null})):group.apps.filter((app):app is GroupIcon=>typeof app==='object'),
  };
}
