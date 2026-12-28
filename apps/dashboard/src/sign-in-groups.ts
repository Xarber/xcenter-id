// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {accountMessage as t} from './account-locale';

export type GroupIcon={name:string;iconUrl?:string|null};
export type Group={id:string;name:string;version?:string;apps:(string|GroupIcon)[];developer?:string;enabled?:boolean};
export type GroupApp={id:string;name:string;groupId:string|null;icon?:string|null};
type Snapshot={verified?:boolean;groups:Group[];apps?:GroupApp[]};
type Edit={name:string;apps:string[];id?:string;version?:string};
export type GroupOptions={developer?:boolean;offline:boolean;origin?:string;token?:string;apps?:GroupAppIcon[]};
type GroupAppIcon={id:string;icon?:string|null};

export function useSignInGroups({developer,offline,token,origin,apps}:GroupOptions){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [draft,edit]=useState<Edit|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const current=useRef<AbortController|null>(null);
  const live=useRef(false);
  async function load(data?:object){
    if(offline||!live.current||current.current)return;
    const controller=new AbortController();
    current.current=controller;
    setError('');setBusy(true);
    try{
      const response=await fetch((origin??'')+'/account/'+(developer?'developer/':'')+'sign-in-groups',{
        method:data?'POST':'GET',cache:'no-store',signal:controller.signal,credentials:token?'omit':'same-origin',
        headers:{'X-AuthNJS-Request':developer?'developer-portal':'account-consent',
          ...(token?{'X-AuthNJS-Native':'account-manager',Authorization:'Bearer '+token}:{}),
          ...(data?{'Content-Type':'application/json'}:{})},
        ...(data?{body:JSON.stringify(data)}:{}),
      });
      const result=await response.json();
      if(!response.ok||!Array.isArray(result.groups))throw Error();
      if(current.current===controller){setSnapshot(result);edit(null);}
    }catch{
      if(current.current===controller)setError(data?t('sgFailed','Could not save. Check the name and reload the available apps.'):t('sgUnavailable','Shared sign-in is unavailable.'));
    }finally{
      if(current.current===controller){current.current=null;setBusy(false);}
    }
  }
  useEffect(()=>{
    live.current=true;setSnapshot(null);edit(null);setBusy(false);setError('');
    void load();
    return ()=>{live.current=false;current.current?.abort();current.current=null;};
  },[developer,offline,token,origin]);
  const choices=(snapshot?.apps??[]).map(app=>({...app,icon:apps?.find(a=>a.id===app.id)?.icon}));
  function toggle(id:string){
    edit(old=>old&&({...old,apps:old.apps.includes(id)?old.apps.filter(a=>a!==id):[...old.apps,id]}));
  }
  return {groups:snapshot?.groups??[],verified:snapshot?.verified,loaded:!!snapshot,choices,draft,busy,error,
    change:(id:string,enabled:boolean)=>load({id,enabled}),reload:()=>load(),
    start:(group?:Group)=>{setError('');edit(group?{...group,apps:group.apps.filter((id):id is string=>typeof id==='string')}:{name:'',apps:[]});},
    name:(name:string)=>edit(old=>old&&({...old,name})),toggle,
    cancel:()=>{setError('');edit(null);},
    save:()=>draft?.name.trim()&&load({...draft,action:'save'}),
    remove:()=>draft?.id&&load({action:'delete',id:draft.id,version:draft.version}),
    icons:(group:Group):GroupIcon[]=>developer?choices.filter(app=>app.groupId===group.id).map(a=>({name:a.name,iconUrl:a.icon?'data:image/png;base64,'+a.icon:null})):group.apps.filter((app):app is GroupIcon=>typeof app==='object'),
  };
}
