// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native';

export type AccountEntryProps = {
  onSignIn?: () => void;
  onCreateAccount?: () => void;
  onUsernameSubmit?: (username:string)=>Promise<{method:'email';ticket:string;expires?:number}|{method:'passkey';canEmail?:boolean;canIncoming?:boolean;canPasskey?:boolean;emailLocked?:boolean}|undefined>;
  onUsernamePasskey?: (username:string)=>void;
  onEmailRequest?: (username:string)=>Promise<{ticket:string;expires?:number}>;
  onIncomingRequest?: (username:string)=>Promise<{ticket:string;mailto:string;expires:number}>;
  onIncomingCheck?: (ticket:string,signal?:AbortSignal)=>Promise<boolean>;
  onCodeSubmit?: (ticket:string,code:string)=>Promise<void>;
  pending?: boolean;
  pendingAction?: 'passkey'|'signup'|'qr';
  onOtherDevice?:()=>void;
  message?:(key:string,fallback:string)=>string;
  describeError?:(text:string)=>string;
  appearance?:'light'|'dark';
  compact?:boolean;
  /** Place the verification steps inside the host's card. */
  embedded?:boolean;
  /** Customize only the first step. Method selection and verification stay in AccountEntry. */
  renderWelcome?:(entry:{
    username:string;change:(username:string)=>void;submit:(value:string)=>void;
    busy:boolean;checking:boolean;error?:string;
  })=>ReactNode;
  submitButtonRef?:Ref<ComponentRef<typeof Pressable>>;
  icon?:(name:'passkey'|'signup'|'qr'|'back'|'mail'|'support',color:string)=>ReactNode;
  transparent?:boolean;
  error?: string;
  children?: ReactNode;
};

export function AccountEntry({
  onSignIn,onCreateAccount,onUsernameSubmit,onUsernamePasskey,onEmailRequest,onIncomingRequest,onIncomingCheck,
  onCodeSubmit,onOtherDevice,pending=false,pendingAction,error,children,transparent=true,appearance,compact=false,
  message:t=(_key,fallback)=>fallback,describeError=text=>text,icon,submitButtonRef,renderWelcome,embedded=false,
}:AccountEntryProps) {
  const system=useColorScheme();
  const dark = (appearance??system) === 'dark';
  const ink = dark ? '#f4f7ff' : '#142438';
  const color = dark ? '#a8c7ff' : '#174eaa';
  const panel = dark ? '#203a61' : '#e4edff';
  const action = dark ? '#375fce' : '#214fbe';
  const muted = dark ? '#b1c1dc' : '#526078';

  const [username,setUsername]=useState('');
  const [ticket,setTicket]=useState('');
  const [code,setCode]=useState('');
  const [needsPasskey,setNeedsPasskey]=useState(false);
  const [canPasskey,setCanPasskey]=useState(true);
  const [canEmail,setCanEmail]=useState(false);
  const [canIncoming,setCanIncoming]=useState(false);
  const [emailLocked,setEmailLocked]=useState(false);
  const [incoming,setIncoming]=useState<{ticket:string;mailto:string;expires:number}|null>(null);
  const [expires,setExpires]=useState(0);
  const [expired,setExpired]=useState(false);
  useEffect(()=>{
    setExpired(false);
    if(!expires)return;
    const timer=setTimeout(()=>setExpired(true),Math.max(0,expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[expires]);
  function resetEmail(){setTicket('');setCode('');setIncoming(null);setExpires(0);setFailure('');}
  function back(){resetEmail();setNeedsPasskey(false);setEmailLocked(false);setCanEmail(false);setCanIncoming(false);}

  const [active,setActive]=useState<'username'|'code'|null>(null);
  const [failure,setFailure]=useState('');
  const busy=pending||active!==null;
  const submitting=useRef(false);
  async function submit(value=code,entered=username){
    if(submitting.current||busy||ticket&&(expired||!/^\d{6}$/.test(value)))return;
    submitting.current=true;
    setFailure('');
    setActive(ticket?'code':'username');
    try {
      if(ticket)await onCodeSubmit?.(ticket,value);
      else {
        // Go may arrive in the same frame as the last input event.
        if(entered!==username)setUsername(entered);
        const result=await onUsernameSubmit?.(entered);
        if(result?.method==='email'){setTicket(result.ticket);setCode('');setExpires(result.expires??0);}
        if(result?.method==='passkey'){
          const passkey=result.canPasskey!==false,email=!!result.canEmail,incoming=!!result.canIncoming;
          setNeedsPasskey(true);setCanPasskey(passkey);setCanEmail(email);setCanIncoming(incoming);setEmailLocked(!!result.emailLocked);
          if(Number(passkey)+Number(email)+Number(incoming)===1){
            if(passkey){if(onUsernamePasskey)onUsernamePasskey(entered);else onSignIn?.();}
            else if(email)await sendEmail(entered);
            else await sendIncoming(entered);
          }
        }
      }
    }catch(error){setFailure(error instanceof Error?error.message:t('naSignInFailed','Could not sign in.'));}
    finally{submitting.current=false;setActive(null);}
  }
  async function sendEmail(entered=username){
    if(!onEmailRequest)return;
    setFailure('');setActive('username');
    try{const response=await onEmailRequest(entered);setTicket(response.ticket);setCode('');setExpires(response.expires??0);}
    catch(error){setFailure(error instanceof Error?error.message:t('naCodeFailed','Could not send a code.'));}
    finally{setActive(null);}
  }
  async function sendIncoming(entered=username){
    if(!onIncomingRequest)return;
    setFailure('');setActive('username');
    try{
      const response=await onIncomingRequest(entered);
      setIncoming(response);setTicket(response.ticket);setExpires(response.expires);
    }catch(error){setFailure(error instanceof Error?error.message:t('naRequestFailed','Could not create the sign-in request.'));}
    finally{setActive(null);}
  }
  const checkRef=useRef(onIncomingCheck);
  checkRef.current=onIncomingCheck;
  useEffect(()=>{
    if(!incoming||expired)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function check(){
      if(controller.signal.aborted||!incoming||!checkRef.current)return;
      try{
        if(await checkRef.current(incoming.ticket,controller.signal))return;
      }catch(error){
        if(!controller.signal.aborted)setFailure(error instanceof Error?error.message:t('uiProblemCheckSignIn','Could not check sign-in.'));
        return;
      }
      if(!controller.signal.aborted)timer=setTimeout(check,4000);
    }
    timer=setTimeout(check,1000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[incoming,expired]);
  function openMail(url:string){
    void Linking.openURL(url).catch(()=>setFailure(t('naMailFailed','Could not open your email app.')));
  }
  function button(label:string,press:()=>void,primary=false,disabled=busy,
    symbol?:Parameters<NonNullable<AccountEntryProps['icon']>>[0]){
    const tint=primary?'#fff':color;
    return <Pressable ref={primary&&!symbol?submitButtonRef:undefined}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={press}
      style={({pressed})=>[styles.button,{backgroundColor:primary?action:panel,opacity:pressed||disabled?.65:1}]}>
      {symbol&&icon?.(symbol,tint)}
      <Text style={{color:tint,fontWeight:'700',textAlign:'center',flexShrink:1}}>{label}</Text>
    </Pressable>;
  }
  const direct=!!onUsernameSubmit&&!!onCodeSubmit;
  const waiting=t('shWaitingPasskey','Waiting for your passkey…');
  const opening=t('uiOpeningYourBrowser','Opening your browser…');
  const usernameLabel=t('shUsername','X-Center username');
  const codeLabel=t('shEmailCode','Email sign-in code');
  const heading=compact?t('shSignIn','Sign in'):t('shSignInTitle','Sign in with X-Center ID');

  function changeUsername(value:string){
    setUsername(value);setFailure('');setNeedsPasskey(false);setCanEmail(false);setCanIncoming(false);setEmailLocked(false);
  }
  if(direct&&renderWelcome&&!needsPasskey&&!ticket&&!incoming){
    return <>{renderWelcome({username,change:changeUsername,busy,checking:active==='username',
      submit:value=>{if(value.trim())void submit('',value);},
      error:failure||error?describeError(failure||error||''):undefined})}{children}</>;
  }
  const alert=error||failure?<Text accessibilityRole="alert" style={{color:ink}}>{describeError(failure||error||'')}</Text>:null;
  return (
    <View style={[embedded?styles.embedded:styles.card,!transparent&&{backgroundColor:dark?'#192433':'#fff'}]}>
      <View style={[styles.brandRow,direct&&styles.heading,compact&&styles.wrapped]}>
        {!embedded&&<Image source={require('./assets/xcenter-id-mark.png')} style={styles.mark} accessible={false} accessibilityIgnoresInvertColors/>}
        {direct?<Text accessibilityRole="header" style={[styles.title,compact&&styles.compactHeading,{color:ink}]}>{heading}</Text>:
          <Text style={[styles.brand,{color}]}>X-Center ID</Text>}
      </View>
      {!direct&&<Text accessibilityRole="header" style={[styles.title,{color:ink}]}>{heading}</Text>}
      {onUsernameSubmit&&onCodeSubmit&&<>
        {incoming?<><Text style={{color:muted}}>{t('shIncomingHelp','Send the prepared email from the selected verified address with its subject and code unchanged. The request expires in five minutes.')}</Text>
          {button(t('shOpenEmail','Open email'),()=>openMail(incoming.mailto),true,busy||expired,'mail')}
          <Text accessibilityRole="text" style={{color:muted}}>{expired?t('shRequestExpired','Request expired.'):t('shWaitingEmail','Waiting for your email… Sign-in will finish automatically.')}</Text>
        </>:<>
        <Text style={{color:muted,fontWeight:'600'}}>{ticket?codeLabel:needsPasskey?'@'+username:compact?t('shYourUsername','Your username'):usernameLabel}</Text>
        {ticket?<TextInput key="otp" accessibilityLabel={codeLabel} value={code} onChangeText={value=>{
          const next=value.replace(/\D/g,'').slice(0,6);
          setCode(next);
          if(next!==code&&next.length===6)void submit(next);
        }}
          {...(Platform.OS==='ios'?{textContentType:'oneTimeCode' as const}:{autoComplete:'one-time-code' as const})}
          keyboardType="number-pad" autoFocus selectTextOnFocus={!!failure} editable={!busy&&!expired} style={[styles.input,{color:ink,borderColor:muted}]}/>
          :needsPasskey?null:<TextInput key="username" accessibilityLabel={usernameLabel} value={username} onChangeText={changeUsername}
            autoComplete="username" autoCapitalize="none" autoCorrect={false} maxLength={24} editable={!busy}
            returnKeyType="go" onSubmitEditing={({nativeEvent})=>{if(nativeEvent.text.trim())void submit('',nativeEvent.text);}}
            style={[styles.input,{color:ink,borderColor:muted}]}/>}
        {alert}
        {needsPasskey&&!ticket?<>{Number(canPasskey)+Number(canEmail)+Number(canIncoming)>1&&
          <Text style={{color:muted}}>{t('shChooseHow','Choose how to sign in')}</Text>}
          {canPasskey&&onSignIn&&button(pending?waiting:t('shUsePasskey','Use passkey'),
            ()=>onUsernamePasskey?onUsernamePasskey(username):onSignIn(),true,busy,'passkey')}
          {canEmail&&onEmailRequest&&button(t('shEmailMeCode','Email me a verification code'),()=>void sendEmail(),false,busy,'mail')}
          {canIncoming&&onIncomingRequest&&onIncomingCheck&&button(t('shSendEmailSignIn','Send an email to sign in'),()=>void sendIncoming(),false,busy,'mail')}
        </>:button(active==='code'?t('shVerifying','Verifying…'):active==='username'?t('shCheckingUsername','Checking username…'):
          ticket?t('shVerifyCode','Verify code'):t('shContinue','Continue'),()=>void submit(),true,
          busy||(ticket?expired||!/^\d{6}$/.test(code):!username.trim()))}
        {!!ticket&&!expired&&<Text style={{color:muted}}>{t('shCodeHelp','Enter the code sent to your selected verified email. It expires in five minutes or after three incorrect attempts.')}</Text>}
        </>}
        {!!ticket&&button(Number(canPasskey)+Number(canEmail)+Number(canIncoming)>1?
          t('shOtherMethod','Choose another method'):t('shBack','Back'),resetEmail,false,busy,'back')}
        {needsPasskey&&!ticket&&<View style={{marginTop:4}}>{button(t('shBack','Back'),back,false,busy,'back')}</View>}
        {expired&&<Text accessibilityRole="alert" style={{color:ink}}>{t('shExpiredHelp','This request expired. Choose another method or request a new code.')}</Text>}
        {emailLocked&&<Text accessibilityRole="alert" style={{color:ink}}>{t('shEmailLocked','Email sign-in is locked. Use a passkey to unlock the account or contact support.')}</Text>}
        {(ticket||emailLocked||failure)&&button(t('shContactSupport','Contact support'),()=>openMail('mailto:support@id.xcenter.it'),false,busy,'support')}
      </>}
      {(incoming||!onUsernameSubmit||!onCodeSubmit)&&alert}
      {!needsPasskey&&!ticket&&<View style={direct?styles.methods:styles.actions}>
        {onSignIn&&button(pending&&(!pendingAction||pendingAction==='passkey')?waiting:t('shPasskeySignIn','Use a passkey'),onSignIn,!onUsernameSubmit,busy,'passkey')}
        {onOtherDevice&&button(pending&&pendingAction==='qr'?opening:t('shOtherDevice','Sign in on another device'),onOtherDevice,false,busy,'qr')}
        {onCreateAccount&&button(pending&&pendingAction==='signup'?opening:t('shCreateAccount','Create an account'),onCreateAccount,false,busy,'signup')}
      </View>}
      {!needsPasskey&&!ticket&&children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, borderRadius: 20, padding: 18 },
  embedded:{gap:12,paddingBottom:11},
  brandRow:{flexDirection:'row',alignItems:'center',gap:9},
  mark:{width:33,height:28,resizeMode:'contain'},
  input:{minHeight:48,borderWidth:1,borderRadius:11,paddingHorizontal:12,fontSize:16},
  brand: { flexShrink: 1, fontSize: 14, fontWeight: '800', letterSpacing: .2 },
  title: { flexShrink:1, fontSize:24, letterSpacing:-.55, fontWeight:'800' },
  wrapped:{flexWrap:'wrap'},
  compactHeading:{fontSize:19,letterSpacing:-.3,flexShrink:0,maxWidth:'100%'},
  heading:{marginBottom:6},
  methods:{gap:10,marginTop:6},
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { minHeight: 48, maxWidth: '100%', flexDirection:'row', gap:8, alignItems:'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
});

export { AccountOverview, type AccountOverviewProps, type OverviewProfile, type OverviewSyncOption } from './account-overview';
