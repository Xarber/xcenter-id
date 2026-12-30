import {accountMessage,formatAccountMessage} from './account-locale';
import {useState} from 'react';
import {ActivityIndicator, Image, Linking, Pressable, Switch, Text, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import Animated, {FadeIn, ReduceMotion} from 'react-native-reanimated';
import {useDialog} from './dialog-model';
import {GroupIcons} from './SignInGroups';
import type {GroupIcon} from './sign-in-groups';
import {accountHost} from './native-account';

export type ReviewColors = {ink:string;accent:string;muted:string;soft:string;line:string};
type Permission = {key?:string;label:string;description?:string;enabled:boolean;fixed?:boolean;sensitive?:boolean};
export type DeviceReview = {
  review:string;kind:'account'|'device'|'app';username:string;name:string;description?:string;
  developer?:string;host?:string;icon?:string;verified?:boolean;linked?:boolean;permissions?:Permission[];
  emailChoices?:{value:string;label:string}[]|null;emailRequired?:boolean;emailRules?:string[];sharedEmail?:string;blocked?:boolean;
  saveAccount?:boolean;unsecure?:boolean;unsecureConfirmation?:boolean;
  signInGroup?:{enabled:boolean;name:string;apps:GroupIcon[]}|null;
  sources?:{name:string;icon?:string;linked:boolean;permissions:Permission[]}[];
};
export type DeviceDecision = {
  action:'approve'|'deny';permission?:string[];'data-permission'?:string[];'confirm-permission'?:string[];
  email?:string;save_account?:'yes';'confirm-unsecure'?:'yes';
};

export default function DeviceApprovalReview({review,colors,busy,error,decide}:{
  review:DeviceReview;colors:ReviewColors;busy:boolean;error:string;decide:(decision:DeviceDecision)=>void;
}){
  const dialog=useDialog();
  const [selected,setSelected]=useState(()=>new Set((review.permissions??[]).filter(item=>item.key&&!item.fixed&&item.enabled).map(item=>item.key!)));
  const [data,setData]=useState(()=>new Set((review.sources??[]).flatMap(source=>source.linked?source.permissions.filter(item=>item.enabled).map(item=>item.key!):[])));
  const [email,setEmail]=useState(review.emailChoices?.find(item=>item.value==='')?.value);
  const [save,setSave]=useState(false);
  const [unsecure,setUnsecure]=useState(false);
  const account=review.kind==='account';
  const card={borderRadius:14,borderColor:colors.line,borderWidth:1,padding:12,gap:8,backgroundColor:colors.soft};
  const title=account?'Sign in on another device?':review.linked?'Authorize sign-in to '+review.name+'?':'Link '+review.name+'?';
  const label={color:colors.ink,fontWeight:'700' as const};
  const sub={color:colors.muted};
  const icon=(uri?:string)=>uri?.startsWith('/public/app-icons/')?<Image source={{uri:accountHost+uri}} style={{width:40,height:40,borderRadius:10}}/>:
    <Ionicons name={account?'laptop-outline':'apps-outline'} color={colors.accent} size={25}/>;
  const change=(saved:Set<string>,key:string,value:boolean)=>{const next=new Set(saved);if(value)next.add(key);else next.delete(key);return next;};
  function toggle(item:Permission,value:boolean){
    const apply=()=>setSelected(previous=>change(previous,item.key!,value));
    if(item.sensitive&&value){
      dialog(formatAccountMessage('uiAllowPermission',{name:item.label}),item.description,[
        {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('permAllow','Allow access'),onPress:apply},
      ]);
    }else apply();
  }
  function row(item:Permission,state:boolean,changeValue:(value:boolean)=>void){
    return <View key={item.key??item.label} style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:9,minHeight:46}}>
      <View style={{flex:1,gap:3}}><Text style={label}>{item.label}</Text>
        {!!item.description&&<Text style={sub}>{item.description}</Text>}</View>
      {item.fixed?<Ionicons name="checkmark" color={colors.accent} size={21} accessibilityLabel={accountMessage('uiIncluded',"Included")}/>:
        <Switch accessibilityLabel={item.label} value={state} onValueChange={changeValue} disabled={busy} trackColor={{true:colors.accent}}/>}
    </View>;
  }
  const canApprove=!review.blocked&&(!review.emailRequired||!review.emailChoices||!!email)&&(!review.unsecureConfirmation||unsecure)&&!busy;
  return <Animated.View entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)} style={{gap:14}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>{icon(review.icon)}
      <Text accessibilityRole="header" style={{...label,fontSize:22,flex:1}}>{title}</Text>
    </View>
    <Text style={sub}>{accountMessage('uiDeviceApprovalWarning',"Only approve if you started this sign-in on your other device.")}</Text>
    <View style={card}><Text style={label}>{accountMessage('uiSigningInAs',"Signing in as @")}{review.username}</Text>
      {review.verified&&<Text style={sub}>{accountMessage('uiVerifiedApp',"✓ Verified app")}</Text>}
      {!!review.developer&&<Text style={sub}>{review.developer}{review.host?' · '+review.host:''}</Text>}
      {!!review.description&&<Text style={sub}>{review.description}</Text>}
    </View>
    {review.signInGroup&&<View style={card}>
      <View style={{flexDirection:'row',gap:6,alignItems:'center'}}><Ionicons name="link-outline" size={18} color={colors.accent}/>
        <Text style={{...label,flex:1}}>{accountMessage('sgPortal','Sign-in groups')} · {review.signInGroup.name}</Text></View>
      {!!review.signInGroup.apps.length&&<><Text style={sub}>{accountMessage('sgOthers','Other apps in this group')}</Text>
        <GroupIcons apps={review.signInGroup.apps} colors={colors}/></>}
      <Text style={sub}>{review.signInGroup.enabled?accountMessage('sgInfo','Remember your account across apps in a group. You still approve each app separately.'):accountMessage('sgOff','Shared sign-in is off for this group. Each app still needs its own approval.')}</Text>
    </View>}
    {account&&<Text style={sub}>{accountMessage('uiSaveDeviceHint',"Your X-Center ID will be saved on the device that started the request.")}</Text>}
    {review.unsecure&&<Text accessibilityRole="alert" style={label}>{accountMessage('uiUnverifiedDomainHint',"This app’s hosting domain has not been verified.")}</Text>}
    {review.permissions&&<View style={card}><Text accessibilityRole="header" style={label}>{accountMessage('permissions',"Permissions")}</Text>
      {review.permissions.map(item=>row(item,item.fixed?item.enabled:selected.has(item.key!),value=>toggle(item,value)))}
      {!!review.sharedEmail&&<Text style={sub}>{accountMessage('uiEmailSharedWithThisApp',"Email shared with this app:")} {review.sharedEmail}</Text>}
    </View>}
    {review.sources?.map(source=><View key={source.name+source.permissions[0]?.key} style={card}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>{icon(source.icon)}<Text style={{...label,flex:1}}>{source.name}</Text></View>
      {source.linked?source.permissions.map(item=>row(item,data.has(item.key!),value=>setData(previous=>change(previous,item.key!,value)))) :
        <Text style={sub}>{accountMessage('uiUnlinkedDenied',"Access declined. Link this app to your account first.")}</Text>}
    </View>)}
    {review.emailRequired&&<View style={{...card,flexDirection:'row',borderColor:review.blocked?colors.accent:colors.line}}>
      <Ionicons name="mail-outline" size={20} color={colors.accent}/>
      <View style={{flex:1,gap:6}}>
        <Text accessibilityRole="header" style={label}>{review.blocked?accountMessage('uiNoEligibleEmailAddress',"No eligible email address"):accountMessage('uiEmailRequiredByThisApp',"Email required by this app")}</Text>
        {!!review.emailRules?.length&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
          {review.emailRules.map(rule=><Text key={rule} style={{...sub,fontSize:13,paddingHorizontal:7,paddingVertical:3,borderWidth:1,borderColor:colors.line,borderRadius:6}}>{rule}</Text>)}
        </View>}
        {review.blocked&&<>
          <Text style={sub}>{accountMessage('uiEligibleAddressHint',"Add and verify an eligible address, then restart authorization from the app.")}</Text>
          <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL(accountHost+'/profile').catch(()=>{})}
            style={({pressed})=>({alignSelf:'flex-start',flexDirection:'row',alignItems:'center',gap:6,minHeight:44,
              borderColor:colors.line,borderWidth:1,borderRadius:8,paddingHorizontal:9,opacity:pressed?0.7:1})}>
            <Text style={{color:colors.accent,fontWeight:'700',flexShrink:1}}>{accountMessage('uiOpenXCenterIDProfile',"Open X-Center ID profile")}</Text>
            <Ionicons name="open-outline" color={colors.accent} size={16}/>
          </Pressable>
        </>}
      </View>
    </View>}
    {!review.blocked&&!!review.emailChoices?.length&&<View style={card}><Text accessibilityRole="header" style={label}>{accountMessage('uiEmailAddressToShare',"Email address to share")}</Text>
      {review.emailChoices.map(choice=><Pressable key={choice.value} accessibilityRole="radio" accessibilityState={{checked:email===choice.value,disabled:busy}}
        disabled={busy} onPress={()=>setEmail(choice.value)} style={{minHeight:44,flexDirection:'row',gap:8,alignItems:'center'}}>
        <Ionicons name={email===choice.value?'radio-button-on':'radio-button-off'} size={19} color={colors.accent}/><Text style={{...label,flex:1}}>{choice.label}</Text>
      </Pressable>)}
    </View>}
    {review.unsecureConfirmation&&row({label:accountMessage('uiAllowHostData','Allow data access for this unverified host'),enabled:false},unsecure,setUnsecure)}
    {review.saveAccount&&row({label:accountMessage('uiAlsoSignInOriginal','Also sign in on the original device'),description:accountMessage('uiSaveOnOriginal','Save this X-Center ID on the device that started the request.'),enabled:false},save,setSave)}
    {!!error&&<Text accessibilityRole="alert" style={label}>{error}</Text>}
    <Pressable accessibilityRole="button" accessibilityState={{disabled:!canApprove,busy}} disabled={!canApprove}
      onPress={()=>decide({action:'approve',permission:[...selected],'data-permission':[...data],
        'confirm-permission':(review.permissions??[]).filter(item=>item.sensitive&&selected.has(item.key!)).map(item=>item.key!),
        email,save_account:save?'yes':undefined,'confirm-unsecure':unsecure?'yes':undefined})}
      style={({pressed})=>({minHeight:46,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:colors.soft,borderWidth:1,borderColor:colors.accent,opacity:pressed||!canApprove ? 0.55 : 1})}>
      {busy?<ActivityIndicator color={colors.accent}/>:<Text style={{color:colors.accent,fontWeight:'700'}}>{accountMessage('uiApproveSignIn',"Approve sign-in")}</Text>}
    </Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>decide({action:'deny'})} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}>
      <Text style={label}>{accountMessage('frDecline',"Decline")}</Text>
    </Pressable>
  </Animated.View>;
}
