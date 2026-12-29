// SPDX-License-Identifier: AGPL-3.0-only
import {ActivityIndicator,Pressable,Switch,Text,View} from 'react-native';
import {accountMessage} from './account-locale';
import {nativeOffline,nativeRequest,previewNativeDashboardRead} from './native-account';
import {preferencePath,useContainerPreference} from './container-preference';

type Props={developer?:boolean;token:string;colors:{ink:string;muted:string}};
export default function ContainerPreferences({developer=false,token,colors}:Props){
  const offline=nativeOffline();
  const preference=useContainerPreference({developer,offline,session:token},
    (data,signal)=>nativeRequest(preferencePath,token,data,undefined,signal),
    paint=>previewNativeDashboardRead(token,preferencePath,paint));
  return <View style={{gap:8}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <View style={{flex:1,gap:4}}>
        <Text style={{color:colors.ink,fontWeight:'600'}}>{preference.title}</Text>
        <Text style={{color:colors.muted}}>{preference.hint}</Text>
      </View>
      {preference.pending&&<ActivityIndicator color={colors.muted} accessibilityLabel={accountMessage('refreshing','Refreshing…')}/>}
      {preference.value!==undefined&&<Switch accessibilityLabel={preference.title} accessibilityHint={preference.hint}
        value={preference.value} accessibilityState={{disabled:preference.disabled}} disabled={preference.disabled}
        onValueChange={enabled=>void preference.change(enabled)}/>}
    </View>
    {preference.error&&<>
      <Text accessibilityRole="alert" style={{color:colors.ink}}>{preference.error}</Text>
      {!offline&&<Pressable accessibilityRole="button" onPress={preference.retry}
        style={({pressed})=>({minHeight:44,justifyContent:'center',opacity:pressed?.6:1})}>
        <Text style={{fontWeight:'600',color:colors.ink}}>{accountMessage('dirRetry','Try again')}</Text>
      </Pressable>}
    </>}
  </View>;
}
