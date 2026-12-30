// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {AccountEntry,type AccountEntryProps} from '@authnjs/expo';
import {useEffect,useState,type ReactNode} from 'react';
import {ActivityIndicator,BackHandler,Image,Keyboard,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import Animated,{cancelAnimation,Easing,useAnimatedStyle,useSharedValue,withRepeat,withTiming} from 'react-native-reanimated';
import {accountMessage as t,localizedProblem} from './account-locale';
import {useSignInViewport} from './use-sign-in-viewport';
import {MobileQrSignIn} from './MobileQrSignIn';
import {nativeRequest} from './native-account';

// Same six services, colors, radii and direction as the desktop constellation.
const services=[
  ['mail-outline','#e1ebff','#243b9b'],
  ['folder-open-outline','#e9ddff','#633ba2'],
  ['location-outline','#d4fbef','#12665a'],
  ['grid-outline','#eddcff','#633ba2'],
  ['laptop-outline','#d8ecff','#243b9b'],
  ['lock-closed-outline','#d7fff1','#12665a'],
] as const;

function SignInOrbit({animate,typing}:{animate:boolean;typing:boolean}){
  const [size,setSize]=useState(0);
  const phase=useSharedValue(0);
  useEffect(()=>{
    // Pausing in the background preserves the current position.
    if(animate)phase.value=withRepeat(withTiming(phase.value+360,{duration:64000,easing:Easing.linear}),-1);
    return ()=>cancelAnimation(phase);
  },[animate,phase]);
  const orbit=useAnimatedStyle(()=>({transform:[{rotate:phase.value+'deg'}]}));
  const upright=useAnimatedStyle(()=>({transform:[{rotate:-phase.value+'deg'}]}));
  const tile=size*.13,logo=size*.29,inner=size*.61,outer=size*.8;
  return <View style={[s.art,typing&&{minHeight:0}]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={({nativeEvent:{layout}})=>setSize(Math.round(Math.min(layout.height,layout.width,420)))}>
    {size>=90&&<View style={[s.center,{position:'absolute',width:size,height:size}]}>
      <View style={[s.ring,{width:outer,height:outer,borderRadius:outer/2,borderStyle:'dashed'}]}/>
      <View style={[s.ring,{width:inner,height:inner,borderRadius:inner/2}]}/>
      <Image accessible={false} accessibilityIgnoresInvertColors source={require('../public/assets/branding/xcenter-id-512.png')}
        style={[s.mark,{width:logo,height:logo,borderRadius:logo*.28}]}/>
      <Animated.View style={[StyleSheet.absoluteFill,orbit]}>
        {services.map(([name,backgroundColor,color],i)=>{
          const angle=(i-1)*Math.PI/3;
          return <View key={name} style={[s.tile,{backgroundColor,width:tile,height:tile,borderRadius:tile*.28,
            left:(size-tile+inner*Math.cos(angle))/2,top:(size-tile+inner*Math.sin(angle))/2}]}>
            <Animated.View style={[s.center,upright]}>
              <Ionicons accessible={false} name={name} size={Math.round(tile*.51)} color={color}/>
            </Animated.View>
          </View>;
        })}
      </Animated.View>
    </View>}
  </View>;
}

type Framing={animate:boolean;dark:boolean;compact:boolean};
export function SignInFrame({dark,compact,animate,children}:Framing&{children:ReactNode}){
  const [typing,setTyping]=useState(()=>Keyboard.isVisible());
  useEffect(()=>{
    const show=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillShow':'keyboardDidShow',()=>setTyping(true));
    const hide=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillHide':'keyboardDidHide',()=>setTyping(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  return <View style={s.welcome}>
    <View style={[s.hero,(compact||typing)&&s.shortHero]}>
      <SignInOrbit animate={animate} typing={typing}/>
      <Text style={[s.tagline,compact&&s.smaller]}>{t('shTagline','One account for X-Center')}</Text>
      <Text style={s.detail}>{t('shTaglineDetail','Profile, devices, and apps in one place.')}</Text>
    </View>
    <View style={[s.card,{backgroundColor:dark?'#192438':'#ffffff',borderColor:dark?'#34435c':'#ffffff'}]}>
      {children}
    </View>
  </View>;
}

type WelcomeProps=Parameters<NonNullable<AccountEntryProps['renderWelcome']>>[0]&{
  dark:boolean;submitRef:AccountEntryProps['submitButtonRef'];
  pending?:AccountEntryProps['pendingAction'];signIn:()=>void;qr:()=>void;create:()=>void;
};
function MobileWelcome({dark,submitRef,pending,username,change,submit,checking,busy,error,signIn,qr,create}:WelcomeProps){
  const [focused,setFocused]=useState(false);
  const ink=dark?'#f4f7ff':'#142438',muted=dark?'#b7c5de':'#526078',accent=dark?'#afcbff':'#214fbe';
  const line=dark?'#384864':'#c6d1e2';
  const disabled=busy||!username.trim();
  const label=t('shUsername','X-Center username');
  const opening=t('uiOpeningYourBrowser','Opening your browser…');
  function shortcut(name:'passkey'|'qr',description:string,action:()=>void){
    const waiting=pending===name;
    return <Pressable accessibilityRole="button" accessibilityLabel={description}
      accessibilityState={{busy:waiting,disabled:busy}} disabled={busy} onPress={action}
      style={({pressed})=>[s.button,s.icon,{backgroundColor:dark?'#253451':'#e9f0ff',opacity:pressed||busy&&!waiting?.63:1}]}>
      {waiting?<ActivityIndicator color={accent}/>:<Ionicons accessible={false} name={name==='passkey'?'finger-print':'qr-code-outline'} color={accent} size={23}/>}
    </Pressable>;
  }
  return <>
      <Text accessibilityRole="header" style={[s.title,{color:ink}]}>{t('shSignInTitle','Sign in to X-Center ID')}</Text>
      <Text style={[s.help,{color:muted}]}>{t('shSignInHelp','Use your username or sign in directly with a passkey.')}</Text>
      <Text style={[s.label,{color:ink}]}>{label}</Text>
      <TextInput value={username} accessibilityLabel={label} onChangeText={change} maxLength={24} editable={!busy}
        autoComplete="username" autoCapitalize="none" autoCorrect={false} autoFocus={false} returnKeyType="go"
        placeholder={t('shYourUsername','Your username')} placeholderTextColor={muted}
        keyboardAppearance={dark?'dark':'light'} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
        onSubmitEditing={({nativeEvent})=>submit(nativeEvent.text)}
        style={[s.field,{color:ink,borderColor:focused?accent:line,backgroundColor:dark?'#141f33':'#f8faff'}]}/>
      {!!error&&<Text accessibilityRole="alert" style={[s.error,{color:dark?'#ffb4ad':'#ae2721'}]}>{error}</Text>}
      <View style={s.row}>
        <Pressable ref={submitRef} accessibilityRole="button" accessibilityLabel={t('shContinue','Continue')}
          accessibilityState={{disabled,busy:checking}} disabled={disabled} onPress={()=>submit(username)}
          style={({pressed})=>[s.button,s.continue,{opacity:pressed?.78:disabled&&!checking?.6:1}]}>
          {checking?<ActivityIndicator color="#fff"/>:<Text style={s.continueLabel}>{t('shContinue','Continue')}</Text>}
        </Pressable>
        {shortcut('passkey',t('shPasskeySignIn','Sign in with a passkey'),signIn)}
        {shortcut('qr',t('shOtherDevice','Sign in on another device'),qr)}
      </View>
      <View style={s.signup}>
        <Text style={{color:muted,fontSize:14}}>{t('shNewHere','New to X-Center?')}</Text>
        <Pressable disabled={busy} accessibilityRole="link" accessibilityState={{disabled:busy,busy:pending==='signup'}}
          onPress={create} style={({pressed})=>[s.link,{opacity:pressed?.6:1}]}>
          <Text style={[s.create,{color:accent}]}>{pending==='signup'?opening:t('shCreateAccount','Create an account')}</Text>
        </Pressable>
      </View>
  </>;
}

export function MobileLogin({dark,compact,animate,submitBusy,onBusy,pending,error,authenticate,apply,cancel}:Framing&{
  submitBusy:boolean;onBusy:(busy:boolean)=>void;pending?:AccountEntryProps['pendingAction'];error?:string;
  authenticate:(signup:boolean,username?:string)=>void;apply:(token:string)=>Promise<void>;cancel?:()=>void;
}){
  const viewport=useSignInViewport(true,!animate);
  const [qr,showQr]=useState(false);
  useEffect(()=>{
    if(!qr)return;
    const sub=BackHandler.addEventListener('hardwareBackPress',()=>{if(!submitBusy)showQr(false);return true;});
    return ()=>sub.remove();
  },[qr,submitBusy]);
  const tint=dark?'#afcbff':'#214fbe';
  return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView {...viewport.viewport} contentContainerStyle={s.viewport} keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'} contentInsetAdjustmentBehavior="never">
      <SignInFrame dark={dark} animate={animate} compact={compact}>
        <AccountEntry appearance={dark?'dark':'light'} embedded
          renderWelcome={entry=>qr?
            <MobileQrSignIn dark={dark} apply={apply} back={()=>showQr(false)} busy={onBusy}/>:
            <MobileWelcome {...entry} dark={dark} submitRef={viewport.submit} pending={pending}
              signIn={()=>authenticate(false)} qr={()=>{Keyboard.dismiss();showQr(true);}} create={()=>authenticate(true)}/>}
          message={t} describeError={localizedProblem} submitButtonRef={viewport.submit}
          icon={(name,color)=><Ionicons accessible={false} name={({
            passkey:'finger-print',signup:'person-add-outline',qr:'qr-code-outline',back:'chevron-back',
            mail:'mail-outline',support:'chatbubble-ellipses-outline',
          } as const)[name]} size={19} color={color}/>}
          pending={!!pending} pendingAction={pending} error={error}
          onSignIn={()=>authenticate(false)} onUsernamePasskey={value=>authenticate(false,value)}
          onEmailRequest={username=>nativeRequest('login/request-code',undefined,{username})}
          onIncomingRequest={username=>nativeRequest('login/incoming',undefined,{username})}
          onIncomingCheck={async(ticket,signal)=>{
            const result=await nativeRequest('login/incoming/check',undefined,{ticket},'POST',signal);
            if(result.pending||signal?.aborted)return false;
            await apply(result.token);return true;
          }}
          onUsernameSubmit={async username=>{
            onBusy(true);
            try{return await nativeRequest('login/username',undefined,{username});}
            finally{onBusy(false);}
          }}
          onCodeSubmit={async(ticket,code)=>{
            onBusy(true);
            try{const session=await nativeRequest('login/code',undefined,{ticket,code});await apply(session.token);}
            finally{onBusy(false);}
          }}/>
        {cancel&&!qr&&<Pressable accessibilityRole="button" onPress={cancel} disabled={!!pending||submitBusy} style={s.link}>
          <Text style={[s.create,{color:tint}]}>{t('shCancelAdd','Cancel adding account')}</Text>
        </Pressable>}
      </SignInFrame>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const s=StyleSheet.create({
  viewport:{flexGrow:1,width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:18,paddingVertical:12},
  welcome:{flexGrow:1,justifyContent:'flex-end'},
  hero:{flexGrow:1,paddingBottom:28,alignItems:'center'},
  shortHero:{paddingBottom:16},
  art:{width:'100%',flexGrow:1,minHeight:140,alignItems:'center',justifyContent:'center',overflow:'hidden'},
  center:{alignItems:'center',justifyContent:'center'},
  ring:{position:'absolute',borderWidth:1,borderColor:'#d4e5ff38'},
  mark:{borderWidth:1,borderColor:'#ffffff44',borderCurve:'continuous'},
  tile:{position:'absolute',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#ffffff99',borderCurve:'continuous'},
  tagline:{textAlign:'center',fontSize:26,fontWeight:'800',letterSpacing:-.8,color:'#f7f9ff'},
  smaller:{fontSize:22},
  detail:{textAlign:'center',fontSize:15,color:'#ccd8ef',marginTop:6},
  card:{paddingHorizontal:21,paddingTop:23,paddingBottom:9,borderRadius:26,borderCurve:'continuous',borderWidth:1},
  title:{fontSize:24,letterSpacing:-.75,fontWeight:'800'},
  help:{fontSize:15,marginTop:7,lineHeight:21},
  label:{fontSize:14,fontWeight:'600',marginTop:21,marginBottom:8},
  field:{minHeight:50,borderRadius:13,borderWidth:1,paddingHorizontal:14,fontSize:16},
  error:{marginTop:9,fontSize:14},
  row:{flexDirection:'row',gap:10,marginTop:13},
  button:{minHeight:50,borderRadius:14,alignItems:'center',justifyContent:'center',borderCurve:'continuous'},
  continue:{flex:1,paddingVertical:10,paddingHorizontal:6,backgroundColor:'#3460d1'},
  continueLabel:{fontSize:16,textAlign:'center',color:'#fff',fontWeight:'700'},
  icon:{width:50},
  signup:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',alignItems:'center',columnGap:4,marginTop:8},
  link:{minHeight:44,justifyContent:'center',alignItems:'center',maxWidth:'100%'},
  create:{fontSize:14,fontWeight:'700',textAlign:'center'},
});
