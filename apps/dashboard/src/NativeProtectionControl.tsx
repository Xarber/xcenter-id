// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {requireOptionalNativeModule} from 'expo-modules-core';
import {useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,Text,View} from 'react-native';
import {accountMessage} from './account-locale';
import {nativeReauthenticate,nativeRequest} from './native-account';
import {openProtectedScreen,type ProtectionHost} from './native-protection';
import type {DashboardTheme} from './native-surfaces';

const host=requireOptionalNativeModule<ProtectionHost>('XIDProtection');

export default function NativeProtectionControl({token,colors,enabled}:{
  token:string;colors:DashboardTheme;enabled:boolean
}){
  const [visible,show]=useState(false);
  const [busy,working]=useState(false);
  const [failed,report]=useState(false);
  const life=useRef<AbortController|null>(null);
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>{
    show(false);working(false);report(false);
    if(!enabled||!host?.supported())return;
    const run=new AbortController();
    life.current=run;
    void nativeRequest('protected-vault/availability',token,undefined,'GET',run.signal,true)
      .then(result=>{if(!run.signal.aborted)show(result?.available===true);})
      .catch(()=>{});
    return ()=>{
      run.abort();life.current=null;pending.current=null;host.lock();
    };
  },[token,enabled]);
  async function open(){
    const run=life.current;
    if(!host||!run||pending.current)return;
    pending.current=run;working(true);report(false);
    try{
      await openProtectedScreen(host,(path,data)=>nativeRequest(path,token,data,data?'POST':'GET',run.signal,true),
        ()=>nativeReauthenticate(token),run.signal);
    }catch{if(!run.signal.aborted)report(true);}
    finally{if(!run.signal.aborted){working(false);pending.current=null;}}
  }
  if(!enabled||!visible)return null;
  return <View style={{borderTopColor:colors.line,borderTopWidth:1,marginTop:16,paddingTop:6}}>
    <Pressable onPress={open} disabled={busy} accessibilityRole="button" accessibilityState={{busy,disabled:busy}}
      style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:12,paddingVertical:12,minHeight:52,opacity:pressed?0.65:1})}>
      <Ionicons name="shield-checkmark-outline" color={colors.accent} size={24}/>
      <View style={{flex:1,gap:4}}>
        <Text style={{color:colors.ink,fontSize:16,fontWeight:'600'}}>{accountMessage('vaultTitle','Advanced Data Protection')}</Text>
        <Text style={{color:colors.muted,fontSize:14}}>{accountMessage('vaultHelp','Open protected storage and manage trusted devices.')}</Text>
      </View>
      {busy?<ActivityIndicator color={colors.accent}/>:<Ionicons name="chevron-forward" color={colors.muted} size={18}/>}
    </Pressable>
    {failed&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{accountMessage('vaultFailed','Could not open protected storage. Try again on this device.')}</Text>}
  </View>;
}
