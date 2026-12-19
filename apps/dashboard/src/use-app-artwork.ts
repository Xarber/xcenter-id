// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {loadPublicIcon} from './public-icon';

export function useAppArtwork(icon?:string|null){
  const [cached,setCached]=useState<{key:string;uri:string}>();
  useEffect(()=>{
    if(!icon||!/^\/public\/app-icons\/[0-9a-f-]{36}\?v=[0-9a-f]{16}$/.test(icon))return;
    let active=true;
    void loadPublicIcon(icon).then(uri=>{if(active&&uri)setCached({key:icon,uri});}).catch(()=>{});
    return ()=>{active=false;};
  },[icon]);
  return cached&&cached.key===icon?cached.uri:undefined;
}
