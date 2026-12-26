import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import ListPages from './ListPages';
import {useListPage,useRemoteListPage} from './list-page';
import {useDialog} from './dialog-model';
import AppIcon from './AppIcon';
import type {AppFileContainer as Container} from './account-file-containers';
import {Surface,SurfaceTitle,type DashboardTheme} from './native-surfaces';
import {formatBytes} from './storage-summary';
import TrustBadges from './TrustBadges';
import {useCallback,useEffect,useState} from 'react';
import {Image,Pressable,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountHost,nativeRequest} from './native-account';
import type {ManagedAccount} from './support-model';

type Colors=DashboardTheme;
type User=ManagedAccount&{storageOverride?:boolean;developerVerified?:boolean;admin:boolean;rootAdmin:boolean;verified:boolean;externalMailLimits?:{daily:number|null;monthly:number|null};name:string;devices:number;passkeys:number;apps:{client:string;label:string;icon?:string|null;verified?:boolean}[]};
type App={icon?:string|null;verified:boolean;id:string;name:string;status:string;restricted:boolean;callback?:string;callbacks?:string[];callbackApproved?:boolean;local?:boolean};
function Avatar({user,token,colors}:{user:ManagedAccount;token:string;colors:Colors}){
  const [failed,setFailed]=useState(false);
  return user.hasPicture&&!failed?<Image accessibilityLabel={accountMessage('nfProfilePhoto',"Profile photo")} onError={()=>setFailed(true)} source={{
    uri:accountHost+'/account/admin/accounts/'+user.username+'/avatar',
    headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'},
  }} style={{width:44,height:44,borderRadius:22}}/>:<View style={{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:colors.soft}}><Ionicons accessible={false} name="person-outline" size={23} color={colors.accent}/></View>;
}
export default function NativeAdminUsers({token,colors,openAccount,openApp,openStorage,close,requested,active}:{token:string;colors:Colors;openAccount:(username:string)=>void;openApp:(id:string,owner:string)=>void;openStorage:(id:string)=>void;close:()=>void;requested?:{username:string;app?:string};active:boolean}){
  const showDialog=useDialog();
  const [capacity,setCapacity]=useState<string|null>(null);
  const [unit,setUnit]=useState(2);
  const [mailLimits,setMailLimits]=useState<{daily:string;monthly:string}|null>(null);
  const [filter,setFilter]=useState('');
  const [loading,setLoading]=useState(true);
  const selected=requested?.username??'';
  const selectedApp=requested?.app;
  const [details,setDetails]=useState<{account:User;registered:App[];containers?:Container[]}|null>(null);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [deleting,setDeleting]=useState(false);
  const [typed,setTyped]=useState('');
  const [warning,setWarning]=useState<string|null>(null);
  const api=(path:string,data?:object)=>nativeRequest(path,token,data);
  async function load(){
    if(selected)setDetails(await api('admin/users/'+selected));
  }
  useEffect(()=>{
    if(!selected)return;
    let active=true;
    setLoading(true);
    setStatus('');
    const request=api('admin/users/'+selected);
    void request.then(result=>{
      if(!active)return;
      setDetails(result);
    }).catch(error=>{if(active)setStatus(localizedProblem(error.message));})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[selected,token,active]);
  function run(work:()=>Promise<void>,refresh=true){
    setBusy(true);setStatus('');
    void work().then(()=>refresh?load():undefined).catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
  }
  function icon(label:string,name:React.ComponentProps<typeof Ionicons>['name'],press:()=>void,disabled=busy){
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={press}
      style={({pressed})=>({minHeight:44,paddingHorizontal:10,paddingVertical:8,flexDirection:'row',gap:6,borderWidth:1,borderColor:colors.line,alignItems:'center',justifyContent:'center',borderRadius:10,
        backgroundColor:pressed?colors.soft:colors.panel,opacity:disabled?0.6:1})}><Ionicons accessible={false} name={name} size={17} color={label.startsWith('Delete')?colors.danger:colors.accent}/><Text style={{color:label.startsWith('Delete')?colors.danger:colors.ink,fontSize:13,fontWeight:'600',flexShrink:1}}>{label}</Text></Pressable>;
  }
  const user=details?.account;
  const input={color:colors.ink,borderColor:colors.line,borderWidth:1,borderRadius:10,paddingHorizontal:12,minHeight:48};
  const divider={borderTopWidth:1,borderColor:colors.line,paddingTop:12};
  const registered=details?.registered.filter(app=>app.status!=='revoked')??[];
  const loadAccounts=useCallback((path:string,signal:AbortSignal)=>nativeRequest(path,token,undefined,'GET',signal),[token]);
  const userPage=useRemoteListPage<ManagedAccount>(filter.trim().toLowerCase(),!selected&&active,loadAccounts);
  const appPage=useListPage(registered.length,selected);
  return <Surface colors={colors}>
    {selected?<>
      {loading&&<Text accessibilityRole="progressbar" style={{color:colors.muted}}>{accountMessage('uiLoadingAccount',"Loading account…")}</Text>}
      {user&&!selectedApp&&<>
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
          <Avatar user={user} token={token} colors={colors}/>
          <View style={{flex:1,gap:4}}>
            <Text accessibilityRole="header" style={{color:colors.ink,fontSize:22,fontWeight:'700'}}>{user.name}</Text>
            <Text style={{color:user.locked?colors.danger:colors.muted}}>@{user.username} · {user.locked?accountMessage('auLocked',"Locked"):accountMessage('auActive',"Active")}</Text>
            <TrustBadges verified={user.verified} admin={user.admin} color={colors.ink}/>
          </View>
        </View>
        <Text style={{color:colors.muted}}>{user.passkeys} {accountMessage('uiPasskeys',"passkeys ·")} {user.devices} {accountMessage('uiSessions',"sessions ·")} {formatBytes(user.capacity)} capacity</Text>
        <View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>
          {icon(user.verified?accountMessage('auRemoveUserVerification','Remove user verification'):accountMessage('auVerifyUser','Verify user'),'checkmark-circle-outline',()=>run(async()=>{await api('admin/users/'+user.username,{action:'verify-user',enabled:!user.verified});}))}
          {user.developerVerified!==undefined&&icon(user.developerVerified?accountMessage('auRemoveDevVerification','Remove developer verification'):accountMessage('auVerifyDeveloper','Verify developer'),'ribbon-outline',()=>run(async()=>{
            await api('admin/users/'+user.username,{action:'verify-developer',enabled:!user.developerVerified});
          }))}
          {!user.rootAdmin&&icon(user.admin?accountMessage('auRemoveAdmin','Remove admin access'):accountMessage('auGrantAdmin','Grant admin access'),'shield-checkmark-outline',()=>showDialog(accountMessage('uiChangeAdministratorAccess',"Change administrator access?"),accountMessage('uiAdministratorPowers','Administrators can manage accounts, apps and support.'),[{text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('dlgConfirm','Confirm'),onPress:()=>run(async()=>{await api('admin/users/'+user.username,{action:'set-admin',enabled:!user.admin});})}]))}
          {icon(accountMessage('auChangeStorage','Change storage'),'server-outline',()=>{setCapacity(String(user.capacity/1024**2));setUnit(2);})}
          {icon(accountMessage('auMailLimits','External email limits'),'mail-open-outline',()=>setMailLimits({daily:user.externalMailLimits?.daily==null?'':String(user.externalMailLimits.daily),monthly:user.externalMailLimits?.monthly==null?'':String(user.externalMailLimits.monthly)}))}
          {icon(user.premium?accountMessage('auDisablePremium','Disable premium aliases'):accountMessage('auEnablePremium','Enable premium aliases'),'eye-off-outline',()=>run(async()=>{await api('admin/premium',{username:user.username,enabled:!user.premium});}))}
          {!user.protected&&<>{icon(user.locked?accountMessage('auUnlock','Unlock account'):accountMessage('auLock','Lock account'),user.locked?'lock-open-outline':'lock-closed-outline',()=>run(async()=>{
            await api('admin/account-status',{username:user.username,action:user.locked?'unlock':'lock'});
          }))}
          {icon(accountMessage('auSignOutAll','Sign out all devices'),'log-out-outline',()=>showDialog(accountMessage('uiSignOutAllDevices',"Sign out all devices?"),accountMessage('uiUserCanReturn','The user can sign in again.'),[
            {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('dlgConfirm','Confirm'),onPress:()=>run(async()=>{await api('admin/account-status',{username:user.username,action:'revoke-sessions'});})},
          ]))}
          {icon(accountMessage('shDeleteAccount','Delete account'),'trash-outline',()=>{setDeleting(true);setTyped('');})}</>}
          {icon(accountMessage('auSendWarning','Send warning'),'mail-outline',()=>setWarning(''))}
        </View>
        {capacity!==null&&<View style={{gap:10}}><TextInput accessibilityLabel={accountMessage('auCapacity',"Storage capacity")} keyboardType="decimal-pad" value={capacity} onChangeText={setCapacity} style={input}/>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{['B','KB','MB','GB','TB'].map((label,i)=> <View key={label}>{icon(unit===i?formatAccountMessage('uiSelectedName',{name:label}):label,'server-outline',()=>setUnit(i))}</View>)}</View>
          {user.storageOverride&&icon(accountMessage('auResetStorage','Reset to default storage limit'),'refresh-outline',()=>run(async()=>{await api('admin/storage',{username:user.username,reset:true});setCapacity(null);} ))}
          {icon(accountMessage('uiSaveCapacity','Save capacity'),'checkmark',()=>run(async()=>{await api('admin/storage',{username:user.username,capacity:Number(capacity)*1024**unit});setCapacity(null);} ))}{icon(accountMessage('uiCancelCapacityAction','Cancel capacity'),'close',()=>setCapacity(null))}</View>}
        {mailLimits&&<View style={{gap:10}}><Text style={{color:colors.muted}}>{accountMessage('uiDefaultMailLimit',"Blank means no individual limit. The shared free-plan limit remains.")}</Text>
          <TextInput accessibilityLabel={accountMessage('uiExternalEmailsPerDay',"External emails per day")} keyboardType="number-pad" value={mailLimits.daily} onChangeText={daily=>setMailLimits({...mailLimits,daily})} style={input}/>
          <TextInput accessibilityLabel={accountMessage('uiExternalEmailsPerMonth',"External emails per month")} keyboardType="number-pad" value={mailLimits.monthly} onChangeText={monthly=>setMailLimits({...mailLimits,monthly})} style={input}/>
          {icon(accountMessage('uiSaveMailLimitsAction','Save mail limits'),'checkmark',()=>run(async()=>{await api('admin/users/'+user.username,{action:'external-mail-limits',daily:mailLimits.daily.trim()?Number(mailLimits.daily):null,monthly:mailLimits.monthly.trim()?Number(mailLimits.monthly):null});setMailLimits(null);} ))}{icon(accountMessage('uiCancelMailLimitsAction','Cancel mail limits'),'close',()=>setMailLimits(null))}</View>}
        {deleting&&<><Text style={{color:colors.ink}}>{accountMessage('uiType',"Type @")}{user.username} {accountMessage('uiDeleteIdentityHint',"without @ to delete this identity and credentials.")}</Text>
          <TextInput accessibilityLabel={accountMessage('auConfirmUsername',"Confirm username")} autoCapitalize="none" value={typed} onChangeText={setTyped} style={input}/>
          <View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>
            {icon(accountMessage('uiConfirmDeletionAction','Confirm deletion'),'checkmark',()=>run(async()=>{
              await api('admin/account-status',{username:user.username,action:'delete',confirmation:typed});
              close();
            },false),busy||typed!==user.username)}
            {icon(accountMessage('uiCancelDeletionAction','Cancel deletion'),'close',()=>setDeleting(false))}
          </View></>}
        {warning!==null&&<><TextInput accessibilityLabel={accountMessage('auWarning',"Warning")} value={warning} onChangeText={setWarning} multiline maxLength={3000}
          style={[input,{minHeight:72,paddingTop:10,textAlignVertical:'top'}]}/>
          <View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>
            {icon(accountMessage('auSendWarning','Send warning'),'send-outline',()=>run(async()=>{await api('admin/users/'+user.username,{action:'warn',text:warning});setWarning(null);}),busy||!warning.trim())}
            {icon(accountMessage('uiCancelWarningAction','Cancel warning'),'close',()=>setWarning(null))}
          </View></>}
        {!!details?.containers?.length&&<><View style={divider}><SurfaceTitle colors={colors} title={accountMessage('auAppStorage',"App storage in this account")} icon="server-outline"/></View>
          {details.containers.map(app=><View key={app.client} style={[divider,{flexDirection:'row',alignItems:'center',gap:12}]}>
            <AppIcon icon={app.icon} color={colors.accent}/><Text style={{color:colors.ink,flex:1}}>{app.name}</Text><Text style={{color:colors.muted}}>{formatBytes(app.bytes)}</Text>
          </View>)}</>}
        <View style={divider}><SurfaceTitle colors={colors} title={accountMessage('auConnectedApps',"Connected apps")} icon="apps-outline" tint="lavender"/></View>
        {!user.apps.length&&<Text style={{color:colors.muted}}>{accountMessage('auNoConnected',"No connected apps.")}</Text>}
        {user.apps.map(app=><View key={app.client} style={[divider,{gap:8,flexDirection:'row',alignItems:'center'}]}><AppIcon icon={app.icon} color={colors.accent}/><Text style={{color:colors.ink}}>{app.label}</Text><TrustBadges kind="app" verified={app.verified} color={colors.ink}/></View>)}
        <View style={divider}><SurfaceTitle colors={colors} title={accountMessage('dpRegisteredApps',"Registered apps")} icon="ribbon-outline" tint="mint"/></View>
        {!registered.length&&<Text style={{color:colors.muted}}>{accountMessage('auNoRegistered',"No registered apps.")}</Text>}
      </>}
      {user&&selectedApp&&!registered.some(app=>app.id===selectedApp)&&<Text style={{color:colors.muted}}>{accountMessage('uiThisAppIsUnavailable',"This app is unavailable.")}</Text>}
      {user&&(selectedApp?registered.filter(app=>app.id===selectedApp):registered.slice(appPage.start,appPage.end)).map(app=>!selectedApp?
        <View key={app.id} style={divider}>{icon(app.name,'apps-outline',()=>openApp(app.id,user.username))}</View>:<View key={app.id} style={[divider,{gap:8}]}>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}><AppIcon icon={app.icon} color={colors.accent}/><Text style={{color:colors.ink,flex:1}}>{app.name} · {app.status}{app.restricted?' · '+accountMessage('auRestricted',"Restricted"):''}</Text><TrustBadges kind="app" verified={app.verified} color={colors.ink}/></View>
          <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>{app.status==='pending'&&!app.local&&app.callback&&icon(app.callbackApproved?accountMessage('uiRemoveCallbackApprovalAction','Remove callback approval'):accountMessage('uiApproveCallbacksAction','Approve callback URLs'),'key-outline',()=>{
            const callbacks=app.callbacks??[app.callback!];
            const approved=!!app.callbackApproved;
            const title=approved?accountMessage('uiRemoveCallbackApprovalAction','Remove callback approval')
              :accountMessage('uiApproveCallbacksAction','Approve callback URLs');
            showDialog(title+'?',approved?accountMessage('uiRevokeCallbackHint',"The developer will need DNS verification or a new approval.")
              :accountMessage('uiVerifyCallbackOwnership','Approve only URLs whose ownership you verified independently.')+' '+callbacks.join(' · '),[
              {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:title,onPress:()=>run(async()=>{
                await api('admin/apps',{type:'callback',id:app.id,callbacks,verified:!approved});
              })},
            ]);
          })}{icon(app.verified?accountMessage('auRemoveAppVerification','Remove app verification'):accountMessage('auVerifyApp','Verify app'),'checkmark-circle-outline',()=>run(async()=>{await api('admin/apps',{type:'app',id:app.id,verified:!app.verified});}))}{app.status==='active'&&app.verified&&!app.restricted&&icon(accountMessage('dpManageStorage','Manage app storage'),'server-outline',()=>openStorage(app.id))}</View>
          {<View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>
            {app.status==='active'&&icon(app.restricted?accountMessage('auRestoreApp','Restore app'):accountMessage('auRestrictApp','Restrict app'),app.restricted?'lock-open-outline':'lock-closed-outline',()=>run(async()=>{
              await api('admin/users/'+user.username,{action:app.restricted?'restore':'restrict',app:app.id});
            }))}
            {icon(accountMessage('dpDeleteApp','Delete app'),'trash-outline',()=>showDialog(accountMessage('uiDeleteThisApp',"Delete this app?"),accountMessage('uiFutureSigninStops','Future sign-in through this registration will stop.'),[
              {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('dirDelete','Delete'),style:'destructive',onPress:()=>run(async()=>{
                await api('admin/users/'+user.username,{action:'delete',app:app.id,confirmation:app.id});
              })},
            ]))}
          </View>}
        </View>)}
      {user&&!selectedApp&&<ListPages state={appPage} label={accountMessage('dpRegisteredApps',"Registered apps")} colors={colors}/>}
    </>:<><SurfaceTitle colors={colors} title={accountMessage('auAccounts',"Accounts")} icon="people-outline"/>
      <TextInput accessibilityLabel={accountMessage('auFind',"Find an account")} autoCapitalize="none" maxLength={24} value={filter} onChangeText={setFilter}
      placeholder={accountMessage('auFind',"Find an account")} placeholderTextColor={colors.muted} style={input}/>
      {userPage.loading&&<Text accessibilityRole="progressbar" style={{color:colors.muted}}>{accountMessage('uiLoadingAccounts',"Loading accounts…")}</Text>}
      {!userPage.loading&&!userPage.error&&!userPage.items.length&&<Text style={{color:colors.muted}}>{accountMessage('auNoAccounts',"No accounts found.")}</Text>}
      {userPage.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{userPage.error}</Text>}
      {userPage.items.map(user=>
        <Pressable accessibilityRole="button" key={user.username} onPress={()=>openAccount(user.username)}
          style={({pressed})=>[divider,{minHeight:60,flexDirection:'row',alignItems:'center',gap:12,backgroundColor:pressed?colors.soft:colors.panel}]}>
          <Avatar user={user} token={token} colors={colors}/><View style={{flex:1,gap:4}}><Text style={{color:colors.ink}}>@{user.username}</Text><TrustBadges verified={user.verified} admin={user.admin} color={colors.ink}/></View>
          {user.locked?<Ionicons accessibilityLabel={accountMessage('auLocked',"Locked")} name="lock-closed-outline" size={20} color={colors.danger}/>:<Ionicons accessible={false} name="chevron-forward" size={19} color={colors.muted}/>}
        </Pressable>)}
      <ListPages state={userPage} label={accountMessage('auAccounts',"Accounts")} colors={colors}/></>}
    {status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}
  </Surface>;
}
