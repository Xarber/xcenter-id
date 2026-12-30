// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Switch,Text,View} from 'react-native';
import {accountMessage as t} from './account-locale';
import {notificationPath,notificationState,type Channels} from './account-alerts';
import {prepareAlerts} from './alert-delivery';
import {useAccountSetting,type SavedPreview} from './use-account-setting';

type Colors={ink:string;muted:string;line:string;accent:string;danger?:string;panel?:string};
type Change={kind:keyof Channels;enabled:boolean};
type State=Channels&{pushKey:string};
type Props={
  colors:Colors;owner:string;offline:boolean;accountHost?:string;preview:SavedPreview;
  request:(path:string,data:object|undefined,signal:AbortSignal)=>Promise<any>;
};

export default function AccountNotifications({colors,owner,offline,accountHost,preview,request}:Props){
  const [notice,report]=useState('');
  const state=useAccountSetting<State,Change>(notificationPath,owner,offline,preview,value=>{
    const checked=notificationState(value,owner,!offline);
    if(!checked)throw Error(t('fiPreferenceRetry','Couldn’t refresh this setting.'));
    return checked;
  },async(change,signal,current)=>{
    if(!change||!current)return request(notificationPath,undefined,signal);
    report('');
    if(change.enabled){
      const delivery=await prepareAlerts((path,data)=>request(path,{...data,owner},signal),current.pushKey,accountHost,signal);
      if(delivery==='denied')throw Error(t('alertsUnavailable','Notifications are unavailable or disabled on this device.'));
      if(delivery==='foreground'&&!signal.aborted)report(t('backgroundAlerts','Background alerts unavailable. Keep the dashboard open.'));
    }
    if(signal.aborted)throw Error();
    const result=await request(notificationPath,{owner,action:'account-alert',...change},signal);
    // Previous providers acknowledged the write without returning a snapshot.
    return result?.ok===true&&!signal.aborted?request(notificationPath,undefined,signal):result;
  });
  const channels=[
    ['friends','people-outline',t('friendRequestsLabel','Friend requests')],
    ['apps','apps-outline',t('appChanges','Connected app changes')]
  ] as const;
  return <View style={[styles.card,{backgroundColor:colors.panel,borderColor:colors.line}]}>
    <View style={[styles.row,{paddingBottom:10}]}>
      <Text accessibilityRole="header" style={{fontWeight:'600',fontSize:17,flex:1,color:colors.ink}}>{t('accountAlerts','Account notifications')}</Text>
      {state.pending&&<ActivityIndicator color={colors.muted} accessibilityLabel={t('refreshing','Refreshing…')}/>}
    </View>
    {state.value&&channels.map(([kind,icon,label])=><View key={kind} style={[styles.row,styles.item,{borderColor:colors.line}]}>
      <Ionicons accessible={false} name={icon} color={colors.accent} size={20}/>
      <Text style={{flex:1,color:colors.ink,fontSize:16}}>{label}</Text>
      <Switch accessibilityLabel={label} accessibilityState={{disabled:state.disabled}} disabled={state.disabled} value={state.value![kind]}
        onValueChange={enabled=>void state.save({kind,enabled})}/>
    </View>)}
    {state.error?<View>
      <Text accessibilityRole="alert" style={{color:colors.danger??colors.ink}}>{state.error}</Text>
      {!offline&&<Pressable accessibilityRole="button" onPress={state.retry}
        style={({pressed})=>({minHeight:44,justifyContent:'center',opacity:pressed?.6:1})}>
        <Text style={{color:colors.accent,fontWeight:'600'}}>{t('dirRetry','Try again')}</Text>
      </Pressable>}
    </View>:!!notice&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{notice}</Text>}
  </View>;
}

const styles=StyleSheet.create({
  card:{borderRadius:18,borderWidth:1,paddingTop:16,paddingHorizontal:16,paddingBottom:6},
  row:{flexDirection:'row',alignItems:'center',gap:12},
  item:{minHeight:52,borderTopWidth:StyleSheet.hairlineWidth,paddingVertical:9}
});
