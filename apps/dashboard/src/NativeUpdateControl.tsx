// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {ActivityIndicator,AppState,Pressable,Switch,Text,View} from 'react-native';
import * as Network from 'expo-network';
import * as Updates from 'expo-updates';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage} from './account-locale';
import {createOtaScheduler,defaultOtaPreferences,otaPreferences,otaRelease,type OtaPreferences} from './native-ota';
import type {DashboardTheme} from './native-surfaces';

const key='xid.updates.preferences.v1';
type Action='automatic'|'check'|'download'|'restart';
type Status=Awaited<ReturnType<ReturnType<typeof createOtaScheduler>>>;
function useDelivery(){
  const state=Updates.useUpdates();
  const [prefs,setPrefs]=useState<OtaPreferences|null>(null);
  const [status,setStatus]=useState<Status>();
  const [working,setWorking]=useState(false);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState(false);
  const live=useRef(false);
  const current=useRef({state,prefs});
  current.current={state,prefs};
  const guard=useRef(false);
  const [run]=useState(()=>createOtaScheduler({
    now:Date.now,
    active:()=>live.current&&AppState.currentState==='active',
    preferences:()=>current.current.prefs??defaultOtaPreferences,
    network:async()=>{
      const v=await Network.getNetworkStateAsync();
      if(v.isConnected===false||v.isInternetReachable===false)return 'offline';
      return v.type===Network.NetworkStateType.WIFI||v.type===Network.NetworkStateType.ETHERNET?'wifi':'other';
    },
    check:Updates.checkForUpdateAsync,download:Updates.fetchUpdateAsync,
  }));
  const act=useCallback(async(kind:Action)=>{
    const {state:now,prefs:options}=current.current;
    if(!live.current||guard.current||!Updates.isEnabled||!options||now.isChecking||now.isDownloading||
      now.isRestarting||now.isStartupProcedureRunning)return;
    if(now.isUpdatePending!==(kind==='restart'))return;
    if(kind==='automatic'&&!options.automatic)return;
    guard.current=true;
    if(kind!=='automatic')setWorking(true);
    try{
      if(kind==='restart'){
        await Updates.reloadAsync();
        return;
      }
      const result=await run(kind);
      if(live.current&&result!=='skipped')setStatus(result);
    }catch{if(live.current)setStatus('failed');}
    finally{guard.current=false;if(live.current)setWorking(false);}
  },[run]);
  useEffect(()=>{
    live.current=true;
    if(Updates.isEnabled)void AsyncStorage.getItem(key).then(otaPreferences)
      .catch(()=>({...defaultOtaPreferences,download:false})).then(value=>{if(live.current)setPrefs(value);});
    return ()=>{live.current=false;};
  },[]);
  useEffect(()=>{
    if(!Updates.isEnabled||state.isStartupProcedureRunning||!prefs?.automatic)return;
    const check=()=>void act('automatic');
    check();
    const foreground=AppState.addEventListener('change',next=>{if(next==='active')check();});
    const network=Network.addNetworkStateListener(n=>{if(n.isConnected)check();});
    return ()=>{foreground.remove();network.remove();};
  },[prefs,state.isStartupProcedureRunning,act]);
  async function change(name:keyof OtaPreferences,value:boolean){
    if(!prefs||saving)return;
    const next={...prefs,[name]:value};
    setSaving(true);setSaveError(false);
    try{
      await AsyncStorage.setItem(key,JSON.stringify(next));
      if(live.current)setPrefs(next);
    }catch{if(live.current)setSaveError(true);}
    finally{if(live.current)setSaving(false);}
  }
  return {state,act,prefs,status,change,saving,saveError,
    busy:working||state.isChecking||state.isDownloading||state.isRestarting||state.isStartupProcedureRunning};
}

const Context=createContext<ReturnType<typeof useDelivery>|null>(null);
export function UpdateProvider({children}:{children:ReactNode}){
  return <Context.Provider value={useDelivery()}>{children}</Context.Provider>;
}

export function UpdateControl({colors}:{colors:DashboardTheme}){
  const value=useContext(Context);
  if(!value||!Updates.isEnabled)return null;
  const {state,prefs,act,status,change,saving,saveError,busy}=value;
  const ready=state.isUpdatePending;
  const found=!!state.isUpdateAvailable||status==='available';
  const next=ready?state.downloadedUpdate:state.availableUpdate;
  const notes=otaRelease(next?.manifest);
  const progress=state.downloadProgress;
  const message=status==='failed'?accountMessage('failedUpdate','Could not check for updates.'):
    ready?accountMessage('pendingUpdate','Update downloaded. Reopen the app to apply it.'):
    status==='offline'?accountMessage('otaOffline','Connect to check for updates.'):
    next?.type===Updates.UpdateInfoType.ROLLBACK?accountMessage('otaRecovery','A return to the installed version is available.'):
    found?accountMessage('otaAvailable','Update available'):
    status==='current'?accountMessage('latestUpdate','Up to date'):'';
  const label=ready?accountMessage('otaApply','Restart and apply'):
    found?accountMessage('otaDownload','Download update'):accountMessage('updateCheck','Check for updates');
  const toggle=(name:keyof OtaPreferences,title:string)=>
    <View style={{flexDirection:'row',gap:12,alignItems:'center',minHeight:50,borderTopWidth:1,borderColor:colors.line}}>
      <Text style={{flex:1,color:colors.ink,fontWeight:'500'}}>{title}</Text>
      <Switch value={!!prefs?.[name]} disabled={saving||!prefs} accessibilityLabel={title}
        onValueChange={on=>void change(name,on)}/>
    </View>;
  return <View style={{paddingHorizontal:16,paddingBottom:12,gap:6}}>
    {toggle('automatic',accountMessage('otaAutomatic','Check automatically'))}
    {prefs?.automatic&&toggle('download',accountMessage('otaAutoDownload','Download automatically'))}
    {prefs?.automatic&&prefs.download&&toggle('wifiOnly',accountMessage('otaWifi','Only on Wi-Fi or Ethernet'))}
    {saveError&&<Text accessibilityRole="alert" style={{color:colors.danger}}>
      {accountMessage('otaSaveError','Could not save your update preferences.')}
    </Text>}
    {notes&&<View style={{gap:10,paddingVertical:10}}>
      <Text style={{fontWeight:'700',fontSize:16,color:colors.ink}}>{notes.version} · {(notes.bytes/1048576).toFixed(1)} MB</Text>
      {notes.features.map(([icon,title,description],index)=>
        <View key={index} style={{flexDirection:'row',alignItems:'flex-start',gap:10}}>
          <Ionicons color={colors.accent} size={19} name={icon==='storage'?'folder-outline':icon==='shield'||icon==='key'?'shield-checkmark-outline':'sparkles-outline'}/>
          <View style={{flex:1,gap:3}}>
            <Text style={{color:colors.ink,fontWeight:'600'}}>{title}</Text>
            <Text style={{color:colors.muted}}>{description}</Text>
          </View>
        </View>)}
    </View>}
    {!!message&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{message}</Text>}
    <Pressable accessibilityRole="button" disabled={busy||!prefs}
      onPress={()=>void act(ready?'restart':found?'download':'check')}
      style={({pressed})=>({minHeight:48,flexDirection:'row',alignItems:'center',gap:9,opacity:pressed?0.65:1})}>
      {busy?<ActivityIndicator color={colors.accent}/>:<Ionicons name={ready?'reload-outline':found?'cloud-download-outline':'refresh-outline'} color={colors.accent} size={20}/>}
      <Text style={{color:colors.accent,fontWeight:'600',flexShrink:1}}>{busy?
        state.isDownloading&&typeof progress==='number'?Math.round(progress*100)+'%':accountMessage('refreshing','Refreshing…'):label}</Text>
    </Pressable>
    {state.lastCheckForUpdateTimeSinceRestart&&<Text style={{color:colors.muted,fontSize:13}}>
      {accountMessage('otaLast','Last checked')} · {state.lastCheckForUpdateTimeSinceRestart.toLocaleString()}
    </Text>}
  </View>;
}
