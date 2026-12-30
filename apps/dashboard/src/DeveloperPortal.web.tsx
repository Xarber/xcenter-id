import SignInGroups from './SignInGroups.web';
import ContainerPreferences from './ContainerPreferences.web';
import Skeleton from './Skeleton.web';
import ListPages from './ListPages.web';
import {useListPage} from './list-page';
import AppConfiguration from './AppConfiguration.web';
import {useConfirmDialog} from './dialog-model';
import CopyButton from './CopyButton.web';
import DeveloperAppAccess from './DeveloperAppAccess.web';
import {confirmIdentity} from './Reauthenticate.web';
import {api} from './web-account';
import {accountMessage,localizedProblem} from './account-locale';
import TrustBadges from './TrustBadges.web';
import { ArrowLeft, Braces, ChevronRight, Database, Grid2X2, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { developerApi, optionalClaims, appEmailRestrictions, permissionDraft, readAppIcon, type AppRegistration } from './developer-web';

type Draft=Pick<AppRegistration,'name'|'description'|'repository'|'icon'|'callbacks'|'native'|'local'>;
const blank=():Draft=>({name:'',description:'',repository:'',icon:null,callbacks:[''],native:false});

function PeerSettings({registration}:{registration:string}){
  const [policy,setPolicy]=useState<{enabled:boolean;discovery:boolean}|null>(null);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState('');
  const path='apps/'+registration+'/peers';
  const requests=useRef<AbortController|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    requests.current=controller;
    void developerApi(path,undefined,'GET',controller.signal).then(value=>{if(!controller.signal.aborted)setPolicy(value);})
      .catch(error=>{if(!controller.signal.aborted)setFeedback(localizedProblem(error.message));});
    return ()=>{controller.abort();};
  },[path]);
  async function save(change:{enabled:boolean;discovery:boolean}){
    setBusy(true);setFeedback('');
    const signal=requests.current?.signal;
    try{const saved=await developerApi(path,change,'POST',signal);if(!signal?.aborted)setPolicy(saved);}
    catch(error){if(!signal?.aborted)setFeedback(error instanceof Error?localizedProblem(error.message):accountMessage('dpPeerSaveFailed','Could not save peer settings.'));}
    finally{if(!signal?.aborted)setBusy(false);}
  }
  return <section className="xc-card xc-pad xc-stack">
    <h2>{accountMessage('dpPeerTitle','Peer connections')}</h2>
    <p>{accountMessage('dpPeerHelp','Use shared WebRTC signaling for this app. Other apps cannot see or contact these peers.')}</p>
    {policy&&<>
      <label className="xc-list-row"><span>{accountMessage('dpPeerEnable','Enable peer signaling')}</span><input type="checkbox" role="switch"
        checked={policy.enabled} disabled={busy} onChange={event=>void save({...policy,enabled:event.target.checked})}/></label>
      <label className="xc-list-row"><span>{accountMessage('dpPeerDiscovery','List discoverable peers in this app')}</span><input type="checkbox" role="switch"
        checked={policy.discovery} disabled={busy||!policy.enabled} onChange={event=>void save({...policy,discovery:event.target.checked})}/></label>
      <p>{accountMessage('dpPeerDiscoveryHelp','Only peers using this registration can list peers that opt in to discovery.')}</p>
      <a href="/docs/sdk/list-peers">{accountMessage('dpPeerReference','Peer discovery reference')}</a>
    </>}
    {feedback&&<p role="alert">{feedback}</p>}
  </section>;
}

function SandboxAppEvents({id}:{id:string}){
  const [events,setEvents]=useState<{event:string;created:number}[]|null>(null);
  const [status,setStatus]=useState('');
  const [sandbox,setSandbox]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch('/account/environment',{signal:controller.signal}).then(result=>result.json())
      .then(result=>setSandbox(result.sandbox===true)).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if(!sandbox)return null;
  return <section className="xc-card xc-pad xc-stack"><h3>{accountMessage('dpTestRequests','Test requests')}</h3>
    <button type="button" className="xc-button xc-secondary xc-self-start" onClick={()=>{
      setStatus('');
      void fetch('/account/developer/apps/'+encodeURIComponent(id)+'/sandbox-events',{cache:'no-store'}).then(async response=>{
        if(!response.ok)throw new Error('Could not load test requests.');
        setEvents((await response.json()).events);
      }).catch(error=>setStatus(localizedProblem(error.message)));
    }}>{events?accountMessage('nfRefreshRequests','Refresh requests'):accountMessage('dpShowRequests','Show requests')}</button>
    {events?.length===0&&<p>{accountMessage('dpNoTestRequests','No recent test requests.')}</p>}
    {!!events?.length&&<ul>{events.map((item,index)=><li key={item.created+'-'+index}>{item.event} · {new Date(item.created).toLocaleString()}</li>)}</ul>}
    {status&&<p role="alert">{status}</p>}
  </section>;
}

export default function DeveloperPortal({back,owner}:{back:()=>void;owner?:string}){
  const confirmAction=useConfirmDialog();
  const [apps,setApps]=useState<AppRegistration[]|null>(null);
  const page=useListPage(apps?.length??0);
  const [selection,setSelection]=useState<AppRegistration|'create'|null>(null);
  const [draft,setDraft]=useState<Draft>(blank);
  const [requirements,setRequirements]=useState(optionalClaims);
  const [deleteConfirm,setDeleteConfirm]=useState(false);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [showConfiguration,setShowConfiguration]=useState(false);
  const [secret,setSecret]=useState<{clientId:string;clientSecret?:string}|null>(null);
  async function load(){
    const result=await developerApi('apps');
    const available:AppRegistration[]=result.apps.filter((app:AppRegistration)=>app.status!=='revoked');
    setApps(available);
    return available;
  }
  useEffect(()=>{void load().then(available=>{
    const id=new URLSearchParams(location.search).get('app');
    const restored=available.find(app=>app.id===id);
    if(restored)edit(restored);
  }).catch(error=>setNotice(localizedProblem(error.message)));},[]);
  function edit(item:AppRegistration|'create'|null){
    setSelection(item);setShowConfiguration(false);setDeleteConfirm(false);setNotice('');setSecret(null);
    setRequirements(item&&item!=='create'?permissionDraft(item.requirements):optionalClaims);
    setDraft(item&&item!=='create'?{...item,callbacks:item.callbacks??[item.callback]}:blank());
  }
  function work(job:()=>Promise<void>){
    setBusy(true);setNotice('');
    void job().catch(error=>setNotice(error instanceof Error?localizedProblem(error.message):accountMessage('fiActionFailed','Could not complete this action.'))).finally(()=>setBusy(false));
  }
  function save(){
    work(async()=>{
      const result=selection==='create'?await developerApi('apps',draft):
        await developerApi('apps/'+selection?.id+'/profile',draft,'PUT');
      setSelection(result);setDraft({...result,callbacks:result.callbacks??[result.callback]});
      await load();setNotice(selection==='create'?accountMessage('dpRegistered','App registered. Verify the callback domain to activate sign-in.'):accountMessage('dpProfileSaved','App profile saved.'));
    });
  }

  if(!selection)return <div key="registered-apps" className="xc-stack">
    <div className="xc-portal-toolbar"><h2>{accountMessage('dpRegisteredApps','Registered apps')}</h2>
      <button className="xc-button xc-primary" onClick={()=>edit('create')} disabled={!apps}><Plus size={18}/> {accountMessage('dpRegisterApp','Register an app')}</button></div>
    <a href="/profile/developer">{accountMessage('dpManageProfile','Manage your developer profile')}</a>
    <SignInGroups developer apps={apps??[]}/><section className="xc-card xc-pad"><ContainerPreferences developer key={owner} owner={owner}/></section>
    {apps?.slice(page.start,page.end).map(item=><button type="button" className="xc-card xc-permission-link xc-portal-app" onClick={()=>edit(item)} key={item.id}>
      <span className="xc-symbol xc-lavender">{item.icon?<img src={'data:image/png;base64,'+item.icon} alt=""/>:<Grid2X2 size={20}/>}</span>
      <span className="xc-permission-name"><strong className="xc-identity-label">{item.name}<TrustBadges compact kind="app" verified={item.verified}/></strong><span>{item.local?accountMessage('dpLocalApp','Unsecure local app'):item.native?accountMessage('dpNativeApp','Native app'):accountMessage('dpWebsite','Website')} · {item.status}</span></span>
      <ChevronRight className="xc-permission-chevron" size={20}/>
    </button>)}
    <ListPages state={page} label={accountMessage('dpRegisteredApps','Registered apps')}/>
    {apps?.length===0&&<p className="xc-empty">{accountMessage('dpNoApps','You haven’t registered any apps yet.')}</p>}
    {!apps&&!notice&&<Skeleton card={false} label={accountMessage('dpLoadingApps','Loading registered apps')}/>}
    {notice&&<p role="alert">{notice}</p>}
    <button type="button" className="xc-button xc-secondary xc-self-start" onClick={back}>{accountMessage('dpBackToApps','Back to Apps')}</button>
  </div>;

  const existing=selection==='create'?null:selection;
  const restrictedEmail=existing?.status==='active'&&existing.verified&&appEmailRestrictions.some(([key])=>requirements[key]);
  if(existing&&showConfiguration)return <AppConfiguration key={existing.id} id={existing.id} back={()=>{
    setShowConfiguration(false);
    void load().then(items=>{const app=items.find(item=>item.id===existing.id);if(app)edit(app);}).catch(error=>setNotice(localizedProblem(error.message)));
  }}/>;
  return <div key={existing?.id??'create-app'} className="xc-stack">
    <button type="button" className="xc-button xc-secondary xc-self-start" onClick={()=>{history.replaceState(history.state,'','/developer');edit(null);}} disabled={busy}><ArrowLeft size={16}/> {accountMessage('dpRegisteredApps','Registered apps')}</button>
    {existing?.status==='active'&&<a className="xc-button xc-secondary xc-self-start" href={'/developer/storage/'+existing.id}><Database size={17}/> {existing.verified?accountMessage('dpManageStorage','Manage app storage'):accountMessage('dpManageSharing','Manage sharing requests')}</a>}
    {existing&&<button type="button" className="xc-button xc-secondary xc-self-start" onClick={()=>setShowConfiguration(true)}><Braces size={17}/> {accountMessage('dpAppConfiguration','App configuration')}</button>}
    {existing?.status==='active'&&<SandboxAppEvents key={existing.id} id={existing.id}/>}
    {existing?.status==='active'&&existing.verified&&<PeerSettings key={existing.id} registration={existing.id}/>}
    <div><h2>{existing?.name??accountMessage('dpRegisterApp','Register an app')}</h2><TrustBadges kind="app" verified={existing?.verified}/></div>
    <form className="xc-stack" onSubmit={event=>{event.preventDefault();save();}}>
      <div className="xc-profile-head xc-portal-profile">
        <span className="xc-symbol xc-lavender">{draft.icon?<img alt="" src={'data:image/png;base64,'+draft.icon}/>:<Grid2X2 size={22}/>}</span>
        <label className="xc-button xc-secondary"><ImagePlus size={16}/> {accountMessage('dpChooseIcon','Choose app icon')}
          <input className="xc-sr" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={event=>{const image=event.target.files?.[0];if(image)work(async()=>{const icon=await readAppIcon(image);setDraft(current=>({...current,icon}));});}}/>
        </label>
        {draft.icon&&<button className="xc-button xc-secondary" type="button" onClick={()=>setDraft({...draft,icon:null})}>{accountMessage('dpRemoveIcon','Remove icon')}</button>}
      </div>
      <div className="xc-form-grid">
        <label>{accountMessage('dpAppName','App name')}<input required value={draft.name} maxLength={80} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
        <label>{accountMessage('dpRepository','GitHub repository')}<input type="url" value={draft.repository} placeholder="https://github.com/owner/project"
          onChange={event=>setDraft({...draft,repository:event.target.value})}/></label>
      </div>
      <label>{accountMessage('lvDescription','Description')}<textarea aria-label={accountMessage('lvDescription','Description')} value={draft.description} maxLength={500} rows={3}
        onChange={event=>setDraft({...draft,description:event.target.value})}/></label>
      {!existing&&<label>{accountMessage('dpAppType','App type')}<select value={draft.local?'local':draft.native?'native':'web'} onChange={event=>setDraft({...draft,native:event.target.value==='native',local:event.target.value==='local',callbacks:['']})}>
        <option value="web">{accountMessage('dpWebBackend','Website backend')}</option><option value="native">{accountMessage('dpNativeHttps','Native app with a verified HTTPS link')}</option><option value="local">{accountMessage('dpLocalHosted','Local or custom hosted without DNS')}</option></select></label>}
      <fieldset className="xc-callbacks">
        <legend>{accountMessage('dpCallbacks','Callback addresses')}</legend>
        <p>{draft.local?accountMessage('dpLoopbackHelp','Unsecure app. Use a loopback callback such as http://127.0.0.1:8080/callback. Remote installations can use device sign-in.'):accountMessage('dpExactHttps','Use exact HTTPS paths on one verified origin.')}</p>
        {draft.callbacks.map((callback,index)=><div className="xc-callback-row" key={index}>
          <label>{accountMessage('dpCallbackNumber','Callback {number}').replace('{number}',String(index+1))}<input type="url" required maxLength={512} value={callback}
            placeholder="https://your-app.example/callback"
            onChange={event=>setDraft({...draft,callbacks:draft.callbacks.map((value,i)=>i===index?event.target.value:value)})}/></label>
          {draft.callbacks.length>1&&<button type="button" className="xc-button xc-secondary" aria-label={accountMessage('dpRemoveCallback','Remove callback {number}').replace('{number}',String(index+1))}
            onClick={()=>setDraft({...draft,callbacks:draft.callbacks.filter((_,i)=>i!==index)})}><X size={17}/></button>}
        </div>)}
        {draft.callbacks.length<8&&<button type="button" className="xc-button xc-secondary" onClick={()=>setDraft({...draft,callbacks:[...draft.callbacks,'']})}>
          <Plus size={17}/> {accountMessage('dpAddCallback','Add callback address')}</button>}
      </fieldset>
      <button className="xc-button xc-primary xc-self-start" disabled={busy}>{existing?accountMessage('dpSaveProfile','Save app profile'):accountMessage('dpRegisterSubmit','Register app')}</button>
    </form>
    {existing&&<form onSubmit={event=>{
      event.preventDefault();work(async()=>{
        const result=await developerApi('apps/'+existing.id+'/permissions',requirements,'PUT');
        setSelection({...existing,requirements:result.requirements});setRequirements(permissionDraft(result.requirements));
        await load();setNotice(accountMessage('dpPermissionsSaved','App permissions saved.'));
      });
    }}>
      <fieldset className="xc-callbacks xc-claim-settings">
        <legend>{accountMessage('permissions','Permissions')}</legend>
        <p>{accountMessage('dpPermissionsHelp','Require only the profile information this app needs to work. The app must request these scopes during sign-in.')}</p>
        <label><input type="checkbox" checked={requirements.email||!!restrictedEmail} disabled={restrictedEmail} aria-describedby="require-email-help"
          onChange={event=>setRequirements({...requirements,email:event.target.checked})}/> {accountMessage('dpRequireEmail','Require users to share an email address')}</label>
        <p id="require-email-help">{restrictedEmail?accountMessage('dpEmailRestricted','Your eligibility restrictions already require email sharing.'):accountMessage('dpEmailOptional','Leave off to let users continue without sharing an email address.')}</p>
        <label><input type="checkbox" checked={requirements.age_range} onChange={event=>setRequirements({...requirements,age_range:event.target.checked})}/> {accountMessage('dpRequireAge','Require age range')}</label>
        {existing.status==='active'&&existing.verified&&<fieldset className="xc-callbacks">
          <legend>{accountMessage('dpEligibility','Email address eligibility')}</legend>
          <p>{accountMessage('dpEligibilityHelp','Enabling any restriction makes email sharing required. Users see these requirements when authorizing the app.')}</p>
          {appEmailRestrictions.map(([key,label])=><label key={key}><input type="checkbox" checked={!!requirements[key]} onChange={event=>setRequirements({...requirements,[key]:event.target.checked})}/> {label}</label>)}
        </fieldset>}
        <button className="xc-button xc-secondary" disabled={busy||(['email','age_range',...appEmailRestrictions.map(([key])=>key)] as const).every(key=>!!requirements[key]===!!existing.requirements?.[key])}>{accountMessage('dpSavePermissions','Save permissions')}</button>
      </fieldset>
    </form>}
    {existing?.status==='pending'&&<div className="xc-info"><strong>{existing.callbackApproved?accountMessage('dpCallbackApproved','An administrator approved your callback URLs'):existing.local?accountMessage('dpActivateLocal','Activate unsecure app'):accountMessage('dpVerifyDomain','Verify your callback domain')}</strong>
      {existing.callbackApproved&&<p>{accountMessage('dpCanActivate','You can now activate this app and get its sign-in credentials.')}</p>}
      {!existing.local&&!existing.callbackApproved&&<><div className="xc-code-row"><code>{'_xcenter-id.'+new URL(existing.callback).hostname}</code><CopyButton value={'_xcenter-id.'+new URL(existing.callback).hostname} label={accountMessage('dpCopyDnsName','Copy DNS record name')}/></div><div className="xc-code-row"><code>{'xcenter-id='+existing.id}</code><CopyButton value={'xcenter-id='+existing.id} label={accountMessage('dpCopyDnsCode','Copy DNS verification code')}/></div></>}
      <button className="xc-button xc-secondary" disabled={busy} onClick={()=>work(async()=>{
        if((existing.local||existing.callbackApproved)&&!(await api('session/access')).confirmed)await confirmIdentity();
        const result=await developerApi('apps/'+existing.id+'/verify',{});
        setSecret(result);
        setSelection({...existing,status:'active',client:result.clientId});await load();setNotice(accountMessage('dpActivated','App activated.'));
      })}>{existing.callbackApproved?(existing.native?accountMessage('dpGetClientId','Get client ID'):accountMessage('dpGetClientSecret','Get client ID and secret')):existing.local?accountMessage('dpActivateLocalReg','Activate local registration'):accountMessage('dpVerifyActivate','Verify domain and activate')}</button>
    </div>}
    {secret&&<div className="xc-info" role="status"><strong>{accountMessage('dpSaveCredentials','Save the credentials securely')}</strong><div className="xc-code-row"><code>{secret.clientId}</code><CopyButton value={secret.clientId} label={accountMessage('dpCopyClientId','Copy client ID')}/></div>
      {secret.clientSecret&&<div className="xc-code-row"><code>{secret.clientSecret}</code><CopyButton value={secret.clientSecret} label={accountMessage('dpCopyClientSecret','Copy client secret')}/></div>}<button className="xc-button xc-secondary" onClick={()=>setSecret(null)}>{accountMessage('dpHideCredentials','Hide credentials')}</button></div>}
    {existing&&existing.status!=='revoked'&&<DeveloperAppAccess key={existing.id} id={existing.id}/>}
    {existing&&existing.status!=='revoked'&&<div className="xc-stack">
      {existing.client&&<div className="xc-code-row"><small>{accountMessage('dpClientId','Client ID')} <code>{existing.client}</code></small><CopyButton value={existing.client} label={accountMessage('dpCopyClientId','Copy client ID')}/></div>}
      {existing.status==='active'&&existing.client&&!existing.native&&<div className="xc-actions">
        {(['rotate','revoke'] as const).map(action=><button type="button" key={action} className="xc-button xc-secondary" disabled={busy}
          onClick={async()=>{if(!await confirmAction(accountMessage('dpChangeSecretTitle','Change OAuth client secret?'),action==='rotate'?accountMessage('dpGenerateSecret','Generate new secret'):accountMessage('dpRevokeSecret','Revoke secret'),accountMessage('dpSecretStops','The current secret will stop working immediately.')))return;
            work(async()=>{
              if(!(await api('session/access')).confirmed)await confirmIdentity();
              const credential=await developerApi('apps/'+existing.id+'/client-secret',{action});
              setSecret(action==='rotate'?credential:null);
              setNotice(action==='rotate'?accountMessage('dpSecretCreated','New secret created. Copy it before leaving.'):accountMessage('dpSecretRevoked','Client secret revoked.'));
            });
          }}>{action==='rotate'?accountMessage('dpGenerateClientSecret','Generate new client secret'):accountMessage('dpRevokeClientSecret','Revoke client secret')}</button>)}
      </div>}

      {deleteConfirm?<><p>{accountMessage('dpDeleteConfirm','Delete {name}? This ends X-Center ID sign-in and API access for this registration. Stored records are retained.').replace('{name}',existing.name)}</p>
        <div className="xc-actions"><button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>work(async()=>{
          await developerApi('apps/'+existing.id+'/revoke',{});
          setApps(current=>current?.filter(app=>app.id!==existing.id)??null);
          edit(null);setNotice(accountMessage('dpDeleted','App deleted.'));
        })}><Trash2 size={17}/> {accountMessage('dpConfirmDelete','Confirm app deletion')}</button>
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setDeleteConfirm(false)}>{accountMessage('cancel','Cancel')}</button></div></>:
        <button type="button" className="xc-button xc-secondary xc-self-start" disabled={busy} onClick={()=>setDeleteConfirm(true)}><Trash2 size={17}/> {accountMessage('dpDeleteApp','Delete app')}</button>}
    </div>}
    {notice&&<p role="status">{notice}</p>}
  </div>;
}
