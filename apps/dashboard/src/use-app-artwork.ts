// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {loadPublicIcon} from './public-icon';
import {artworkRequests,isPublicIcon} from './public-artwork';

const resolveArtwork=artworkRequests(loadPublicIcon);

export function useAppArtwork(icon?:string|null){
  const [cached,setCached]=useState<{key:string;uri?:string}>();
  useEffect(()=>{
    if(!isPublicIcon(icon))return;
    let active=true;
    void resolveArtwork(icon).then(uri=>{if(active)setCached({key:icon,uri});});
    return ()=>{active=false;};
  },[icon]);
  // null means the lookup is pending. Avoid a second image request while
  // the first one is loading. undefined lets the platform load it directly.
  return cached&&cached.key===icon?cached.uri:isPublicIcon(icon)?null:undefined;
}
