import Skeleton from './Skeleton.web';
import ListPages from './ListPages.web';
import {useListPage,useRemoteListPage} from './list-page';
import CallbackApproval,{type ReviewedRegistration} from './CallbackApproval.web';
import AppIcon from './AppIcon.web';
import type {AppFileContainer as Container} from './account-file-containers';
import TrustBadges from './TrustBadges.web';
import {useEffect,useState,type ReactNode} from 'react';
import {ArrowLeft,BadgeCheck,Check,Database,LockKeyhole,LogOut,Mail,Settings2,ShieldCheck,Trash2,Unlock,UserRound,X} from 'lucide-react';
import {api} from './web-account';
import {accountMessage,localizedProblem} from './account-locale';
import {formatBytes} from './storage-summary';
import type {ManagedAccount} from './support-model';

export function IconAction({label,children,onClick,disabled=false,type='button'}:{
  label:string;children:ReactNode;onClick?:()=>void;disabled?:boolean;type?:'button'|'submit';
}){
  return <button type={type} className="xc-button xc-secondary xc-icon-action" aria-label={label} title={label}
    disabled={disabled} onClick={onClick}>{children}<span>{label}</span></button>;
}

export function AdminAvatar({username,hasPicture}:{username:string;hasPicture?:boolean}){
  const [failed,setFailed]=useState(false);
  return <span className="xc-avatar xc-admin-avatar">{hasPicture&&!failed?
    <img width={44} height={44} alt="" src={'/account/admin/accounts/'+username+'/avatar'} onError={()=>setFailed(true)}/>:
    <UserRound size={24} aria-hidden="true"/>}</span>;
}
type Details=ManagedAccount&{storageOverride?:boolean;developerVerified?:boolean;externalMailLimits?:{daily:number|null;monthly:number|null;usedToday:number;usedMonth:number};admin:boolean;rootAdmin:boolean;verified:boolean;name:string;created:number;devices:number;passkeys:number;apps:{client:string;label:string;icon?:string|null;verified?:boolean}[]};
type Registered=ReviewedRegistration&{icon?:string|null;verified:boolean;id:string;name:string;status:string;restricted:boolean;callback:string};
const loadAccounts=(path:string,signal:AbortSignal)=>api(path,undefined,'GET',signal);

export function AdminAccounts(){
  const [details,setDetails]=useState<{account:Details;registered:Registered[];containers?:Container[]}|null>(null);
  const [filter,setFilter]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [action,setAction]=useState('');
  const [text,setText]=useState('');
  const [capacity,setCapacity]=useState('');
  const [mailDaily,setMailDaily]=useState('');const [mailMonthly,setMailMonthly]=useState('');
  const [unit,setUnit]=useState(2);
  const name=/^\/admin\/users\/([a-z0-9._-]{3,24})$/.exec(window.location.pathname)?.[1];
  async function load(){
    if(name){setDetails(await api('admin/users/'+name));}
  }
  function run(work:()=>Promise<void>){
    setBusy(true);setStatus('');
    void work().catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
  }
  useEffect(()=>{if(name)run(load);},[name]);
  async function mutate(path:string,data:{action?:string}&Record<string,unknown>){
    await api(path,data);setAction('');setConfirmation('');setText('');await load();setStatus(data.action==='delete'?accountMessage('dpDeleted','App deleted.'):accountMessage('auSaved','Saved.'));
  }
  const user=details?.account;
  const registrations=details?.registered.filter(app=>app.status!=='revoked')??[];
  const userPage=useRemoteListPage<ManagedAccount>(filter.trim().toLowerCase(),!name,loadAccounts);
  const targeted=window.location.hash.startsWith('#app-')?window.location.hash.slice(5):'';
  const registeredPage=useListPage(registrations.length,name??'');
  useEffect(()=>{
    if(!targeted||!details)return;
    const index=registrations.findIndex(app=>app.id===targeted);
    if(index>=0){
      registeredPage.go(Math.floor(index/registeredPage.size)+1);
      requestAnimationFrame(()=>document.getElementById('app-'+targeted)?.scrollIntoView({block:'center'}));
    }
  },[targeted,details]);
  return <><section className="xc-card xc-pad xc-stack">
    {name?<><a className="xc-button xc-secondary xc-self-start" href="/admin" aria-label={accountMessage('auAllAccounts','All accounts')} title={accountMessage('auAllAccounts','All accounts')}><ArrowLeft size={20}/></a>
      {user&&<>
        <div className="xc-row-head"><AdminAvatar username={user.username} hasPicture={user.hasPicture}/><div><h2 className="xc-identity-label">{user.name}<TrustBadges compact verified={user.verified} admin={user.admin}/></h2><p>@{user.username} · {user.locked?accountMessage('auLocked','Locked'):accountMessage('auActive','Active')}</p></div></div>
        <p>{accountMessage('auSummary','{passkeys} passkeys · {sessions} sessions · {capacity} capacity').replace('{passkeys}',String(user.passkeys)).replace('{sessions}',String(user.devices)).replace('{capacity}',formatBytes(user.capacity))}</p>
        <p>{accountMessage('auCreated','Created {date}').replace('{date}',new Date(user.created).toLocaleDateString())}</p>
        <div className="xc-actions">
          <IconAction label={user.verified?accountMessage('auRemoveUserVerification','Remove user verification'):accountMessage('auVerifyUser','Verify user')} disabled={busy} onClick={()=>run(()=>mutate('admin/users/'+user.username,{action:'verify-user',enabled:!user.verified}))}><ShieldCheck size={20}/></IconAction>
          {user.developerVerified!==undefined&&<IconAction label={user.developerVerified?accountMessage('auRemoveDevVerification','Remove developer verification'):accountMessage('auVerifyDeveloper','Verify developer')} disabled={busy}
            onClick={()=>run(()=>mutate('admin/users/'+user.username,{action:'verify-developer',enabled:!user.developerVerified}))}><BadgeCheck size={20}/></IconAction>}
          {!user.rootAdmin&&<IconAction label={user.admin?accountMessage('auRemoveAdmin','Remove admin access'):accountMessage('auGrantAdmin','Grant admin access')} disabled={busy} onClick={()=>setAction('admin')}><ShieldCheck size={20}/></IconAction>}
          {!user.protected&&<><IconAction label={user.locked?accountMessage('auUnlock','Unlock account'):accountMessage('auLock','Lock account')} disabled={busy} onClick={()=>run(()=>mutate('admin/account-status',
            {username:user.username,action:user.locked?'unlock':'lock'}))}>{user.locked?<Unlock size={20}/>:<LockKeyhole size={20}/>}</IconAction>
            <IconAction label={accountMessage('auSignOutAll','Sign out all devices')} disabled={busy} onClick={()=>setAction('logout')}><LogOut size={20}/></IconAction>
            <IconAction label={accountMessage('shDeleteAccount','Delete account')} disabled={busy} onClick={()=>{setAction('delete');setConfirmation('');}}><Trash2 size={20}/></IconAction></>}
          <IconAction label={accountMessage('auMailLimits','External email limits')} disabled={busy} onClick={()=>{setMailDaily(user.externalMailLimits?.daily==null?'':String(user.externalMailLimits.daily));setMailMonthly(user.externalMailLimits?.monthly==null?'':String(user.externalMailLimits.monthly));setAction('mail-limits');}}><Mail size={20}/></IconAction>
          <IconAction label={accountMessage('auSendWarning','Send warning')} disabled={busy} onClick={()=>{setAction('warn');setText('');}}><Mail size={20}/></IconAction>
          <IconAction label={accountMessage('auChangeStorage','Change storage')} disabled={busy} onClick={()=>{setAction('capacity');setCapacity(String(user.capacity/1024**2));setUnit(2);}}><Settings2 size={20}/></IconAction>
          <IconAction label={user.premium?accountMessage('auDisablePremium','Disable premium aliases'):accountMessage('auEnablePremium','Enable premium aliases')} disabled={busy} onClick={()=>run(()=>mutate('admin/premium',{username:user.username,enabled:!user.premium}))}><ShieldCheck size={20}/></IconAction>
        </div>
        {['delete','logout','capacity','warn','admin','mail-limits'].includes(action)&&<form className="xc-stack" onSubmit={event=>{
          event.preventDefault();
          run(async()=>{
            if(action==='delete'){await api('admin/account-status',{username:user.username,action:'delete',confirmation});window.location.assign('/admin');}
            else if(action==='logout')await mutate('admin/account-status',{username:user.username,action:'revoke-sessions'});
            else if(action==='mail-limits')await mutate('admin/users/'+user.username,{action:'external-mail-limits',daily:mailDaily.trim()?Number(mailDaily):null,monthly:mailMonthly.trim()?Number(mailMonthly):null});
            else if(action==='admin')await mutate('admin/users/'+user.username,{action:'set-admin',enabled:!user.admin});
            else if(action==='capacity')await mutate('admin/storage',{username:user.username,capacity:Number(capacity)*1024**unit});
            else await mutate('admin/users/'+user.username,{action:'warn',text});
          });
        }}>
          {action==='delete'&&<><p>{accountMessage('auDeleteHelp','Deleting removes the profile and credentials and signs out all devices. Type the username to confirm.')}</p>
            <label>{accountMessage('auConfirmUsername','Confirm username')}<input required value={confirmation} onChange={event=>setConfirmation(event.target.value)}/></label></>}
          {action==='logout'&&<p>{accountMessage('auSignOutQuestion','Sign out every device for @{username}?').replace('{username}',user.username)}</p>}
          {action==='warn'&&<label>{accountMessage('auWarning','Warning')}<textarea required maxLength={3000} value={text} onChange={event=>setText(event.target.value)}/></label>}
          {action==='mail-limits'&&<><p>{accountMessage('auMailLimitsHelp','External email only. Leave a limit blank to remove it for this user. The service free-plan ceiling remains.')}</p><label>{accountMessage('auPerDay','Emails per day')}<input type="number" min={0} max={1000000} value={mailDaily} onChange={e=>setMailDaily(e.target.value)}/></label><label>{accountMessage('auPerMonth','Emails per month')}<input type="number" min={0} max={1000000} value={mailMonthly} onChange={e=>setMailMonthly(e.target.value)}/></label></>}
          {action==='admin'&&<p>{(user.admin?accountMessage('auRemoveAdminQuestion','Remove administrator access from @{username}? Administrators can manage accounts, apps and support.'):accountMessage('auGrantAdminQuestion','Grant administrator access to @{username}? Administrators can manage accounts, apps and support.')).replace('{username}',user.username)}</p>}
          {action==='capacity'&&user.storageOverride&&<button type="button" className="xc-button xc-secondary xc-self-start" onClick={()=>run(()=>mutate('admin/storage',{username:user.username,reset:true}))}>{accountMessage('auResetStorage','Reset to default storage limit')}</button>}
          {action==='capacity'&&<div className="xc-actions"><label>{accountMessage('auCapacity','Storage capacity')}<input type="number" min={0.001} max={100*1024**4} step="any" required value={capacity} onChange={event=>setCapacity(event.target.value)}/></label><label>{accountMessage('auUnit','Unit')}<select aria-label={accountMessage('auUnit','Unit')} value={unit} onChange={event=>setUnit(Number(event.target.value))}>{['B','KB','MB','GB','TB'].map((u,i)=><option key={u} value={i}>{u}</option>)}</select></label></div>}
          <div className="xc-actions"><IconAction type="submit" label={accountMessage('auConfirmAction','Confirm action')} disabled={busy||action==='delete'&&confirmation!==user.username}><Check size={20}/></IconAction>
            <IconAction label={accountMessage('auCancelAction','Cancel action')} disabled={busy} onClick={()=>setAction('')}><X size={20}/></IconAction></div>
        </form>}
        <details><summary>{accountMessage('auActionsTitle','What these actions do')}</summary><p>{accountMessage('auActionsHelp','Lock restricts account use while keeping sessions. Sign out all devices revokes sessions. Delete removes the identity and credentials after confirmation. Premium aliases enables named Hide My Email addresses. Verification and administrator access are separate privileges.')}</p></details>
        {!!details?.containers?.length&&<section><h3>{accountMessage('auAppStorage','App storage in this account')}</h3>
          {details.containers.map(app=><div className="xc-list-row" key={app.client}>
            <div className="xc-row-head"><AppIcon icon={app.icon}/><strong>{app.name}</strong></div><span>{formatBytes(app.bytes)}</span>
          </div>)}
        </section>}
        <h3>{accountMessage('auConnectedApps','Connected apps')}</h3>
        {!user.apps.length&&<p>{accountMessage('auNoConnected','No connected apps.')}</p>}
        {user.apps.map(app=><div className="xc-list-row" key={app.client}><div className="xc-row-head"><AppIcon icon={app.icon}/><span className="xc-identity-label">{app.label}<TrustBadges compact kind="app" verified={app.verified}/></span></div></div>)}
        <section className="xc-stack"><div className="xc-row-head"><BadgeCheck size={21}/><h2>{accountMessage('dpRegisteredApps','Registered apps')}</h2></div>
        {!registrations.length&&<p>{accountMessage('auNoRegistered','No registered apps.')}</p>}
        {registrations.slice(registeredPage.start,registeredPage.end).map(app=><div id={'app-'+app.id} key={app.id} className="xc-list-row xc-permission-row">
          <div className="xc-row-head"><AppIcon icon={app.icon}/><div><strong className="xc-identity-label">{app.name}<TrustBadges compact kind="app" verified={app.verified}/></strong><p>{app.status}{app.restricted?' · '+accountMessage('auRestricted','Restricted'):''}</p><p>{new URL(app.callback).hostname}</p></div></div>
          <div className="xc-actions xc-registration-actions"><CallbackApproval app={app} disabled={busy} save={body=>run(()=>mutate('admin/apps',body))}/><IconAction label={app.verified?accountMessage('auRemoveAppVerification','Remove app verification'):accountMessage('auVerifyApp','Verify app')} disabled={busy} onClick={()=>run(()=>mutate('admin/apps',{type:'app',id:app.id,verified:!app.verified}))}><ShieldCheck size={20}/></IconAction>{app.status==='active'&&app.verified&&!app.restricted&&<a className="xc-button xc-secondary" href={'/developer/storage/'+app.id+'?from=admin&account='+user.username}><Database size={17}/> {accountMessage('dpManageStorage','Manage app storage')}</a>}
            {app.status==='active'&&<IconAction label={app.restricted?accountMessage('auRestoreApp','Restore app'):accountMessage('auRestrictApp','Restrict app')} disabled={busy} onClick={()=>run(()=>mutate('admin/users/'+user.username,
              {action:app.restricted?'restore':'restrict',app:app.id}))}>{app.restricted?<Unlock size={20}/>:<LockKeyhole size={20}/>}</IconAction>}
            <IconAction label={accountMessage('auDeleteRegistered','Delete registered app')} disabled={busy} onClick={()=>{setAction('app-'+app.id);setConfirmation('');}}><Trash2 size={20}/></IconAction>
          </div>
          {action==='app-'+app.id&&<div className="xc-stack xc-registration-confirm"><p>{accountMessage('auDeleteRegQuestion','Delete this registration and stop its future sign-ins?')}</p>
            <IconAction label={accountMessage('dpConfirmDelete','Confirm app deletion')} disabled={busy} onClick={()=>run(()=>mutate('admin/users/'+user.username,{action:'delete',app:app.id,confirmation:app.id}))}><Check size={20}/></IconAction>
            <IconAction label={accountMessage('auCancelDeletion','Cancel app deletion')} disabled={busy} onClick={()=>setAction('')}><X size={20}/></IconAction></div>}
        </div>)}<ListPages state={registeredPage} label={accountMessage('dpRegisteredApps','Registered apps')}/></section>
      </>}
    </>:<><h2>{accountMessage('auAccounts','Accounts')}</h2><label>{accountMessage('auFind','Find an account')}<input type="search" maxLength={24} value={filter} onChange={event=>setFilter(event.target.value)}/></label>
      {userPage.loading&&<Skeleton card={false} label={accountMessage('auLoading','Loading accounts')}/>}
      {userPage.error&&<p role="alert">{userPage.error}</p>}
      {!userPage.loading&&!userPage.error&&!userPage.items.length&&<p>{accountMessage('auNoAccounts','No accounts found.')}</p>}
      {userPage.items.map(user=>
        <a className="xc-list-row" key={user.username} href={'/admin/users/'+user.username}>
          <span className="xc-row-head"><AdminAvatar username={user.username} hasPicture={user.hasPicture}/><span className="xc-identity-label"><strong>@{user.username}</strong><TrustBadges compact verified={user.verified} admin={user.admin}/></span></span>
          {user.locked&&<LockKeyhole size={18} aria-label={accountMessage('auLocked','Locked')}/>}
        </a>)}<ListPages state={userPage} label={accountMessage('auAccounts','Accounts')}/></>}
    {status&&<p role="status">{status}</p>}
  </section></>;
}
