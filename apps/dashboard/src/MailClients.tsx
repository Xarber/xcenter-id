import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import {portraitSource} from './saved-account';
import NativeActionButton from './NativeActionButton';
import {useDialog} from './dialog-model';
import CopyButton from './CopyButton';
import {hostedDavClientSettings,mailClientSettings} from './mail-client-settings';
import {useEffect,useState} from 'react';import {Image,Pressable,Text,TextInput,View} from 'react-native';import {accountHost,nativeReauthenticate,nativeRequest} from './native-account';
export default function MailClients({token,colors,username,avatar,offline}:{username?:string;avatar?:string;offline?:boolean;token:string;colors:{ink:string;muted:string;accent:string;soft:string}}){
  const showDialog=useDialog();
 const [clients,setClients]=useState<{id:string;label:string}[]>([]),[label,setLabel]=useState(''),[secret,setSecret]=useState(''),[editing,setEditing]=useState(false),[status,setStatus]=useState('');
 const [profile,setProfile]=useState<{name:string;username:string;hasPicture:boolean}|null>(null);
 const portrait=profile?.hasPicture?portraitSource(avatar,accountHost,token,offline):undefined;
 const load=()=>nativeRequest('mail/clients',token).then(r=>{setClients(r.clients);setProfile(r.profile);});useEffect(()=>{void load().catch(e=>setStatus(localizedProblem(e.message)));},[token]);
 async function act(body:object){try{if(!(await nativeRequest('session/access',token)).confirmed)await nativeReauthenticate(token);const result=await nativeRequest('mail/clients',token,body);if(result.password)setSecret(result.password);setEditing(false);setLabel('');await load();}catch(e){setStatus(e instanceof Error?localizedProblem(e.message):accountMessage('uiCouldNotUpdateInternetAccounts',"Could not update Internet Accounts."));}}
 const button=(text:string,press:()=>void)=><NativeActionButton label={text} onPress={press} colors={colors}/>;
 return <View style={{gap:12}}><Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('shInternetAccounts',"Internet Accounts")}</Text><Text style={{color:colors.muted}}>{accountMessage('uiAppPasswordSummary',"Use one app password for mail, calendars and contacts on each device.")}</Text>{button(accountMessage('uiAddAppPassword',"Add app password"),()=>{setEditing(!editing);setSecret('');})}
 {editing&&<><TextInput accessibilityLabel={accountMessage('uiClientName',"Client name")} value={label} maxLength={64} onChangeText={setLabel} style={{color:colors.ink,minHeight:48}}/>{button(accountMessage('uiCreateClientCredential',"Create client credential"),()=>void act({action:'create',label}))}</>}
 {secret&&<View style={{gap:6,padding:12,borderRadius:12,backgroundColor:colors.soft}}>
   <Text style={{color:colors.ink}}>{accountMessage('uiSaveThisPasswordNowItIsShownOnce',"Save this password now. It is shown once.")}</Text><View style={{flexDirection:'row',alignItems:'center'}}>
   <Text selectable style={{flex:1,color:colors.ink}}>{secret}</Text><CopyButton value={secret} label={accountMessage('uiCopyAppPassword',"Copy app password")} color={colors.accent}/></View>
   {button(accountMessage('uiHideCredential',"Hide credential"),()=>setSecret(''))}</View>}
 {clients.map(client=><View key={client.id} style={{gap:6}}><Text style={{color:colors.ink}}>{client.label}</Text>{button(accountMessage('uiRevokeClient',"Revoke client"),()=>showDialog(formatAccountMessage('uiRevokeDevicePassword',{name:client.label}),accountMessage('uiDevicePasswordLoss','The device will lose access to mail, calendars and contacts with this password.'),[{text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('uiRevokeAction','Revoke'),style:'destructive',onPress:()=>void act({action:'revoke',id:client.id})}]))}</View>)}
 <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('uiMailConnectionSettings',"Mail connection settings")}</Text>
 {profile&&<View style={{flexDirection:'row',alignItems:'center',gap:10}}>{portrait&&<Image accessible={false}
   source={portrait}
   style={{width:36,height:36,borderRadius:18}}/>}<Text style={{color:colors.ink,fontWeight:'700'}}>{profile.name}</Text></View>}
 {mailClientSettings(profile?.username??username).map(([label,value])=><View key={label} style={{padding:10,borderRadius:8,backgroundColor:colors.soft}}>
   <Text style={{color:colors.muted}}>{label}</Text><Text selectable style={{color:colors.ink}}>{value}</Text>
 </View>)}
 <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('uiCalendarAndContacts',"Calendar and contacts")}</Text>
 {hostedDavClientSettings.map(([label,value])=><View key={label} style={{padding:10,borderRadius:8,backgroundColor:colors.soft}}>
   <Text style={{color:colors.muted}}>{label}</Text>
   <View style={{flexDirection:'row',alignItems:'center',width:'100%',gap:8}}><Text selectable style={{color:colors.ink,flex:1}}>{value}</Text>
   <CopyButton value={value} label={formatAccountMessage('uiCopyField',{name:label})} color={colors.accent}/></View>
 </View>)}
 <Text style={{color:colors.muted}}>{accountMessage('uiDavCredentialSummary',"Add CalDAV and CardDAV separately using your full mailbox address and this app password.")}</Text>
 {status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}</View>;
}
