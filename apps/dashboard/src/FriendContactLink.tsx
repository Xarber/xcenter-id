import {useEffect,useRef,useState} from 'react';
import {Contact} from 'expo-contacts';
import * as SecureStore from 'expo-secure-store';
import {Pressable,Text,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {accountMessage} from './account-locale';

export default function FriendContactLink({linkKey,colors}:{
  linkKey:string;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'danger'>;
}){
  const key='xid.friend-contact.'+linkKey;
  const [linked,setLinked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const active=useRef(false);
  useEffect(()=>{
    active.current=true;
    let cancelled=false;
    void SecureStore.getItemAsync(key).then(id=>{if(!cancelled)setLinked(!!id);}).catch(()=>{
      if(!cancelled)setError(accountMessage('dcReadFailed','Could not read the contact link on this device.'));
    });
    return ()=>{active.current=false;cancelled=true;};
  },[key]);

  async function change(remove=false){
    if(busy)return;
    setBusy(true);
    setError('');
    try{
      if(remove){
        await SecureStore.deleteItemAsync(key);
        if(active.current)setLinked(false);
        return;
      }
      const selected=await Contact.presentPicker();
      if(selected?.id&&active.current){
        await SecureStore.setItemAsync(key,selected.id,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
        if(active.current)setLinked(true);
      }
    }catch{
      if(active.current)setError(accountMessage('dcUpdateFailed','Could not update the contact link on this device.'));
    }finally{
      if(active.current)setBusy(false);
    }
  }

  return <View style={{gap:4}}>
    {linked&&<Text style={{color:colors.muted}}>{accountMessage('dcLinked','Contact linked on this device')}</Text>}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>
      <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void change()}>
        <Text style={{color:colors.accent,paddingVertical:8}}>{linked?accountMessage('dcChange','Change device contact'):accountMessage('dcLink','Link device contact')}</Text>
      </Pressable>
      {linked&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>void change(true)}>
        <Text style={{color:colors.accent,paddingVertical:8}}>{accountMessage('clUnlink','Unlink contact')}</Text>
      </Pressable>}
    </View>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
  </View>;
}
