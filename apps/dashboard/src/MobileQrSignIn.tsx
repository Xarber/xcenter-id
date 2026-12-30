// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Image,Pressable,StyleSheet,Text,View} from 'react-native';
import {accountMessage as t,formatAccountMessage} from './account-locale';
import {nativeRequest,nativeSignInProof} from './native-account';
import {nativeQrFlow,type QrDisplay,type SignInQrState} from './native-qr';

export function MobileQrSignIn({dark,apply,back,busy}:{dark:boolean;apply:(token:string)=>Promise<void>;back:()=>void;busy:(wait:boolean)=>void}){
  const [attempt,retry]=useState(0);
  const [{phase,display},setState]=useState<{phase:SignInQrState;display?:QrDisplay}>({phase:'starting'});
  const applyRef=useRef(apply);
  useEffect(()=>{applyRef.current=apply;},[apply]);
  useEffect(()=>{
    const flow=nativeQrFlow({
      proof:nativeSignInProof,
      send:(body,signal)=>nativeRequest('native/qr',undefined,body,'POST',signal,true),
      update:(phase,display)=>{busy(phase==='finishing');setState({phase,display});},
      apply:token=>applyRef.current(token)
    });
    flow.foreground(AppState.currentState==='active');
    const changes=AppState.addEventListener('change',state=>flow.foreground(state==='active'));
    return ()=>{changes.remove();flow.close();busy(false);};
  },[attempt,busy]);
  const ink=dark?'#f4f7ff':'#142438',muted=dark?'#b7c5de':'#526078',accent=dark?'#afcbff':'#214fbe';
  const failed=phase==='expired'||phase==='denied'||phase==='failed';
  const message=phase==='expired'?t('uiSignInRequestExpired','This request expired. Start a new request to try again.'):
    phase==='denied'?t('uiSignInWasDeclinedOnTheOtherDevice','Sign-in was declined on the other device.'):
    phase==='failed'?t('uiQrDisplayFailed','Could not show a QR code. Try again or sign in on this device.'):
    phase==='waiting'?t('uiWaitingForApproval','Waiting for approval…'):
    phase==='finishing'?t('naOpening','Opening account'):t('uiCreatingYourCode','Creating your code…');
  return <View style={s.body}>
    <Text accessibilityRole="header" style={[s.title,{color:ink}]}>{t('shOtherDevice','Sign in on another device')}</Text>
    {!failed&&<Text style={[s.help,{color:muted}]}>{t('uiDeviceScanHint','Scan with X-Center ID or enter the code in Devices on a device where you’re already signed in.')}</Text>}
    {display&&<View style={s.scan}>
      <Image source={{uri:display.image}} accessibilityIgnoresInvertColors accessible
        accessibilityLabel={t('uiQRCodeForThisSignInRequest','QR code for this sign-in request')} style={s.image}/>
      <Text accessibilityLabel={formatAccountMessage('uiDeviceAccessibleCode',{code:display.code.split('').join(' ')})}
        selectable style={[s.code,{color:ink}]}>{display.code.slice(0,3)} {display.code.slice(3)}</Text>
    </View>}
    <View style={s.status}>
      {!failed&&<ActivityIndicator color={accent} size="small"/>}
      <Text accessibilityLiveRegion="polite" style={[s.caption,{color:muted}]}>{message}</Text>
    </View>
    {failed&&<Pressable accessibilityRole="button" onPress={()=>{setState({phase:'starting'});retry(value=>value+1);}}
      style={({pressed})=>[s.action,{backgroundColor:'#3460d1',opacity:pressed?.72:1}]}>
      <Ionicons accessible={false} name="refresh" color="#fff" size={18}/>
      <Text style={[s.buttonLabel,{color:'#fff'}]}>{t('uiGenerateANewCode','Generate a new code')}</Text>
    </Pressable>}
    {phase!=='finishing'&&<Pressable accessibilityRole="button" onPress={back} style={({pressed})=>[s.action,{opacity:pressed?.6:1}]}>
      <Ionicons accessible={false} name="arrow-back" color={accent} size={17}/>
      <Text style={[s.buttonLabel,{color:accent}]}>{t('uiBackToSignIn','Back to sign-in')}</Text>
    </Pressable>}
  </View>;
}
const s=StyleSheet.create({
  body:{gap:10},
  title:{fontSize:24,fontWeight:'800',letterSpacing:-.75},
  help:{fontSize:15,lineHeight:21},
  scan:{gap:8,alignItems:'center',marginTop:4},
  image:{width:'56%',maxWidth:215,minWidth:152,aspectRatio:1,borderRadius:13},
  code:{fontSize:24,letterSpacing:3,fontWeight:'700',fontVariant:['tabular-nums']},
  status:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  caption:{fontSize:14,flexShrink:1,textAlign:'center'},
  action:{minHeight:46,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,borderRadius:13,padding:7},
  buttonLabel:{fontSize:15,fontWeight:'600',textAlign:'center',flexShrink:1},
});
