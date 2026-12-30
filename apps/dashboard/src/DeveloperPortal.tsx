import SignInGroups from './SignInGroups';
import ContainerPreferences from './ContainerPreferences';
import NativeActionButton from './NativeActionButton';
import type {NativeDetail} from './native-navigation';
import {type DashboardTheme} from './native-surfaces';
import AppConfiguration from './AppConfiguration';
import CopyButton from './CopyButton';
import { optionalClaims, appEmailRestrictions, permissionDraft, type ClaimRequirements, type DeveloperIdentity } from './developer-web';
import TrustBadges from './TrustBadges';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { accountHost, nativeReauthenticate, nativeRequest } from './native-account';
import { fileAsBase64 } from './web-account';
import { accountMessage,localizedProblem } from './account-locale';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Switch, Text, TextInput, useColorScheme, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';

type Registration = { id: string; name: string; callback: string; callbackApproved?:boolean; status: string; native?:boolean; client?: string; developerName?:string; icon?:string|null; verified?:boolean; requirements?:ClaimRequirements };
const entering = FadeIn.duration(180).easing(Easing.bezier(0.23, 1, 0.32, 1)).reduceMotion(ReduceMotion.System);

export default function DeveloperPortal({token,colors,detail,openDetail,active}: {token:string;colors?:DashboardTheme;detail?:NativeDetail;openDetail:(detail:NativeDetail)=>void;active:boolean}) {
  const endpoint=(token?accountHost:'')+'/account/developer/apps';
  function request(path='',init:RequestInit={}){
    const url=path==='/developer-profile'?endpoint.replace(/\/apps$/,'/profile'):endpoint+path;
    return fetch(url,{...init,credentials:token?'omit':'same-origin',headers:{
      'X-AuthNJS-Request':'developer-portal',
      ...(token?{'X-AuthNJS-Native':'account-manager',Authorization:'Bearer '+token}:{}),
      ...init.headers,
    }});
  }
  const dark = useColorScheme() === 'dark';
  const ink = colors?.ink??(dark ? '#f4f7ff' : '#142438');
  const accent = colors?.accent??(dark ? '#b9d0ff' : '#1b469b');
  const border = dark ? '#5a7192' : '#62738c';
  const [profile,setProfile]=useState<DeveloperIdentity|null>(null);
  const [profileName,setProfileName]=useState('');
  const [githubProfile,setGitHubProfile]=useState('');
  const [permissionApp,setPermissionApp]=useState('');
  const [requirements,setRequirements]=useState(optionalClaims);
  const creating=detail?.kind==='developer-register';
  const configuration=detail?.kind==='developer-config'?detail.id:'';
  const [apps, setApps] = useState<Registration[] | null>(null);
  const [notice, setNotice] = useState(()=>accountMessage('dpCheckingAccess','Checking developer access…'));
  const [name, setName] = useState('');
  const [developerName,setDeveloperName]=useState('');
  const [icon,setIcon]=useState<string|null>(null);
  const [native,setNative]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const [callback, setCallback] = useState('');
  const [revoking, setRevoking] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<{ clientId: string; clientSecret: string|null } | null>(null);
  const [saving, setSaving] = useState(false);


  useEffect(() => {
    if(!active)return;
    if(detail?.kind==='developer-profile'){void openDeveloper();return;}
    if(configuration)return;
    const controller = new AbortController();
    request('',{signal:controller.signal})
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!Array.isArray(result.apps)) throw new Error();
        setApps(result.apps);
        setNotice('');
      })
      .catch(() => { if (!controller.signal.aborted) setNotice(accountMessage('dpSignInRequired','Sign in through the developer account service to register an app.')); });
    return () => controller.abort();
  }, [token,active,detail]);

  async function openDeveloper(){
    setSaving(true);
    try{
      const response=await request('/developer-profile');
      if(!response.ok)throw new Error();
      const result=await response.json();
      setProfile(result);setProfileName(result.name);setGitHubProfile(result.githubProfile??'');setNotice('');
    }catch{setNotice(accountMessage('dpProfileLoadFailed','Could not load the developer profile.'));}
    finally{setSaving(false);}
  }

  async function saveDeveloper(requestVerification=false){
    setSaving(true);
    try{
      const response=await request('/developer-profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:profileName,githubProfile,requestVerification})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      setProfile(result);setProfileName(result.name);setGitHubProfile(result.githubProfile??'');setNotice(requestVerification?accountMessage('dpVerificationRequested','Verification request submitted.'):accountMessage('dpDeveloperSaved','Developer profile saved.'));
    }catch(error){setNotice(error instanceof Error?localizedProblem(error.message):accountMessage('dpDeveloperSaveFailed','Could not save the developer profile.'));}
    finally{setSaving(false);}
  }

  async function savePermissions(id:string){
    setSaving(true);
    try{
      const response=await request('/'+id+'/permissions',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(requirements)});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      setApps(previous=>previous?.map(app=>app.id===id?{...app,requirements:result.requirements}:app)??null);
      setPermissionApp('');setNotice(accountMessage('dpPermissionsSaved','App permissions saved.'));
    }catch(error){setNotice(error instanceof Error?localizedProblem(error.message):accountMessage('dpPermissionsSaveFailed','Could not save app permissions.'));}
    finally{setSaving(false);}
  }

  async function submit() {
    if (saving || !apps) return;
    setSaving(true);
    setNotice(accountMessage('dpSubmitting','Submitting…'));
    try {
      const response = await request('',{
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-AuthNJS-Request': 'developer-portal' },
        body: JSON.stringify({ name, callback, developerName, icon, native }),
      });
      if (!response.ok) throw new Error();
      const item: Registration = await response.json();
      setApps((previous) => [...(previous ?? []), item]);
      setName('');
      setCallback('');setDeveloperName('');setIcon(null);setNative(false);
      setNotice(accountMessage('dpSubmitted','Registration submitted for review.'));
    } catch {
      setNotice(accountMessage('dpSubmitFailed','Could not submit. Check the callback address and your developer session.'));
    } finally {
      setSaving(false);
    }
  }

  async function activate(id: string, callbackApproved=false) {
    setNotice(callbackApproved?accountMessage('dpActivating','Activating this registration…'):accountMessage('dpCheckingDns','Checking the DNS record…'));
    setSaving(true);
    try {
      if(callbackApproved&&token&&!(await nativeRequest('session/access',token)).confirmed)await nativeReauthenticate(token);
      const result = await request('/'+id+'/verify', {
        method: 'POST',
        headers: { 'X-AuthNJS-Request': 'developer-portal' },
      });
      const issued = await result.json();
      if (!result.ok) throw new Error(issued.error??'Could not activate this registration.');
      setCredentials(issued);
      setApps((previous) => (previous ?? []).map((app) => app.id === id
        ? { ...app, status: 'active', client: issued.clientId } : app));
      setNotice(accountMessage('dpActivated','App activated.'));
    } catch(error) {
      setNotice(error instanceof Error?localizedProblem(error.message):accountMessage('dpActivateFailed','Could not activate this registration.'));
    } finally { setSaving(false); }
  }

  async function revoke(id: string) {
    setSaving(true);
    try {
      const result = await request('/'+id+'/revoke', {method:'POST',headers:{'X-AuthNJS-Request':'developer-portal'}});
      if (!result.ok) throw new Error();
      setApps(previous=>(previous??[]).filter(app=>app.id!==id));
      setCredentials(null);
      setNotice(accountMessage('dpDeleted','App deleted.'));
    } catch { setNotice(accountMessage('dpDeleteFailed','Could not delete this app.')); }
    finally { setSaving(false); setRevoking(null); }
  }

  async function selectIcon(){
    try{
      const result=await getDocumentAsync({type:['image/png','image/jpeg'],copyToCacheDirectory:true});
      if(result.canceled)return;
      const asset=result.assets[0];
      if(!asset.size||asset.size>32_000)throw new Error('Choose a PNG or JPEG up to 32 KB.');
      const file=asset.file?null:new File(asset.uri);
      try {setIcon(asset.file?await fileAsBase64(asset.file):await file!.base64());}
      finally {if(file?.exists)file.delete();}
    }catch(error){setNotice(error instanceof Error?localizedProblem(error.message):accountMessage('dpChooseImage','Choose a PNG or JPEG.'));}
  }
  async function saveBrand(id:string){
    setSaving(true);
    try{
      const result=await request('/'+id+'/brand',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({developerName,icon})});
      if(!result.ok)throw new Error();
      const brand=await result.json();
      setApps(previous=>previous?.map(app=>app.id===id?{...app,...brand}:app)??null);
      setEditing(null);setDeveloperName('');setIcon(null);setNotice(accountMessage('dpBrandingSaved','App branding saved.'));
    }catch{setNotice(accountMessage('dpBrandingFailed','Could not save app branding. Check the name and icon.'));}
    finally{setSaving(false);}
  }
  function branding(){
    return <>
      <Text style={{color:ink}}>{accountMessage('dpNameFallback','Developer name fallback')}</Text>
      <TextInput accessibilityLabel={accountMessage('dpDeveloperName','Developer name')} style={[styles.input,{color:ink,borderColor:border}]}
        value={developerName} onChangeText={setDeveloperName} maxLength={80} placeholder={accountMessage('dpProfilePriority','Your developer profile takes priority')}/>
      {icon&&<Image accessibilityLabel={accountMessage('dpSelectedIcon','Selected app icon')} source={{uri:'data:image/'+(icon.startsWith('/9j/')?'jpeg':'png')+';base64,'+icon}} style={styles.icon}/>}
      {action(accountMessage('dpChooseIcon','Choose app icon'),()=>void selectIcon(),saving)}
      {icon&&action(accountMessage('dpRemoveAppIcon','Remove app icon'),()=>setIcon(null),saving)}
    </>;
  }
  function action(label:string,handler:()=>void,disabled=false){return <NativeActionButton label={label} onPress={handler} colors={colors??{ink,accent,line:border}} disabled={disabled}/>;}

  if(detail?.kind==='developer-profile')return <View style={styles.content}>
    <Text accessibilityRole="header" style={[styles.title,{color:ink}]}>{accountMessage('dpDeveloperProfile','Developer profile')}</Text>
    <TrustBadges kind="developer" verified={profile?.status==='verified'} color={accent}/>
    {profile?.status==='requested'&&<Text style={{color:ink}}>{accountMessage('dpVerificationReview','Verification in review')}</Text>}
    <Text style={{color:ink}}>{accountMessage('dpDisplayName','Developer display name')}</Text>
    <TextInput accessibilityLabel={accountMessage('dpDisplayName','Developer display name')} value={profileName} onChangeText={setProfileName} maxLength={80} style={[styles.input,{color:ink,borderColor:border}]}/>
    {!!profile?.githubProfile&&action(accountMessage('dpViewGithub','View GitHub profile'),()=>void Linking.openURL(profile.githubProfile!).catch(()=>setNotice(accountMessage('dpGithubFailed','Could not open GitHub.'))))}
    <Text style={{color:ink}}>{accountMessage('dpGithubUrl','GitHub profile URL')}</Text>
    <TextInput accessibilityLabel={accountMessage('dpGithubUrl','GitHub profile URL')} value={githubProfile} onChangeText={setGitHubProfile} autoCapitalize="none" keyboardType="url" maxLength={80} style={[styles.input,{color:ink,borderColor:border}]}/>
    {profile?.status==='verified'&&(profile.name!==profileName.trim()||(profile.githubProfile??'')!==githubProfile.trim().replace(/\/$/,'').toLowerCase())&&<Text accessibilityLiveRegion="polite" style={{color:ink}}>{accountMessage('dpBadgeWarning','Changing your developer name or GitHub profile removes the verified developer badge. You’ll need to request verification again.')}</Text>}
    {action(accountMessage('dpSaveDeveloper','Save developer profile'),()=>void saveDeveloper(),saving||!profileName.trim())}
    {profile?.status==='unverified'&&action(accountMessage('dpRequestVerification','Request verification'),()=>void saveDeveloper(true),saving||!profileName.trim())}
    {notice&&<Text accessibilityLiveRegion="polite" style={{color:ink}}>{notice}</Text>}
  </View>;
  if(configuration)return <AppConfiguration key={configuration} token={token}
    colors={colors??{ink,accent,muted:border,soft:dark?'#23355d':'#e9f0ff'}} request={async body=>{
      const response=await request('/'+configuration+'/configuration',body?{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      }:undefined);
      const result=await response.json();
      if(!response.ok)throw new Error(result.error??'Could not load configuration.');
      return result;
    }}/>;
  return <Animated.View entering={entering} style={styles.content}>
    {!detail&&<><Text accessibilityRole="header" style={[styles.title, { color: ink }]}>{accountMessage('dpDeveloperApps','Developer apps')}</Text>
    <Text style={{ color: ink }}>{accountMessage('dpPhoneIntro','Register an exact HTTPS callback, then verify your domain to activate sign-in.')}</Text>
    {action(accountMessage('dpManageDeveloperProfile','Manage developer profile'),()=>openDetail({kind:'developer-profile'}),saving)}<SignInGroups developer token={token} apps={apps??[]} colors={colors??{ink,muted:ink,accent,line:border,soft:dark?'#22344c':'#eff3fc'}}/>
    <ContainerPreferences developer token={token} colors={{ink,muted:colors?.muted??ink}}/></>}
    {apps && <>
      {!detail&&action(accountMessage('dpRegisterNew','Register a new app'),()=>openDetail({kind:'developer-register'}))}
      {!editing&&creating&&<>
      <Text style={{ color: ink }}>{accountMessage('dpApplicationName','Application name')}</Text>
      <TextInput accessibilityLabel={accountMessage('dpApplicationName','Application name')} style={[styles.input, { color: ink, borderColor: border }]} value={name} onChangeText={setName} maxLength={80} />
      <Text style={{ color: ink }}>{accountMessage('dpHttpsCallback','HTTPS callback address')}</Text>
      <TextInput accessibilityLabel={accountMessage('dpHttpsCallback','HTTPS callback address')} style={[styles.input, { color: ink, borderColor: border }]} value={callback}
        onChangeText={setCallback} autoCapitalize="none" keyboardType="url" maxLength={512} />
      {action(native?accountMessage('dpClientNative','Client type: Native app'):accountMessage('dpClientWeb','Client type: Website backend'),()=>setNative(value=>!value),saving)}
      {native&&<Text style={{color:ink}}>{accountMessage('dpNativeHelp','Use a verified HTTPS Universal Link or Android App Link as your callback. Native clients use PKCE.')}</Text>}
      {branding()}
      {action(accountMessage('dpSubmitReview','Submit for review'), () => { void submit(); }, saving || !name.trim() || !callback.trim())}</> }
      {apps.filter(app=>app.status!=='revoked'&&(!detail||(detail.kind==='developer-app'&&detail.id===app.id))).map((app) => !detail?<View key={app.id} style={[styles.item,{borderColor:border}]}>
        {action(app.name,()=>openDetail({kind:'developer-app',id:app.id}))}
        <Text style={{color:ink}}>{app.status}</Text>
      </View>:<View key={app.id} style={[styles.item, { borderColor: border }]}>
        <Text style={{ color: ink, fontWeight: '700' }}>{app.name}</Text><TrustBadges kind="app" verified={app.verified} color={accent}/>
        <Text style={{ color: ink }}>{app.status} · {app.native?accountMessage('dpNative','Native'):accountMessage('dpWeb','Web')}{app.client ? ' · ' + app.client : ''}</Text>
        {app.developerName&&<Text style={{color:ink}}>{accountMessage('dpDeveloperLabel','Developer: {name}').replace('{name}',app.developerName)}</Text>}
        {app.status!=='revoked'&& (editing===app.id?<>{branding()}
          {action(accountMessage('dpSaveBranding','Save branding'),()=>void saveBrand(app.id),saving)}
          {action(accountMessage('dpCancelEditing','Cancel editing'),()=>{setEditing(null);setDeveloperName('');setIcon(null);},saving)}</>
          :action(accountMessage('dpEditBranding','Edit branding'),()=>{setEditing(app.id);setDeveloperName(app.developerName??'');setIcon(app.icon??null);},saving))}
        {permissionApp===app.id?<View style={{gap:10}}>
          <Text accessibilityRole="header" style={{color:ink,fontWeight:'700'}}>{accountMessage('permissions','Permissions')}</Text>
          <Text style={{color:ink}}>{accountMessage('dpScopesRequired','The app must request the scopes you mark as required.')}</Text>
          {([['email',accountMessage('dpRequireEmail','Require users to share an email address')],['age_range',accountMessage('dpRequireAge','Require age range')]] as const).map(([key,label])=>{
            const restrictedEmail=key==='email'&&app.status==='active'&&app.verified&&appEmailRestrictions.some(([restriction])=>requirements[restriction]);
            return <View key={key} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
              <View style={{flex:1,gap:3}}><Text style={{color:ink}}>{label}</Text>
                {key==='email'&&<Text style={{color:colors?.muted??ink}}>{restrictedEmail?accountMessage('dpEmailRestricted','Your eligibility restrictions already require email sharing.'):accountMessage('dpEmailOptional','Leave off to let users continue without sharing an email address.')}</Text>}
              </View>
              <Switch accessibilityLabel={label} value={requirements[key]||!!restrictedEmail} disabled={saving||restrictedEmail} onValueChange={value=>setRequirements({...requirements,[key]:value})}/>
            </View>;
          })}
          {app.status==='active'&&app.verified&&<View style={{gap:10}}>
            <Text accessibilityRole="header" style={{color:ink,fontWeight:'700'}}>{accountMessage('dpEligibility','Email address eligibility')}</Text>
            <Text style={{color:ink}}>{accountMessage('dpEligibilityShort','Enabling any restriction makes email sharing required.')}</Text>
            {appEmailRestrictions.map(([key,label])=><View key={key} style={{flexDirection:'row',alignItems:'center',gap:12}}>
              <Text style={{color:ink,flex:1}}>{label}</Text><Switch accessibilityLabel={label} value={!!requirements[key]} disabled={saving} onValueChange={value=>setRequirements({...requirements,[key]:value})}/>
            </View>)}
          </View>}
          {action(accountMessage('dpSavePermissions','Save permissions'),()=>void savePermissions(app.id),saving)}
          {action(accountMessage('cancel','Cancel'),()=>setPermissionApp(''),saving)}
        </View>:action(accountMessage('dpEditPermissions','Edit permissions'),()=>{setRequirements(permissionDraft(app.requirements));setPermissionApp(app.id);},saving)}
        {token&&action(accountMessage('dpAppConfiguration','App configuration'),()=>openDetail({kind:'developer-config',id:app.id}),saving)}
        {app.status==='active'&&action(accountMessage('dpManageDatabase','Manage application database'),()=>openDetail({kind:'app-storage',id:app.id}))}
        {action(accountMessage('dpManageOnWeb','Manage app access and credentials on the web'),()=>void Linking.openURL(accountHost+'/developer?app='+app.id).catch(()=>setNotice(accountMessage('dpPortalFailed','Could not open the developer portal.'))))}
        {app.status !== 'revoked' && (revoking === app.id ? <>
          <Text style={{color:ink}}>{accountMessage('dpDeleteNotice','This disables sign-in and API access. Stored records are retained.')}</Text>
          {action(accountMessage('dpConfirmDelete','Confirm app deletion'), () => { void revoke(app.id); }, saving)}
          {action(accountMessage('cancel','Cancel'), () => setRevoking(null), saving)}
        </> : action(accountMessage('dpDeleteApp','Delete app'), () => setRevoking(app.id), saving))}
        {app.status==='pending'&&app.callbackApproved&&<>
          <Text style={{color:ink,fontWeight:'700'}}>{accountMessage('dpCallbackApproved','An administrator approved your callback URLs')}</Text>
          <Text style={{color:ink}}>{accountMessage('dpCanActivate','You can now activate this app and get its sign-in credentials.')}</Text>
          {action(app.native?accountMessage('dpGetClientId','Get client ID'):accountMessage('dpGetClientSecret','Get client ID and secret'),()=>void activate(app.id,true),saving)}
        </>}
        {app.status === 'pending' && !app.callbackApproved && <>
          <Text selectable style={{ color: ink }}>{accountMessage('dpDnsName','Name: {name}').replace('{name}','_xcenter-id.' + new URL(app.callback).hostname)}</Text><CopyButton value={'_xcenter-id.'+new URL(app.callback).hostname} label={accountMessage('dpCopyDnsName','Copy DNS record name')} color={accent}/>
          <Text selectable style={{ color: ink }}>TXT: {'xcenter-id=' + app.id}</Text><CopyButton value={'xcenter-id='+app.id} label={accountMessage('dpCopyDnsCode','Copy DNS verification code')} color={accent}/>
          {action(accountMessage('dpVerifyActivate','Verify domain and activate'), () => { void activate(app.id); }, saving)}
        </>}
      </View>)}
    </>}
    {credentials && <View style={[styles.item, { borderColor: border }]}>
      <Text style={{ color: ink }}>{credentials.clientSecret?accountMessage('dpSecretOnce','Save the client secret now. It is displayed once.'):accountMessage('dpPublicClient','Use the public client ID with PKCE.')}</Text>
      <Text selectable style={{ color: ink }}>{credentials.clientId}</Text><CopyButton value={credentials.clientId} label={accountMessage('dpCopyClientId','Copy client ID')} color={accent}/>
      {credentials.clientSecret&&<Text selectable style={{ color: ink }}>{credentials.clientSecret}</Text>}
      {!!credentials.clientSecret&&<CopyButton value={credentials.clientSecret} label={accountMessage('dpCopyClientSecret','Copy client secret')} color={accent}/>}
      {action(accountMessage('dpHideCredentials','Hide credentials'), () => setCredentials(null))}
    </View>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: ink }}>{notice}</Text>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  content: { gap: 14, maxWidth: 650 },
  title: { fontSize: 36, fontWeight: '800', letterSpacing: -1 },
  button: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 12, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
  input: { borderWidth: 1, borderRadius: 12, minHeight: 48, paddingHorizontal: 12 },
  icon: {width:48,height:48,borderRadius:10},
  item: { gap: 5, borderWidth: 1, borderRadius: 12, padding: 14 },
});
