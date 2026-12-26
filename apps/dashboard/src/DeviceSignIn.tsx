import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { deviceSignInUrl, isDeviceCode, normalizeDeviceCode } from './device-link';
import { accountHost, nativeRequest } from './native-account';
import DeviceApprovalReview, {type DeviceDecision, type DeviceReview, type ReviewColors} from './DeviceApprovalReview';

export default function DeviceSignIn({token,colors,openReview,active}: {token:string;colors:ReviewColors;openReview:(review:DeviceReview)=>void;active:boolean}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [characters,setCharacters] = useState<string[]>(()=>Array(6).fill(''));
  const inputs=useRef<Array<ComponentRef<typeof TextInput>|null>>([]);
  const code=characters.join('');
  const [status, setStatus] = useState('');
  const opening = useRef(false);
  const [busy,setBusy]=useState(false);
  const action = (label:string, onPress:()=>void) =>
    <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>({
      minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:12,backgroundColor:colors.soft,opacity:pressed ? 0.7 : 1,
    })}><Text style={{color:colors.accent,fontWeight:'700'}}>{label}</Text></Pressable>;

  async function open(url:string) {
    if (opening.current) return;
    opening.current = true;
    setScanning(false);
    setStatus('');
    setBusy(true);
    Keyboard.dismiss();
    try {
      const review=new URL(url);
      const request=review.pathname==='/device'?{code:review.searchParams.get('code')}:{target:review.pathname};
      openReview(await nativeRequest('device/review',token,request));
    }
    catch(error) { setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotLoadThisSignInRequest',"Could not load this sign-in request.")); }
    finally { opening.current = false;setBusy(false); }
  }

  async function scan() {
    if (!permission?.granted) {
      try {
        if (!(await requestPermission()).granted) {
          setStatus(accountMessage('uiCameraAccessFailed',"Camera access is unavailable. You can still enter the code."));
          return;
        }
      } catch { setStatus(accountMessage('uiCameraOpenFailed',"Could not open the camera. Enter the code instead.")); return; }
    }
    setStatus('');
    setScanning(true);
  }

  return <View style={{gap:14}}>
    <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('shOtherDevice',"Sign in on another device")}</Text>
    <Text style={{color:colors.muted}}>{accountMessage('uiDeviceCodeHint',"Use the code shown on the other device to approve an account or app sign-in.")}</Text>
    {active&&scanning ? <>
      <CameraView zoom={zoom} style={{height:240,borderRadius:16,overflow:'hidden'}} barcodeScannerSettings={{barcodeTypes:['qr']}}
        onBarcodeScanned={({data})=>{
          const url=deviceSignInUrl(data,accountHost);
          if (url) void open(url);
          else setStatus(accountMessage('uiScanQrHint',"Scan the X-Center ID QR code shown on your device."));
        }}/>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {[{label:'1×',value:0},{label:accountMessage('uiZoomCloser','Closer'),value:0.18},{label:accountMessage('uiZoomClosest','Closest'),value:0.35}].map(level=>
          <Pressable key={level.label} accessibilityRole="button" accessibilityLabel={formatAccountMessage('uiCameraZoom',{level:level.label})}
            accessibilityState={{selected:zoom===level.value}} onPress={()=>setZoom(level.value)}
            style={{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:12,
              borderWidth:1,borderColor:zoom===level.value?colors.accent:colors.line,backgroundColor:colors.soft}}>
            <Text style={{color:colors.accent,fontWeight:'700'}}>{level.label}</Text>
          </Pressable>)}
      </View>
      {action(accountMessage('uiCloseScanner',"Close scanner"),()=>{setScanning(false);setStatus('');})}
    </> : action(accountMessage('uiScanQRCode',"Scan QR code"),()=>void scan())}
    <Text style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('dvEnterCode',"Enter a device code")}</Text>
    <View style={{flexDirection:'row',gap:6,maxWidth:350}}>
      {characters.map((character,index)=><TextInput key={index}
        ref={input=>{inputs.current[index]=input;}} accessibilityLabel={formatAccountMessage('uiDigitPosition',{index:index+1})}
        value={character} selectTextOnFocus autoCapitalize="characters" autoCorrect={false}
        autoComplete={index===0?'one-time-code':'off'} returnKeyType="go"
        onKeyPress={({nativeEvent})=>{
          if(index>0&&nativeEvent.key==='Backspace'&&!character)inputs.current[index-1]?.focus();
        }}
        onChangeText={value=>{
          const text=normalizeDeviceCode(value);
          const start=text.length===6?0:index;
          const letters=text.slice(0,6-start);
          setCharacters(previous=>{
            const next=[...previous];
            if(!letters)next[index]='';
            else Array.from(letters).forEach((letter,offset)=>{next[start+offset]=letter;});
            return next;
          });
          if(letters)inputs.current[Math.min(start+letters.length,5)]?.focus();
        }}
        onSubmitEditing={()=>{if(isDeviceCode(code))void open(accountHost+'/device?code='+code);}}
        style={{flex:1,minWidth:0,minHeight:52,borderWidth:1,borderColor:colors.line,borderRadius:10,
          backgroundColor:colors.soft,color:colors.ink,fontSize:22,fontWeight:'700',textAlign:'center',paddingHorizontal:0}}/>
      )}
    </View>
    <Pressable accessibilityRole="button" disabled={busy||!isDeviceCode(code)} onPress={()=>void open(accountHost+'/device?code='+code)}
      style={({pressed})=>({minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:12,backgroundColor:colors.soft,opacity:pressed||!isDeviceCode(code)?0.55:1})}>
      {busy?<ActivityIndicator color={colors.accent}/>:<Text style={{color:colors.accent,fontWeight:'700'}}>{accountMessage('uiReviewSignIn',"Review sign-in")}</Text>}
    </Pressable>
    {!!status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}
  </View>;
}

export function NativeDeviceReview({review,token,colors,close}:{review:DeviceReview;token:string;colors:ReviewColors;close:()=>void}){
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [approved,setApproved]=useState(false);
  const submitting=useRef(false);
  async function decide(decision:DeviceDecision){
    if(submitting.current)return;
    submitting.current=true;
    setBusy(true);
    setStatus('');
    try{
      const result=await nativeRequest('device/review',token,{...decision,review:review.review});
      if(result.approved===false){close();return;}
      if(result.approved!==true)throw new Error(accountMessage('uiCouldNotCompleteThisRequest',"Could not complete this request."));
      setApproved(true);
    }catch(error){setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotCompleteThisRequest',"Could not complete this request."));}
    finally{submitting.current=false;setBusy(false);}
  }
  if(!approved)return <DeviceApprovalReview review={review} colors={colors} busy={busy} error={status} decide={value=>void decide(value)}/>;
  return <View style={{gap:14}}>
    <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700',fontSize:22}}>{accountMessage('uiSignInApproved',"Sign-in approved")}</Text>
    <Text style={{color:colors.muted}}>{accountMessage('uiReturnToTheDeviceWhereYouStarted',"Return to the device where you started.")}</Text>
    <Pressable accessibilityRole="button" onPress={close} style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{color:colors.accent,fontWeight:'700'}}>{accountMessage('naDone',"Done")}</Text>
    </Pressable>
  </View>;
}
