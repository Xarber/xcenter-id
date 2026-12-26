import {accountMessage} from './account-locale';
import {useCallback} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {nativeReauthenticate,nativeRequest} from './native-account';
import {collectionLabel,useDavSettings} from './dav-settings';

export default function DavSettings({token,colors}:{
  token:string;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'line'|'danger'>;
}){
  const request=useCallback((path:string,data?:object,method?:string,signal?:AbortSignal)=>
    nativeRequest(path,token,data,method,signal),[token]);
  const dav=useDavSettings(request,async()=>{
    if((await request('session/access')).confirmed)return true;
    return nativeReauthenticate(token);
  });
  function action(label:string,onPress:()=>void,disabled=false){
    return <Pressable accessibilityRole="button" disabled={dav.busy||disabled} onPress={onPress}>
      <Text style={{padding:8,color:dav.busy||disabled?colors.muted:colors.accent}}>{label}</Text>
    </Pressable>;
  }
  return <View style={{gap:10}}>
    <Text accessibilityRole="header" style={{color:colors.ink,fontSize:18,fontWeight:'700'}}>{accountMessage('uiCalendarAndContactsAccess',"Calendar and Contacts access")}</Text>
    {dav.entries.map(entry=><View key={entry.id}>
      <Text style={{color:colors.ink,fontWeight:'700'}}>{collectionLabel(entry)}</Text>
      <Text style={{color:colors.muted}}>{entry.kind==='caldav'?'CalDAV':'CardDAV'} · {entry.enabled?accountMessage('uiEnabled',"Enabled"):accountMessage('uiDisabled',"Disabled")}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>
        {action(accountMessage('uiAppAccess',"App access"),()=>void dav.showGrants(entry))}
      </View>
      {dav.grants?.id===entry.id&&<View style={{gap:8}}>
        {!dav.grants.apps.length&&<Text style={{color:colors.muted}}>{accountMessage('uiNoDavRequests',"No connected apps have requested access to this type of collection.")}</Text>}
        {dav.grants.apps.map(app=><View key={app.client} style={{gap:4}}>
          <Text style={{color:colors.ink,fontWeight:'700'}}>{app.name}</Text>
          {(['read','write'] as const).map(permission=>{
            const label=permission==='read'?'Read this collection':'Write to this collection';
            return <View key={permission} style={{flexDirection:'row',alignItems:'center',gap:10}}>
              <Text style={{color:colors.ink,flex:1}}>{label}</Text>
              <Switch accessibilityLabel={app.name+' · '+label} value={app[permission]}
                disabled={dav.busy||!(permission==='read'?app.canRead:app.canWrite)}
                onValueChange={enabled=>void dav.changeGrant(entry,app,permission,enabled)}/>
            </View>;
          })}
        </View>)}
      </View>}
    </View>)}
    {!!dav.message&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{dav.message}</Text>}
    {!!dav.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{dav.error}</Text>}
  </View>;
}
