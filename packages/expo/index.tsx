import { useEffect, useState, type ReactNode } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native';

export type AccountEntryProps = {
  onSignIn?: () => void;
  onCreateAccount?: () => void;
  onUsernameSubmit?: (username:string)=>Promise<{method:'email';ticket:string}|{method:'passkey';canEmail?:boolean;canIncoming?:boolean;emailLocked?:boolean}|undefined>;
  onUsernamePasskey?: (username:string)=>void;
  onEmailRequest?: (username:string)=>Promise<{ticket:string;expires?:number}>;
  onIncomingRequest?: (username:string)=>Promise<{ticket:string;mailto:string;expires:number}>;
  onIncomingCheck?: (ticket:string)=>Promise<boolean>;
  onCodeSubmit?: (ticket:string,code:string)=>Promise<void>;
  pending?: boolean;
  pendingAction?: 'passkey'|'signup';
  transparent?:boolean;
  error?: string;
  children?: ReactNode;
};

export function AccountEntry({ onSignIn, onCreateAccount,onUsernameSubmit,onUsernamePasskey,onEmailRequest,onIncomingRequest,onIncomingCheck,onCodeSubmit,pending = false,pendingAction,error,children,transparent=true }: AccountEntryProps) {
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#f4f7ff' : '#142438';
  const color = dark ? '#a8c7ff' : '#174eaa';
  const panel = dark ? '#203a61' : '#e4edff';
  const action = dark ? '#375fce' : '#214fbe';
  const muted = dark ? '#b1c1dc' : '#526078';

  const [username,setUsername]=useState('');
  const [ticket,setTicket]=useState('');
  const [code,setCode]=useState('');
  const [needsPasskey,setNeedsPasskey]=useState(false);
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

  const [active,setActive]=useState<'username'|'code'|null>(null);
  const [failure,setFailure]=useState('');
  const busy=pending||active!==null;
  async function submit(){
    setFailure('');
    setActive(ticket?'code':'username');
    try {
      if(ticket)await onCodeSubmit?.(ticket,code);
      else {
        const result=await onUsernameSubmit?.(username);
        if(result?.method==='email'){setTicket(result.ticket);setCode('');}
        if(result?.method==='passkey'){setNeedsPasskey(true);setCanEmail(!!result.canEmail);setCanIncoming(!!result.canIncoming);setEmailLocked(!!result.emailLocked);}
      }
    }catch(error){setFailure(error instanceof Error?error.message:'Could not sign in.');}
    finally{setActive(null);}
  }
  async function sendEmail(){
    if(!onEmailRequest)return;
    setFailure('');setActive('username');
    try{const response=await onEmailRequest(username);setTicket(response.ticket);setCode('');setExpires(response.expires??0);}
    catch(error){setFailure(error instanceof Error?error.message:'Could not send a code.');}
    finally{setActive(null);}
  }
  async function sendIncoming(){
    if(!onIncomingRequest)return;
    setFailure('');setActive('username');
    try{
      const response=await onIncomingRequest(username);
      setIncoming(response);setTicket(response.ticket);setExpires(response.expires);
    }catch(error){setFailure(error instanceof Error?error.message:'Could not create the sign-in request.');}
    finally{setActive(null);}
  }
  async function checkIncoming(){
    if(!incoming||!onIncomingCheck||expired)return;
    setFailure('');setActive('code');
    try{if(!await onIncomingCheck(incoming.ticket))setFailure('Waiting for your email. Check again after sending it.');}
    catch(error){setFailure(error instanceof Error?error.message:'Could not check sign-in.');}
    finally{setActive(null);}
  }
  function openIncoming(){
    if(incoming)void Linking.openURL(incoming.mailto).catch(()=>setFailure('Could not open your email app.'));
  }
  function button(label:string,press:()=>void,primary=false,disabled=busy){
    return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={press}
      style={({pressed})=>[styles.button,{backgroundColor:primary?action:panel,opacity:pressed||disabled?.65:1}]}>
      <Text style={{color:primary?'#fff':color,fontWeight:'700'}}>{label}</Text>
    </Pressable>;
  }

  return (
    <View style={[styles.card,!transparent&&{backgroundColor:dark?'#192433':'#fff'}]}>
      <View style={styles.brandRow}>
        <Image source={require('./assets/xcenter-id-mark.png')} style={styles.mark} accessibilityIgnoresInvertColors/>
        <Text style={[styles.brand,{color}]}>X-Center ID</Text>
      </View>
      <Text accessibilityRole="header" style={[styles.title,{color:ink}]}>Sign in with X-Center ID</Text>
      {onUsernameSubmit&&onCodeSubmit&&<>
        {incoming?<><Text style={{color:muted}}>Send the prepared email from the selected verified address with its subject and code unchanged. The request expires in five minutes.</Text>
          {button('Open email',openIncoming,true,busy||expired)}
          {button('Check sign-in',()=>void checkIncoming(),false,busy||expired)}
        </>:<>
        <Text style={{color:muted}}>{ticket?'Enter the code sent to your selected verified email. It expires in five minutes or after three incorrect attempts.':'Enter your X-Center username.'}</Text>
        {ticket?<TextInput accessibilityLabel="Email sign-in code" value={code} onChangeText={value=>setCode(value.replace(/\D/g,'').slice(0,6))}
          {...(Platform.OS==='ios'?{textContentType:'oneTimeCode' as const}:{autoComplete:'one-time-code' as const})}
          keyboardType="number-pad" autoFocus editable={!busy&&!expired} style={[styles.input,{color:ink,borderColor:muted}]}/>
          :<TextInput accessibilityLabel="X-Center username" value={username} onChangeText={value=>{setUsername(value);setNeedsPasskey(false);setCanEmail(false);setCanIncoming(false);setEmailLocked(false);}}
            autoComplete="username" autoCapitalize="none" autoCorrect={false} maxLength={24} editable={!busy} style={[styles.input,{color:ink,borderColor:muted}]}/>}
        {needsPasskey&&!ticket?<Text style={{color:muted}}>Choose how to sign in to this account.</Text>:button(active==='code'?'Verifying…':active==='username'?'Checking username…':ticket?'Verify code':'Continue',
          ()=>void submit(),true,busy||(ticket?expired||!/^\d{6}$/.test(code):!username.trim()))}
        {needsPasskey&&!ticket&&canEmail&&onEmailRequest&&button('Email me a verification code',()=>void sendEmail())}
        {needsPasskey&&!ticket&&canIncoming&&onIncomingRequest&&onIncomingCheck&&button('Send an email to sign in',()=>void sendIncoming())}
        </>}
        {ticket&&button('Choose another method',resetEmail)}
        {expired&&<Text accessibilityRole="alert" style={{color:ink}}>This request expired. Choose another method or request a new code.</Text>}
        {emailLocked&&<Text accessibilityRole="alert" style={{color:ink}}>Email sign-in is locked. Use a passkey to unlock the account or contact support.</Text>}
        {(ticket||emailLocked||failure)&&button('Contact support',()=>void Linking.openURL('mailto:support@id.xcenter.it').catch(()=>setFailure('Could not open your email app.')))}
      </>}
      {error||failure?<Text accessibilityRole="alert" style={{color:ink}}>{failure||error}</Text>:null}
      <View style={styles.actions}>
        {onSignIn&&button(pending&&pendingAction!=='signup'?'Waiting for your passkey…':'Use a passkey',()=>needsPasskey&&onUsernamePasskey?onUsernamePasskey(username):onSignIn(),needsPasskey||!onUsernameSubmit)}
        {onCreateAccount&&button(pending&&pendingAction==='signup'?'Opening account setup…':'Create an account',onCreateAccount)}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, borderRadius: 20, padding: 18 },
  brandRow:{flexDirection:'row',alignItems:'center',gap:9},
  mark:{width:33,height:28,resizeMode:'contain'},
  input:{minHeight:48,borderWidth:1,borderRadius:11,paddingHorizontal:12,fontSize:16},
  brand: { fontSize: 14, fontWeight: '800', letterSpacing: .2 },
  title: { fontSize: 24, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { minHeight: 48, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14 },
});

export { AccountOverview, type AccountOverviewProps, type OverviewProfile, type OverviewSyncOption } from './account-overview';
