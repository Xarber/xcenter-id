import {accountMessage,formatAccountMessage,accountLocale,localizedProblem} from './account-locale';
import Skeleton from './Skeleton.web';
import {useConfirmDialog} from './dialog-model';
import CopyButton from './CopyButton.web';
import {hostedDavClientSettings,mailClientSettings} from './mail-client-settings';
import {useEffect,useState} from 'react';import {api} from './web-account';import {confirmIdentity} from './Reauthenticate.web';
type Client={id:string;label:string;created:number;lastUsed:number|null};
export default function MailClients({username}:{username?:string}){
  const confirmAction=useConfirmDialog();
 const [clients,setClients]=useState<Client[]>([]),[label,setLabel]=useState(''),[secret,setSecret]=useState(''),[editing,setEditing]=useState(false),[status,setStatus]=useState('');
 const [ready,setReady]=useState(false);
 const [profile,setProfile]=useState<{name:string;username:string;hasPicture:boolean}|null>(null);
 const load=()=>api('mail/clients').then(r=>{setClients(r.clients);setProfile(r.profile);setReady(true);});useEffect(()=>{void load().catch(e=>setStatus(localizedProblem(e.message)));},[]);
 function act(body:object){setStatus('');void (async()=>{if(!(await api('session/access')).confirmed)await confirmIdentity();return api('mail/clients',body);})().then(async result=>{if(result.password)setSecret(result.password);setEditing(false);setLabel('');await load();}).catch(e=>setStatus(localizedProblem(e.message)));}
 if(!ready&&!status)return <Skeleton kind="detail" label={accountMessage('uiLoadingInternetAccounts',"Loading Internet Accounts")}/>;
 return <section className="xc-card xc-pad xc-stack"><h2>{accountMessage('shInternetAccounts',"Internet Accounts")}</h2><p>{accountMessage('uiAppPasswordHint',"Use one app password for mail, calendars and contacts on each device. Revoking it disconnects those services for that password.")}</p>
 <button className="xc-button xc-secondary" onClick={()=>{setEditing(!editing);setSecret('');}}>{accountMessage('uiAddAppPassword',"Add app password")}</button>
 {editing&&<form onSubmit={event=>{event.preventDefault();act({action:'create',label});}}><label>{accountMessage('uiClientName',"Client name")}<input value={label} maxLength={64} required onChange={e=>setLabel(e.target.value)}/></label><button className="xc-button xc-primary">{accountMessage('uiCreateClientCredential',"Create client credential")}</button></form>}
 {secret&&<div className="xc-info"><p>{accountMessage('uiSaveThisAppPasswordNowItIsShownOnce',"Save this app password now. It is shown once.")}</p>
   <div className="xc-code-row"><code>{secret}</code><CopyButton value={secret} label={accountMessage('uiCopyAppPassword',"Copy app password")}/></div><button className="xc-button xc-secondary" onClick={()=>setSecret('')}>{accountMessage('uiHideCredential',"Hide credential")}</button></div>}
 {clients.map(client=><div key={client.id} className="xc-list-row"><div><strong>{client.label}</strong><p>{client.lastUsed?formatAccountMessage('uiLastUsedDate',{date:new Date(client.lastUsed).toLocaleString(accountLocale())}):accountMessage('uiNotUsedYet',"Not used yet")}</p></div><button className="xc-button xc-secondary" onClick={async()=>{if(await confirmAction(formatAccountMessage('uiRevokeDevicePassword',{name:client.label}),accountMessage('frRevoke','Revoke access')))act({action:'revoke',id:client.id});}}>{accountMessage('uiRevokeClient',"Revoke client")}</button></div>)}
 <section className="xc-stack"><h3>{accountMessage('uiMailConnectionSettings',"Mail connection settings")}</h3>
 {profile&&<div className="xc-row-head">{profile.hasPicture&&<img className="xc-avatar" src="/account/avatar" alt=""/>}<strong>{profile.name}</strong></div>}
 <dl className="xc-mail-connection">{mailClientSettings(profile?.username??username).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 <h3>{accountMessage('uiCalendarAndContacts',"Calendar and contacts")}</h3>
 <dl className="xc-mail-connection">{hostedDavClientSettings.map(([label,value])=><div key={label}><dt>{label}</dt><dd style={{display:"flex",alignItems:"center",gap:8}}><span style={{flex:1,minWidth:0}}>{value}</span><CopyButton value={value} label={formatAccountMessage('uiCopyField',{name:label})}/></dd></div>)}</dl>
 <p>{accountMessage('uiDavCredentialHint',"Use your full X-Center ID mailbox address and the same app password. Add CalDAV and CardDAV separately in your device’s Internet Accounts settings.")}</p></section>{status&&<p role="status">{status}</p>}</section>;
}
