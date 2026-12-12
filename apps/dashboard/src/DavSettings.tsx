import {useCallback} from 'react';
import {Pressable,Switch,Text,TextInput,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {nativeReauthenticate,nativeRequest} from './native-account';
import {useDialog} from './dialog-model';
import {useDavSettings} from './dav-settings';

export default function DavSettings({token,colors}:{
  token:string;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'line'|'danger'>;
}){
  const request=useCallback((path:string,data?:object,method?:string,signal?:AbortSignal)=>
    nativeRequest(path,token,data,method,signal),[token]);
  const dav=useDavSettings(request,async()=>{
    if((await request('session/access')).confirmed)return true;
    return nativeReauthenticate(token);
  });
  const showDialog=useDialog();
  const {draft}=dav;
  function action(label:string,onPress:()=>void,disabled=false){
    return <Pressable accessibilityRole="button" disabled={dav.busy||disabled} onPress={onPress}>
      <Text style={{padding:8,color:dav.busy||disabled?colors.muted:colors.accent}}>{label}</Text>
    </Pressable>;
  }
  return <View style={{gap:10}}>
    <Text accessibilityRole="header" style={{color:colors.ink,fontSize:18,fontWeight:'700'}}>External calendar and contact imports</Text>
    {dav.entries.map(entry=><View key={entry.id}>
      <Text style={{color:colors.ink,fontWeight:'700'}}>{entry.label}</Text>
      <Text style={{color:colors.muted}}>{entry.kind==='caldav'?'CalDAV':'CardDAV'} · {entry.enabled?'Enabled':'Disabled'}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>
        {action('Edit',()=>dav.setDraft(entry))}
        {action('Test connection',()=>void dav.test(entry),!entry.enabled)}
        {action('App access',()=>void dav.showGrants(entry))}
        {action(entry.enabled?'Disable':'Enable',()=>void dav.toggle(entry))}
        {action('Remove',()=>showDialog('Remove '+entry.label+'?',undefined,[
          {text:'Cancel',style:'cancel'},{text:'Remove account',style:'destructive',onPress:()=>void dav.remove(entry.id)},
        ]))}
      </View>
      {dav.grants?.id===entry.id&&<View style={{gap:8}}>
        {!dav.grants.apps.length&&<Text style={{color:colors.muted}}>No connected apps have requested access to this type of collection.</Text>}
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
    {draft?<View style={{gap:6}}>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>
        {action('CalDAV calendar',()=>dav.setDraft({...draft,kind:'caldav'}),draft.kind==='caldav')}
        {action('CardDAV contacts',()=>dav.setDraft({...draft,kind:'carddav'}),draft.kind==='carddav')}
      </View>
      {([['label','Account name',100],['endpoint','HTTPS collection URL',2048],['username','Username',512],
        ['password',draft.id?'New password (optional)':'Password',2048]] as const).map(([field,label,limit])=>
        <View key={field}>
          <Text style={{color:colors.ink}}>{label}</Text>
          <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} secureTextEntry={field==='password'}
            keyboardType={field==='endpoint'?'url':'default'} value={draft[field]??''} maxLength={limit}
            onChangeText={value=>dav.setDraft({...draft,[field]:value})}
            style={{padding:8,minHeight:44,color:colors.ink,borderWidth:1,borderColor:colors.line,borderRadius:6}}/>
        </View>)}
      <View style={{flexDirection:'row'}}>
        {action('Save account',()=>void dav.save())}
        {action('Cancel',()=>dav.setDraft(undefined))}
      </View>
    </View>:action('Add account',dav.add)}
    {!!dav.message&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{dav.message}</Text>}
    {!!dav.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{dav.error}</Text>}
  </View>;
}
