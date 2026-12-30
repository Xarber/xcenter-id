// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useEffect,useState} from 'react';
import {Image} from 'react-native';
import type {StoredAccount} from './native-account';
import {readNativeDashboardRead} from './native-offline-music';
import {scheduleOfflineExpiry} from './offline-file-index';
import {savedAccount,savedPortrait} from './saved-account';

export default function SavedAccountPortrait({entry,color}:{entry:StoredAccount;color:string}){
  const [photo,setPhoto]=useState<{entry:StoredAccount;uri:string}>();
  useEffect(()=>{
    if(!entry.hasPicture)return;
    let active=true;
    let cancel:(()=>void)|undefined;
    void savedAccount(entry,readNativeDashboardRead).then(saved=>{
      if(!active||!saved?.account.profile?.hasPicture)return;
      const uri=savedPortrait(saved.account.profile.avatar);
      if(!uri)return;
      setPhoto({entry,uri});
      cancel=scheduleOfflineExpiry(saved.expires,()=>setPhoto(undefined));
    });
    return ()=>{active=false;cancel?.();};
  },[entry]);
  return photo?.entry===entry
    ?<Image accessible={false} source={{uri:photo.uri}} onError={()=>setPhoto(undefined)}
      style={{width:36,height:36,borderRadius:18}}/>
    :<Ionicons accessible={false} name="person-circle-outline" size={36} color={color}/>;
}
