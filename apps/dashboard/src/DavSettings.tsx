// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useCallback} from 'react';
import {Pressable,StyleSheet,Switch,Text,View} from 'react-native';
import {accountMessage as t} from './account-locale';
import type {DashboardTheme} from './native-surfaces';
import {nativeReauthenticate,nativeRequest} from './native-account';
import {collectionLabel,useDavSettings} from './dav-settings';

export default function DavSettings({token,colors,offline}:{
  token:string;colors:DashboardTheme;offline:boolean;
}){
  const request=useCallback((path:string,data?:object,method?:string,signal?:AbortSignal)=>
    nativeRequest(path,token,data,method,signal),[token]);
  const dav=useDavSettings(request,async()=>{
    if((await request('session/access')).confirmed)return true;
    return nativeReauthenticate(token);
  });
  if(!dav.entries.length&&!dav.error&&!dav.message)return null;
  const disabled=dav.busy||offline;
  return <View style={[styles.card,{backgroundColor:colors.panel,borderColor:colors.line}]}>
    <Text accessibilityRole="header" style={{color:colors.ink,fontSize:17,fontWeight:'600'}}>
      {t('uiCalendarAndContactsAccess','Calendar and Contacts access')}
    </Text>
    {dav.entries.map(entry=>{
      const title=collectionLabel(entry);
      const expanded=dav.grants?.id===entry.id;
      const icon=entry.kind==='carddav'?'people-outline':entry.component==='VTODO'?'list-circle-outline':'calendar-outline';
      const status=entry.enabled?t('uiEnabled','Enabled'):t('uiDisabled','Disabled');
      const subtitle=(entry.kind==='caldav'?'CalDAV':'CardDAV')+' · '+status;
      return <View key={entry.id} style={[styles.section,{borderColor:colors.line}]}>
        <Pressable disabled={disabled} accessibilityRole="button" accessibilityState={{expanded,disabled}}
          accessibilityLabel={title+' · '+t('uiAppAccess','App access')} accessibilityValue={{text:subtitle}}
          onPress={()=>void dav.showGrants(entry)}
          style={({pressed})=>[styles.row,{paddingVertical:12,opacity:pressed?.65:1}]}>
          <Ionicons accessible={false} name={icon} size={21} color={colors.accent}/>
          <View style={{flex:1,gap:3}}>
            <Text style={{color:colors.ink,fontSize:16}}>{title}</Text>
            <Text style={{color:colors.muted}}>{subtitle}</Text>
          </View>
          {!offline&&<Ionicons name={expanded?'chevron-up':'chevron-down'} size={17} color={colors.muted} accessible={false}/>}
        </Pressable>
        {expanded&&dav.grants&&<View style={{gap:12,paddingBottom:12}}>
          {!dav.grants.apps.length&&<Text style={{color:colors.muted}}>{t('uiNoDavRequests','No connected apps have requested access to this type of collection.')}</Text>}
          {dav.grants.apps.map(app=><View key={app.client} style={{gap:4}}>
            <Text style={{color:colors.ink,fontWeight:'700'}}>{app.name}</Text>
            {(['read','write'] as const).map(permission=>{
              const label=permission==='read'?t('uiReadThisCollection','Read this collection'):t('uiWriteToThisCollection','Write to this collection');
              return <View key={permission} style={styles.row}>
                <Text style={{color:colors.ink,flex:1}}>{label}</Text>
                <Switch accessibilityLabel={[title,app.name,label].join(' · ')} value={app[permission]}
                  disabled={disabled||!(permission==='read'?app.canRead:app.canWrite)}
                  onValueChange={enabled=>void dav.changeGrant(entry,app,permission,enabled)}/>
              </View>;
            })}
          </View>)}
        </View>}
      </View>;
    })}
    {!!dav.message&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{dav.message}</Text>}
    {!!dav.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{dav.error}</Text>}
  </View>;
}

const styles=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:12,minHeight:46},
  section:{borderTopWidth:StyleSheet.hairlineWidth},
  card:{paddingHorizontal:16,paddingTop:16,paddingBottom:6,gap:6,borderRadius:18,borderWidth:StyleSheet.hairlineWidth}
});
