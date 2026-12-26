import {accountLocale,accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import NativeActionButton from './NativeActionButton';
import {useEffect,useState} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import {backupContents,canRestore,type Backups} from './app-backups';
import {nativeReauthenticate,nativeRequest} from './native-account';
import {formatBytes} from './storage-summary';
import {useDialog} from './dialog-model';

export default function AppBackups({offline=false,client,back,token,colors}:{offline?:boolean;client:string;back?:()=>void;token:string;colors:{ink:string;muted:string;accent:string;line:string}}){
  const [data,setData]=useState<Backups|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
  const [details,setDetails]=useState<string|null>(null);
  const dialog=useDialog();
  const path='app-backups/'+encodeURIComponent(client);
  const api=(route:string,body?:object,method?:string)=>nativeRequest(route,token,body,method);
  const load=async()=>{setData(await api(path));};
  useEffect(()=>{void load().catch(error=>setStatus(localizedProblem(error.message)));},[client,token,offline]);
  async function run(work:()=>Promise<unknown>,success:string){
    if(busy||offline)return;
    setBusy(true);
    setStatus('');
    try{const result=await work();if(result===false)return;await load();setStatus(success);}
    catch(error){setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('uiBackupUnavailable',"Backup unavailable."));}
    finally{setBusy(false);}
  }
  function button(label:string,action:()=>void,icon?:'archive-outline'|'trash-outline'|'copy-outline'){return <NativeActionButton label={label} onPress={action} colors={colors} disabled={busy} icon={icon} iconOnly={!!icon}/>;}
  return <View style={{gap:12}}>
    {back&&button(accountMessage('uiBackToApps',"Back to apps"),back)}
    <Text accessibilityRole="header" style={{color:colors.ink,fontSize:20,fontWeight:'700'}}>{accountMessage('uiAppBackups',"App backups")}</Text>
    {!data&&!status&&<Text style={{color:colors.muted}}>{accountMessage('uiLoadingBackups2',"Loading backups…")}</Text>}
    {data&&!data.policy&&<Text style={{color:colors.muted}}>{accountMessage('uiThisAppHasNotEnabledBackups',"This app has not enabled backups.")}</Text>}
    {data?.policy&&<>
      {!offline&&button(accountMessage('uiCreateBackup',"Create backup"),()=>void run(()=>api(path,{}),accountMessage('uiBackupCreatedMessage','Backup created.')))}
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Text style={{color:colors.ink,flex:1}}>{accountMessage('uiAllowThisAppToRequestBackups',"Allow this app to request backups")}</Text>
        <Switch accessibilityLabel={accountMessage('uiAllowThisAppToRequestBackups',"Allow this app to request backups")} value={data.allowApp} disabled={busy||offline}
          onValueChange={enabled=>void run(()=>api(path+'/permission',{enabled},'PUT'),accountMessage('uiBackupAccessSaved','Backup permission saved.'))}/>
      </View>
    </>}
    {data?.snapshots.map(item=>{
      const when=new Date(item.created).toLocaleString(accountLocale());
      return <View key={item.id} style={{flexDirection:'row',alignItems:'center',gap:8,borderColor:colors.line,borderBottomWidth:1}}>
        <View style={{flex:1,minWidth:0,paddingVertical:8}}><Text style={{color:colors.ink,fontWeight:'700'}}>{when}</Text>
          {item.requested&&<Text style={{color:colors.muted}}>{accountMessage('uiRestoreRequestedByApp',"Restore requested by app")}</Text>}
          <Text style={{color:colors.muted}}>{(item.selection.records!==null||item.selection.files!=='all')&&(accountMessage('uiPartialBackup',"Partial")+' · ')}{backupContents(item)} · {formatBytes(item.bytes)} · {formatAccountMessage('uiVersionNumber',{version:item.version})}</Text>
          {button(details===item.id?accountMessage('uiHideBackupDetails',"Hide backup details"):accountMessage('uiBackupDetails',"Backup details"),()=>setDetails(details===item.id?null:item.id))}
          {details===item.id&&([[accountMessage('uiBackupIdentifier','Backup ID'),item.id],['SHA-256',item.sha256]] as const).map(([label,value])=>value&&<View key={label} style={{flexDirection:'row',alignItems:'center',gap:4}}>
            <View style={{minWidth:0,flex:1}}><Text style={{color:colors.muted}}>{label}</Text><Text selectable style={{color:colors.ink}}>{value}</Text></View>
            {button(formatAccountMessage('uiCopyField',{name:label}),()=>void Clipboard.setStringAsync(value).then(copied=>setStatus(copied?formatAccountMessage('uiCopiedField',{name:label}):formatAccountMessage('uiCopyFieldError',{name:label}))).catch(()=>setStatus(formatAccountMessage('uiCopyFieldError',{name:label}))),'copy-outline')}
          </View>)}</View>
        {!offline&&item.requested&&button(accountMessage('uiDismissRequest',"Dismiss request"),()=>void run(()=>api(path+'/'+item.id+'/dismiss',{}),accountMessage('uiRestoreDismissed','Restore request dismissed.')))}
        {!offline&&canRestore(data.policy,item)&&button(formatAccountMessage('uiRestoreBackupDate',{date:when}),()=>dialog(accountMessage('uiRestoreThisBackup','Restore this backup?'),
          accountMessage('uiRestoreIncludedHint','This restores the included records and files. Data outside the backup scope stays in place.'),[
            {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('uiRestoreAction','Restore'),style:'destructive',onPress:()=>void run(async()=>{
              if(!(await api('session/access')).confirmed&&!await nativeReauthenticate(token))return false;
              return api(path+'/'+item.id+'/restore',{});
            },accountMessage('uiBackupRestoredMessage','Backup restored.'))},
          ]),'archive-outline')}
        {!offline&&button(formatAccountMessage('uiDeleteBackupDate',{date:when}),()=>dialog(accountMessage('uiPermanentlyDeleteThisBackup','Permanently delete this backup?'),undefined,[
          {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('uiDeleteBackupAction','Delete backup'),style:'destructive',onPress:()=>void run(()=>api(path+'/'+item.id,{},'DELETE'),accountMessage('uiBackupDeletedMessage','Backup deleted.'))},
        ]),'trash-outline')}
      </View>;
    })}
    {data&&!data.snapshots.length&&<Text style={{color:colors.muted}}>{accountMessage('uiNoBackupsYet',"No backups yet.")}</Text>}
    {status&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{status}</Text>}
  </View>;
}
