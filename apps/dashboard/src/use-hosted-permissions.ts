// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {accountMessage as t} from './account-locale';
import {useConfirmDialog} from './dialog-model';
import {hostedChange, type HostedPermission} from './hosted-permission-groups';

type Request = (path:string,body?:object,method?:string)=>Promise<{permissions:HostedPermission[]}>;
export function useHostedPermissions(client:string,request:Request,offline:boolean) {
  const confirm=useConfirmDialog();
  const [items,setItems]=useState<HostedPermission[]>([]);
  const [ready,setReady]=useState(false);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const epoch=useRef(0);
  async function load(version:number){
    try{
      const data=await request('app-data-permissions?client='+encodeURIComponent(client));
      if(version===epoch.current){setItems(data.permissions);setStatus('');setReady(true);}
    }catch(error){if(version===epoch.current)setStatus((error as Error).message);}
  }
  useEffect(()=>{
    setBusy(false);
    void load(++epoch.current);
    return ()=>{epoch.current++;};
  },[client,request,offline]);

  async function change(item:HostedPermission,enabled:boolean){
    if(offline||busy||(enabled&&item.blocked))return;
    const version=epoch.current;
    const write=enabled&&item.tracked==='tracked_write';
    const warning=enabled&&item.unsecure;
    if(write||warning){
      const question=write?t('permWriteQuestion','Allow tracked item updates?'):t('permUntrusted','Allow access to an unverified app?');
      const detail=[item.sourceName+' → '+item.destinationName,
        write?t('permWriteDetail','This app can update locations and add to item history.'):null,
        warning?t('permWarning','The receiving app has no verified hosting domain.'):null].filter(Boolean).join('\n');
      if(!await confirm(question,t('permAllow','Allow access'),detail,false)||version!==epoch.current)return;
    }
    setBusy(true);setStatus('');
    try{
      await request('app-data-permissions',hostedChange(item,enabled),'PUT');
      await load(version);
    }catch(error){if(version===epoch.current)setStatus((error as Error).message);}
    finally{if(version===epoch.current)setBusy(false);}
  }
  return {items,ready,status,busy:busy||offline,change};
}
