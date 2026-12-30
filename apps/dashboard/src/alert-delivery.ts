// SPDX-License-Identifier: AGPL-3.0-only
import {PermissionsAndroid,Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo-modules-core';

const native=Platform.OS!=='web'?requireOptionalNativeModule('XIDFileDrop'):null;
async function enableAlerts(){
  if(Platform.OS==='web')return 'Notification' in window&&await Notification.requestPermission()==='granted';
  if(Platform.OS==='android')return !!native?.postItemAlert&&(Number(Platform.Version)<33||
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)==='granted');
  return !!await native?.enableItemAlerts?.();
}
export async function alertUser(message:string){
  if(Platform.OS==='web'){
    if(!('Notification' in window)||Notification.permission!=='granted')return false;
    const sw=await navigator.serviceWorker?.getRegistration();
    if(sw)await sw.showNotification('X-Center ID',{body:message});
    else new Notification('X-Center ID',{body:message});
    return true;
  }
  return !!await native?.postItemAlert?.(message);
}

type Delivery='ready'|'denied'|'foreground';
type Send=(path:string,data:object)=>Promise<{ticket?:string}>;

export async function prepareAlerts(request:Send,pushKey:string,accountHost?:string,signal?:AbortSignal):Promise<Delivery>{
  if(!await enableAlerts().catch(()=>false)||signal?.aborted)return 'denied';
  try{
    if(Platform.OS==='web'){
      const reg=await navigator.serviceWorker?.getRegistration();
      if(!reg?.pushManager||signal?.aborted)return 'foreground';
      const sub=await reg.pushManager.getSubscription()??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey});
      if(!signal?.aborted)await request('tracked-items',{action:'subscribe',endpoint:sub.endpoint});
    }else{
      if(!native?.scheduleItemAlerts||!accountHost)return 'foreground';
      const {ticket}=await request('tracked-items',{action:'poll-ticket'});
      if(!ticket||signal?.aborted)return 'foreground';
      await native.scheduleItemAlerts(accountHost+'/account/tracked-items',ticket);
    }
    return 'ready';
  }catch{return 'foreground';}
}
