// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {ActivityIndicator,Image,Pressable,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import Animated,{FadeIn,ReduceMotion} from 'react-native-reanimated';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import {useConfirmDialog} from './dialog-model';
import {accountHost,nativeOffline,nativeRequest,previewNativeDashboardRead} from './native-account';
import {useAppArtwork} from './use-app-artwork';
import NativeActionButton from './NativeActionButton';
import type {DashboardTheme} from './native-surfaces';
import {useSignInGroups,type GroupIcon,type GroupOptions} from './sign-in-groups';

type Colors=Pick<DashboardTheme,'ink'|'accent'|'line'|'muted'|'soft'>;
const enter=FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const styles=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10,minHeight:44},
  wrap:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},
  icon:{width:44,height:44,borderRadius:11,justifyContent:'center',alignItems:'center'},
  section:{borderTopWidth:StyleSheet.hairlineWidth,paddingTop:10,gap:8},
  input:{paddingHorizontal:12,paddingVertical:10,minHeight:46,borderWidth:1,borderRadius:12,fontSize:16},
});

function AppIcon({url,colors}:{url?:string|null;colors:Colors}){
  const [failed,setFailed]=useState<string>();
  const cached=useAppArtwork(url);
  const uri=cached??(url?.startsWith('/public/app-icons/')?accountHost+url:url?.startsWith('data:image/png;base64,')?url:null);
  if(cached===null||!uri||failed===uri)return <View style={[styles.icon,{backgroundColor:colors.soft}]}><Ionicons accessible={false} name="grid-outline" color={colors.accent} size={22}/></View>;
  return <Image accessible={false} style={styles.icon} source={{uri}} onError={()=>setFailed(uri)}/>;
}

export function GroupIcons({apps,colors}:{apps:GroupIcon[];colors:Colors}){
  const [selected,select]=useState<number|null>(null);
  return <View style={{gap:4}}>
    <View style={styles.wrap}>{apps.map((app,i)=><Pressable key={app.name+i} accessibilityLabel={app.name}
      accessibilityRole="button" accessibilityState={{expanded:selected===i}} onPress={()=>select(selected===i?null:i)}
      style={({pressed})=>({opacity:pressed?0.65:1})}><AppIcon key={app.iconUrl} url={app.iconUrl} colors={colors}/></Pressable>)}</View>
    {selected!==null&&apps[selected]&&<Animated.Text entering={enter} style={{color:colors.muted}}>{apps[selected].name}</Animated.Text>}
  </View>;
}

export default function SignInGroups({developer,token,apps,colors,owner}:Pick<GroupOptions,'developer'|'apps'|'owner'>&{token:string;colors:Colors}){
  const offline=nativeOffline();
  const g=useSignInGroups({developer,token,apps,offline,owner,origin:accountHost},
    (data,signal)=>nativeRequest('sign-in-groups',token,data,undefined,signal),
    paint=>previewNativeDashboardRead(token,'sign-in-groups',paint));
  const confirm=useConfirmDialog();
  const draft=g.draft;
  const title=developer?t('sgPortal','Sign-in groups'):t('sgTitle','Shared sign-in');
  const help=developer?t('sgHelp','Group your apps so people can use the same account. Each app can belong to one group.'):
    t('sgInfo','Remember your account across apps in a group. You still approve each app separately.');
  const bold={color:colors.ink,fontWeight:'600' as const,fontSize:16,flexShrink:1};
  const muted={color:colors.muted,fontSize:14,lineHeight:20};
  const divider=[styles.section,{borderColor:colors.line}];
  return <View style={{gap:10,paddingVertical:8}}>
    <View style={styles.wrap}>
      <Ionicons accessible={false} name="link-outline" size={22} color={colors.accent}/>
      <Text style={{...bold,fontSize:18}} accessibilityRole="header">{title}</Text>
      {g.busy&&<ActivityIndicator color={colors.accent}/>}
      {developer&&g.verified&&!draft&&<NativeActionButton label={t('sgNew','New group')} icon="add" colors={colors} onPress={()=>g.start()}/>}
    </View>
    <Text style={muted}>{offline?t('sgOffline','Connect to manage shared sign-in.'):g.verified===false?t('sgVerify','Verify your developer profile to create a group.'):help}</Text>
    {!draft&&g.groups.map(group=>{
      const icons=g.icons(group);
      return <View key={group.id} style={divider}>
        {developer?<Pressable style={styles.row} accessibilityRole="button" disabled={g.busy} onPress={()=>g.start(group)}>
          <Text style={[bold,{flex:1}]}>{group.name}</Text><Ionicons accessible={false} name="chevron-forward" size={18} color={colors.muted}/>
        </Pressable>:<View style={styles.row}>
          <View style={{flex:1}}><Text style={bold}>{group.name}</Text>{!!group.developer&&<Text style={muted}>{group.developer}</Text>}</View>
          <Switch accessibilityLabel={group.name} value={!!group.enabled} accessibilityState={{disabled:g.readOnly}}
            disabled={g.readOnly} onValueChange={value=>void g.change(group.id,value)}/>
        </View>}
        {icons.length?<GroupIcons apps={icons} colors={colors}/>:<Text style={muted}>{t('sgNoMembers','No apps yet')}</Text>}
      </View>;
    })}
    {g.loaded&&!developer&&!g.groups.length&&<Text style={muted}>{t('sgNone','Groups appear here when you link a participating app.')}</Text>}
    {draft&&<Animated.View entering={enter} style={{gap:10}}>
      <Text style={bold}>{t('sgName','Group name')}</Text>
      <TextInput value={draft.name} onChangeText={g.name} maxLength={60} editable={!g.busy} accessibilityLabel={t('sgName','Group name')}
        style={[styles.input,{borderColor:colors.line,color:colors.ink}]}/>
      <Text style={bold}>{t('sgApps','Apps in this group')}</Text>
      {!g.choices.length&&<Text style={muted}>{t('sgEligible','Activate an app with a secure callback to add it here.')}</Text>}
      {g.choices.map(app=>{
        const other=app.groupId&&app.groupId!==draft.id?g.groups.find(row=>row.id===app.groupId):null;
        return <View key={app.id} style={[...divider,styles.row]}>
          <AppIcon url={app.icon?'data:image/png;base64,'+app.icon:null} colors={colors}/>
          <View style={{flex:1}}><Text style={bold}>{app.name}</Text>{!!other&&<Text style={muted}>{t('sgAlready','Already in')} {other.name}</Text>}</View>
          {other?<Ionicons accessible={false} name="lock-closed-outline" color={colors.muted} size={19}/>:<Switch accessibilityLabel={app.name} value={draft.apps.includes(app.id)} disabled={g.busy} onValueChange={()=>g.toggle(app.id)}/>}
        </View>;
      })}
      <View style={styles.wrap}>
        <NativeActionButton label={t('cancel','Cancel')} onPress={g.cancel} icon="close" colors={colors} disabled={g.busy}/>
        <NativeActionButton label={t('sgSave','Save group')} onPress={()=>void g.save()} icon="checkmark" colors={colors} disabled={g.busy||!draft.name.trim()}/>
      </View>
      {!!draft.id&&<NativeActionButton label={t('sgDelete','Delete group')} disabled={g.busy} colors={colors} icon="trash-outline" onPress={async()=>{
        if(await confirm(t('sgDeleteTitle','Delete this group?'),t('sgDelete','Delete group'),t('sgDeleteInfo','Shared sign-in will stop. Each app will stay linked.')))void g.remove();
      }}/>}
    </Animated.View>}
    {!!g.error&&<View style={styles.wrap}><Text accessibilityRole="alert" style={muted}>{g.error}</Text>
      <NativeActionButton icon="reload" label={t('sgReload','Reload')} colors={colors} onPress={g.reload} disabled={g.busy}/></View>}
  </View>;
}
