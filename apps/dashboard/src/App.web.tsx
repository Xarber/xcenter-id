import SignInGroups from './SignInGroups.web';
import {identityDomain} from './service-domains.ts';
import TrackedItems from './TrackedItems';
import AccountNotifications from './AccountNotifications';
import {notificationPath} from './account-alerts';
import {flush} from './pending-uploads';
import {syncMailboxDrafts} from './pending-mail';
import {flushReminders} from './pending-reminders';
import {journalFor} from './pending-directory';
import {flushEdits} from './pending-edits';
import {offlineEditsSynced} from './offline-edit-events';
import {markStaleCopies,refreshStaleCopies,watchChangedCopies} from './offline-copy-refresh';
import DirectoryPage,{webDirectoryColors} from './DirectoryPage';
import {MapPin as ItemPin,CalendarDays,ContactRound} from 'lucide-react';
import {startDirectoryRefresh,scheduleOfflineExpiry} from './offline-file-index';
import {webUploadStore,offlineSessionExpiry,offlineVaultOwner} from './offline-music.web';
import WebBuildRevision,{WebUpdateNotice} from './WebBuildRevision';
import {clearOfflineTracks} from './offline-music.web';
import OfflineDownloadsHome,{OfflineVaultSettings} from './OfflineDownloadsHome.web';
import {selectOfflineVaultOwner} from './offline-music.web';
import DavSettings from './DavSettings.web';
import {primaryTabFor} from './native-navigation';
import {FileViewMemory} from './file-view-memory';
import DesktopEnrollment from './DesktopEnrollment.web';
import {desktopAddPasskey} from './desktop-approval.web';
import ContainerPreferences from './ContainerPreferences.web';
import Skeleton,{AuthorizationSkeleton,skeletonKind} from './Skeleton.web';
import {interactionReturn,isAuthorization,nativeReturn} from './authorization-route';
import {nativeSessionCancellation} from './native-callback';
import {
  dashboardRoute,cachedDashboardRoute,sameNestedRoute,routeKey,
  addAccountHref,cancelAddAccount,
  WebTabMemory,webTabIds,type WebTabId
} from './web-navigation';
import AppBackups from './AppBackups.web';
import AccountActivity from './AccountActivity.web';
import FinderApproval from './FinderApproval.web';
import PasskeyCleanup from './PasskeyCleanup.web';
import {removeFolderPasskeys} from './SecureFolderDialog.web';
import {signalAcceptedLoginCredentials} from './passkey-signals';
// Only reconcile the login credential user handle after successful passkey
// authentication. Folder credentials have their own independent user handles.
async function reconcileLoginPasskeys(authenticatedId:string){
  if(!window.PublicKeyCredential?.signalAllAcceptedCredentials)return;
  try{
    const {account}=await api('me');
    await signalAcceptedLoginCredentials(PublicKeyCredential,location.hostname,account,authenticatedId);
  }catch{/* Password manager support is optional; sign-in has already succeeded. */}
}

import {developerModeKey,useDeveloperPanel} from './developer-panel';
import SignInQr, {isDesktopDashboard,type SignInApp} from './SignInQr.web';
import AccountSwitcher, {SidebarAccounts,type BrowserAccount} from './AccountSwitcher.web';
import {confirmIdentity} from './Reauthenticate.web';
import ReleaseNotes, {DeveloperRelease, FullRelease, ReleaseArchive} from './ReleaseNotes.web';
import {currentRelease,onboardingKey,releaseAnnouncement,releaseByVersion,releaseId,releaseBaselineKey,releaseBaselineSnapshot,savedReleaseBaseline,seenReleaseKey} from './release-info';
import TrustBadges from './TrustBadges.web';
import {introduction} from './introduction';
import screenshots from '../public/assets/onboarding/manifest.json';
import MailClients from './MailClients.web';
import ApplicationStorage from './ApplicationStorage.web';

import EncryptionDocumentation from './EncryptionDocumentation.web';
import SdkReference from './SdkReference.web';
import PreferenceControls from './PreferenceControls.web';
import {parsePreferences,preferencesKey,type Preferences} from './preferences';
import {setAccountLanguage,formatAccountMessage,localizedProblem} from './account-locale';
import Reauthenticate from './Reauthenticate.web';
import { SupportPage } from './Support.web';
import FriendsPage from './FriendsPage.web';
import { accountMessage } from './account-locale';
import { accountGreeting, accountShortcuts, accountStatus } from './account-overview';
import { browserSupportsWebAuthnAutofill, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import {
  Menu, ArrowDownRight, ArrowLeft, ArrowRight, ChevronRight, CircleHelp, Code2, Fingerprint, FolderOpen, LoaderCircle,
  Grid2X2, Home, Smartphone, HardDrive, IdCard, KeyRound, Laptop, LockKeyhole, LogOut, Mail, MapPin, QrCode, Settings, ShieldCheck, UserRound, X,
} from 'lucide-react';
import { Activity,Fragment,useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {WebAudioContext,createWebAudioSession,useWebAudioState} from './web-audio-context.web';
import DeveloperPortal from './DeveloperPortal.web';
import MailPage from './MailPage.web';
import { AdminPage, ConnectedApps, DevicesPage, FilesPage } from './AccountSections.web';
import PermissionsPage from './PermissionsPage.web';
import ProfilePage from './ProfilePage.web';
import { api, AccountApiError, previewDashboardReads, webOffline, setServiceUnavailable, type Account } from './web-account';
import { sample } from './sample';
import './account-web.css';

const sections = [
  ['dashboard','Overview',Grid2X2],['profile','Profile',UserRound],['devices','Devices',Smartphone],
  ['security','Sign-in & security',KeyRound],['apps','Apps',LayersIcon],['permissions','Permissions',ShieldCheck],
  ['storage','Data usage',HardDrive],['files','Files',FolderOpen],['friends','Friends',UserRound],['items','Tracked items',ItemPin],['calendar','Calendar',CalendarDays],['contacts','Contacts',ContactRound],['mail','Mail',Mail],['settings','Settings',Settings],
] as const;
function LayersIcon(props:{size?:number}){return <Grid2X2 {...props}/>;}
const titles:Record<string,[string,string]> = {
  get 'mail-clients'():[string,string]{return [accountMessage('shInternetAccounts','Internet Accounts'),accountMessage('shInternetSummary','Manage app passwords for mail, calendars and contacts.')];},
  get support():[string,string]{return [accountMessage('shSupport','Support'),accountMessage('shSupportSummary','Send feedback or get help with your X-Center ID.')];},
  get profile():[string,string]{return [accountMessage('profileShortcut','Your profile'),accountMessage('shProfileSummary','Manage the personal details associated with your X-Center ID.')];},
  get devices():[string,string]{return [accountMessage('shDevicesTitle','Your devices'),accountMessage('shDevicesSummary','Review where you are signed in.')];},
  get security():[string,string]{return [accountMessage('security','Sign-in & security'),accountMessage('shSecuritySummary','Manage the passkeys that protect your account.')];},
  get apps():[string,string]{return [accountMessage('apps','Apps'),accountMessage('shAppsSummary','Find the apps and integrations available with X-Center ID.')];},
  get permissions():[string,string]{return [accountMessage('permissions','Permissions'),accountMessage('shPermissionsSummary','Choose what your apps can access.')];},
  get storage():[string,string]{return [accountMessage('storage','Data usage'),accountMessage('shStorageSummary','Review storage used by your account files.')];},
  get items():[string,string]{return [accountMessage('trackedItems','Tracked items'),accountMessage('itemsSummary','Find your items and manage sharing and alerts.')];},
  get calendar():[string,string]{return [accountMessage('calendar','Calendar'),accountMessage('shCalendarSummary','Events and reminders')];},get contacts():[string,string]{return [accountMessage('contacts','Contacts'),accountMessage('shContactsSummary','Your address book')];},
  get friends():[string,string]{return [accountMessage('friends','Friends'),accountMessage('friendsSummary','Manage invitations and shared files.')];},
  get files():[string,string]{return [accountMessage('shFilesTitle','File browser'),accountMessage('shFilesSummary','Upload, download and manage files stored in your account.')];},
  get mail():[string,string]{return [accountMessage('mail','Mail'),accountMessage('shMailSummary','Manage your X-Center mailbox.')];},
  get settings():[string,string]{return [accountMessage('settings','Settings'),accountMessage('shSettingsSummary','Manage your X-Center ID experience.')];},
  get developer():[string,string]{return ['Developer apps','Register and verify apps that use X-Center ID.'];},
  get admin():[string,string]{return [accountMessage('shAdmin','Administration'),'Manage X-Center ID account entitlements.'];},
};


function Logo({href='/dashboard'}:{href?:string}){
  return <a href={href} className="xc-brand" aria-label="X-Center ID"><img src="/assets/branding/xcenter-id-icon.svg" alt=""/><span>X-Center <b>ID</b></span></a>;
}

function ScreenshotGallery({close}:{close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [selected,setSelected]=useState(screenshots.screenshots[0]);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const asset='/assets/onboarding/'+selected.file;
  return <dialog ref={dialog} className="xc-intro xc-tour" aria-labelledby="screenshot-heading" onCancel={event=>{event.preventDefault();close();}}>
    <h2 id="screenshot-heading">{accountMessage('uiScreenshots',"Screenshots")}</h2>
    <p>{accountMessage('uiWebCapturesFrom',"Web captures from")} {screenshots.version} {accountMessage('uiWithSampleData',"with sample data.")}</p>
    <div className="xc-stack"><label>{accountMessage('uiScreenAndDevice',"Screen and device")} <select value={selected.file} onChange={event=>{
      const shot=screenshots.screenshots.find(item=>item.file===event.target.value);
      if(shot)setSelected(shot);
    }}>
      {screenshots.screenshots.map(shot=><option key={shot.file} value={shot.file}>{shot.feature} · {shot.deviceClass}</option>)}
    </select></label>
    <picture className="xc-tour-screenshot"><img src={asset} alt={formatAccountMessage('uiWebScreenshot',{name:selected.feature})}/></picture>
    <div className="xc-actions"><a href={asset} download={selected.file}>{accountMessage('uiDownloadScreenshot',"Download screenshot")}</a>
      <button className="xc-button xc-secondary" onClick={close}>{accountMessage('naDone',"Done")}</button></div></div>
  </dialog>;
}

function Intro({close}:{close:()=>void}){
  const [step,setStep]=useState(0);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const page=introduction[step];
  const Icon=[UserRound,Grid2X2,ShieldCheck,Code2][step];
  return <dialog className="xc-intro xc-tour" ref={dialog} aria-labelledby="intro-title" onCancel={event=>{event.preventDefault();close();}}>
    <img className="xc-intro-logo" src="/assets/branding/xcenter-id-icon.svg" alt="X-Center ID"/>
    <div className="xc-stack xc-tour-step" key={step}><span className="xc-symbol xc-sky"><Icon size={24}/></span>
      <small aria-live="polite">{accountMessage('inStep','Step {current} of {total}').replace('{current}',String(step+1)).replace('{total}',String(introduction.length))}</small><h2 id="intro-title">{page.title}</h2><p>{page.description}</p></div>
    <picture className="xc-tour-screenshot">
      <source media="(max-width: 640px)" srcSet={'/assets/onboarding/mobile-'+page.feature+'.png'}/>
      <img src={'/assets/onboarding/desktop-'+page.feature+'.png'} alt={accountMessage('inScreenshotAlt','{title} shown with sample data').replace('{title}',page.title)}/>
    </picture>
    <div className="xc-tour-progress" aria-hidden="true">{introduction.map((entry,index)=><span key={entry.title} data-active={index<=step}/>)}</div>
    <div className="xc-actions"><button className="xc-button xc-secondary" onClick={close}>{accountMessage('inSkip','Skip')}</button>{step>0&&<button className="xc-button xc-secondary" onClick={()=>setStep(step-1)}>{accountMessage('shBack','Back')}</button>}
      <button className="xc-button xc-primary" onClick={()=>step===introduction.length-1?close():setStep(step+1)}>{step===introduction.length-1?accountMessage('inOpenApp','Open app'):accountMessage('shContinue','Continue')} <ArrowRight size={16}/></button></div>
  </dialog>;
}

type SignInAction='signup'|'passkey'|'username-passkey'|'username'|'code';

function SignInArt(){
  return (
      <div className="xc-auth-visual xc-auth-desktop-art" aria-hidden="true">
        <div className="xc-orbit-space"><div className="xc-constellation" aria-hidden="true">
          <div className="xc-orbit xc-orbit-inner"/><div className="xc-orbit xc-orbit-outer"/>
          <div className="xc-auth-mark"><img src="/assets/branding/xcenter-id-icon.svg" alt=""/></div>
          <div className="xc-orbit-track">
            <div className="xc-service xc-service-mail"><Mail/></div>
            <div className="xc-service xc-service-files"><FolderOpen/></div>
            <div className="xc-service xc-service-places"><MapPin/></div>
            <div className="xc-service xc-service-apps"><Grid2X2/></div>
            <div className="xc-service xc-service-device"><Laptop/></div>
            <div className="xc-service xc-service-lock"><LockKeyhole/></div>
          </div>
        </div></div>
        <div className="xc-auth-caption"><p>{accountMessage('shTagline','One account for X-Center')}</p><span>{accountMessage('shTaglineDetail','Profile, devices, and apps in one place.')}</span></div>
      </div>
  );
}

// This page belongs to the provider web origin. Keep the system's credential
// prompt and return URL intact, including for previously installed binaries.
function SignInFrame({mobile,children}:{mobile:boolean;children:ReactNode}){
  if(mobile)return <div className="xc-auth-night">
    <main className="xc-mobile-signin">
      <SignInArt/>
      <section className="xc-card xc-auth-card">{children}</section>
    </main>
  </div>;
  return <div className="xc-auth-night">
    <div className="xc-auth">
      <header><Logo href="/"/><a href="/docs/sdk" className="xc-text-link">{accountMessage('shDevDocs','Developer documentation')} <ArrowDownRight size={15}/></a></header>
      <div className="xc-auth-grid xc-auth-night-grid">
        <SignInArt/>
        <div className="xc-card xc-auth-card">{children}</div>
      </div>
    </div>
  </div>;
}

function SignIn({signup,pending,notice,authenticate,beginUsername,submitCode,checkIncoming,create,onAutofill,continuation,adding,previousAccounts,onError,onCancel}:{
  signup:boolean;pending:SignInAction|null;notice:string;authenticate:(username?:string)=>void;
  beginUsername:(username:string,method?:'code'|'incoming')=>Promise<{method:string;ticket?:string;canEmail?:boolean;canIncoming?:boolean;canPasskey?:boolean;emailLocked?:boolean;expires?:number;mailto?:string}|undefined>;
  submitCode:(ticket:string,code:string)=>void;checkIncoming:(ticket:string,signal:AbortSignal)=>Promise<boolean>;create:(username:string)=>void;onAutofill:()=>void;continuation:string|null;adding:boolean;previousAccounts:BrowserAccount[];onError:(message:string)=>void;onCancel:()=>void;
}){
  const [username,setUsername]=useState(new URLSearchParams(window.location.search).get('username')??'');
  const [ticket,setTicket]=useState('');
  const [code,setCode]=useState('');
  const [offerPasskey,setOfferPasskey]=useState(false);
  const [canPasskey,setCanPasskey]=useState(true);
  const [offerEmail,setOfferEmail]=useState(false);
  const [offerIncoming,setOfferIncoming]=useState(false);
  const [emailLocked,setEmailLocked]=useState(false);
  const [incoming,setIncoming]=useState<{ticket:string;mailto:string;expires:number}|null>(null);
  const [expires,setExpires]=useState(0);
  const [expired,setExpired]=useState(false);
  useEffect(()=>{setExpired(false);if(!expires)return;const timer=setTimeout(()=>setExpired(true),Math.max(0,expires-Date.now()));return ()=>clearTimeout(timer);},[expires]);
  const pollIncoming=useEffectEvent(checkIncoming);
  const reportPoll=useEffectEvent(onError);
  useEffect(()=>{
    if(!incoming||expired)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function check(){
      if(controller.signal.aborted||!incoming)return;
      try{
        if(await pollIncoming(incoming.ticket,controller.signal))return;
      }catch(error){
        if(!controller.signal.aborted)reportPoll(error instanceof Error?localizedProblem(error.message):localizedProblem('Could not check sign-in.'));
        if(!(error instanceof TypeError))return;
      }
      if(!controller.signal.aborted)timer=setTimeout(check,4000);
    }
    timer=setTimeout(check,1000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[incoming,expired]);
  function resetEmail(){
    setTicket('');setCode('');setIncoming(null);setExpires(0);onError('');
  }
  function returnToUsername(){resetEmail();setOfferPasskey(false);setOfferEmail(false);setOfferIncoming(false);setEmailLocked(false);}
  async function requestEmail(method:'code'|'incoming'){
    autofill.current?.abort();
    const result=await beginUsername(username,method);
    if(!result?.ticket)return;
    setTicket(result.ticket);setCode('');setExpires(result.expires??0);
    if(method==='incoming'&&result.mailto&&result.expires)setIncoming({ticket:result.ticket,mailto:result.mailto,expires:result.expires});
  }
  const [browserSignIn,setBrowserSignIn]=useState<{username?:string;signup?:boolean}|null>(null);
  const browserPasskeys=isDesktopDashboard&&(!continuation||continuation.startsWith('/files'));
  function usePasskey(value?:string){
    autofill.current?.abort();
    if(browserPasskeys)setBrowserSignIn({username:value});
    else authenticate(value);
  }
  const [qr,setQr]=useState(new URLSearchParams(window.location.search).get('qr')==='1');
  const [app,setApp]=useState<SignInApp|null>(null);
  const appPath=continuation?.startsWith('/interaction/')?continuation:null;
  const nativeCancel=nativeSessionCancellation(continuation);
  useEffect(()=>{
    if(!appPath)return;
    const request=new AbortController();
    void fetch(appPath+'?qr=info',{cache:'no-store',signal:request.signal}).then(async response=>{
      if(response.ok)setApp(await response.json());
    }).catch(()=>{});
    return ()=>request.abort();
  },[appPath]);
  const canUseQr=!continuation||continuation.startsWith('/native-session?')||!!app?.canApproveRemotely;
  const busy=pending!==null;
  const query=new URLSearchParams();
  if(continuation)query.set('continue',continuation);
  if(adding){query.set('addAccount','1');const returnTo=new URLSearchParams(location.search).get('returnTo');if(returnTo)query.set('returnTo',returnTo);}
  const suffix=query.size?'?'+query:'';
  const choose=previousAccounts.length>0&&!adding&&!signup&&(!continuation||!!appPath);
  const autofill=useRef<AbortController|null>(null);
  const completedAutofill=useEffectEvent(onAutofill);
  const passkeyOnly=!!nativeCancel&&!signup&&!qr&&new URLSearchParams(location.search).get('passkey')==='1';
  const autofillAvailable=!passkeyOnly&&!isDesktopDashboard&&!signup&&!choose&&!qr&&!ticket&&!busy&&!offerPasskey;
  useEffect(()=>{
    if(!autofillAvailable||!window.PublicKeyCredential?.parseRequestOptionsFromJSON)return;
    const request=new AbortController();
    autofill.current=request;
    let pickedCredential=false;
    async function discover(){
      if(!await browserSupportsWebAuthnAutofill()||request.signal.aborted)return;
      const options=await api('login/options',{addAccount:adding,autofill:true},'POST',request.signal);
      if(request.signal.aborted)return;
      const publicKey=PublicKeyCredential.parseRequestOptionsFromJSON({...options,allowCredentials:[]});
      const credential=await navigator.credentials.get({publicKey,mediation:'conditional',signal:request.signal});
      if(!credential||request.signal.aborted)return;
      pickedCredential=true;
      try{
        await api('login/finish',{response:(credential as PublicKeyCredential).toJSON(),addAccount:adding,autofill:true});
      }catch(error){
        if(error instanceof AccountApiError&&error.body?.code==='credential_removed')await removeFolderPasskeys([credential.id]);
        throw error;
      }
      await reconcileLoginPasskeys(credential.id);
      completedAutofill();
    }
    void discover().catch(error=>{
      if(pickedCredential&&!request.signal.aborted)onError(error instanceof Error?localizedProblem(error.message):localizedProblem('Could not use this passkey.'));
    });
    return ()=>{request.abort();if(autofill.current===request)autofill.current=null;};
  },[adding,autofillAvailable,onError]);
  if(passkeyOnly){
    const who=/^[a-zA-Z0-9._-]{3,24}$/.test(username)?username:undefined;
    return <SignInFrame mobile>
      <h1>{accountMessage('shSignInTitle','Sign in to X-Center ID')}</h1>
      {who&&<strong>@{who}</strong>}
      <p>{accountMessage('pkHelp','Use a device passkey or physical security key to sign in.')}</p>
      <button type="button" className="xc-button xc-primary xc-full" disabled={busy} onClick={()=>usePasskey(who)}>
        <Fingerprint size={19}/>{busy?accountMessage('shWaitingPasskey','Waiting for your passkey…'):accountMessage('shPasskeySignIn','Sign in with a passkey')}
      </button>
      {notice&&<p role="alert" className="xc-notice">{notice}</p>}
      {!busy&&<a href={nativeCancel} className="xc-button xc-full xc-native-cancel">{accountMessage('uiBackToSignIn','Back to sign-in')}</a>}
    </SignInFrame>;
  }
  return <SignInFrame mobile={!!nativeCancel}>
        {app&&<div className="xc-auth-app">
          <span className="xc-symbol xc-lavender">{app.icon?<img src={app.icon} alt=""/>:<Grid2X2 size={18}/>}</span>
          <span>{accountMessage('shSigningInto','Signing into')} <strong>{app.name}</strong></span>
        </div>}
        {!nativeCancel&&<div className="xc-auth-icon-row"><span className="xc-symbol xc-lavender">{signup?<IdCard size={24}/>:<Fingerprint size={24}/>}</span>
          {adding&&<button type="button" className="xc-auth-back-account" aria-label={accountMessage('shCancelAdd','Cancel adding account')} title={accountMessage('shReturnActive','Return to active account')} disabled={busy} onClick={()=>{autofill.current?.abort();onCancel();}}><ArrowLeft size={18}/><span className="xc-avatar">{previousAccounts.find(entry=>entry.current)?.hasPicture?<img alt="" src={'/account/switcher/avatar/'+previousAccounts.find(entry=>entry.current)?.slot}/>:<UserRound size={17}/>}</span></button>}
        </div>}
        {browserSignIn?<SignInQr key="browser" continuation={continuation} browser={browserSignIn} back={()=>setBrowserSignIn(null)}/>:qr&&canUseQr&&!signup?<SignInQr key="qr" continuation={continuation} back={()=>setQr(false)}/>:<>
        {choose?<><h1>{accountMessage('shSelectAccount','Select an account')}</h1><AccountSwitcher entries={previousAccounts} add={previousAccounts.length<3?'/signin?'+new URLSearchParams({...Object.fromEntries(query),addAccount:'1'}):undefined} destination={continuation??undefined} onError={onError}/></>:<>
        <h1>{signup?accountMessage('shCreateTitle','Create your X-Center ID'):accountMessage('shSignInTitle','Sign in to X-Center ID')}</h1>
        {(signup||!offerPasskey&&!ticket)&&<p>{signup?accountMessage('shCreateHelp','Choose your username, then save a passkey for it.'):accountMessage('shSignInHelp','Use your username or sign in directly with a passkey.')}</p>}
        {signup ? <form onSubmit={event=>{event.preventDefault();if(browserPasskeys)setBrowserSignIn({username,signup:true});else create(username);}}>
          <label>{accountMessage('shUsername','X-Center username')}<input name="username" autoComplete="username" spellCheck={false} autoCapitalize="none"
            placeholder={nativeCancel?accountMessage('shYourUsername','Your username'):undefined}
            pattern={String.raw`[A-Za-z0-9._\-]{3,24}`} maxLength={24} required value={username} onChange={event=>setUsername(event.target.value)}/></label>
          <button type="submit" className="xc-button xc-primary xc-full" disabled={busy||!username.trim()}>
            <Fingerprint size={19}/>{busy?accountMessage('shWaitingPasskey','Waiting for your passkey…'):
              nativeCancel?accountMessage('uiCreatePasskey','Create passkey'):accountMessage('shCreatePasskey','Choose username and create passkey')}
            {!nativeCancel&&<ArrowRight size={17}/>}
          </button>
        </form> : <>
          {incoming?<div className="xc-stack">
            <h2>{accountMessage('shSendEmailSignIn','Send an email to sign in')}</h2>
            <p>{accountMessage('shIncomingHelp','Open the prepared message and send it from the verified address selected in Sign-in & security. Leave its subject and code unchanged. The request expires in five minutes.')}</p>
            <a className="xc-button xc-primary xc-full" href={incoming.mailto}><Mail size={18}/> {accountMessage('shOpenEmail','Open email')}</a>
            <p role="status">{expired?accountMessage('shRequestExpired','Request expired.'):accountMessage('shWaitingEmail','Waiting for your email… Sign-in will finish automatically.')}</p>
            <button className="xc-button xc-secondary" disabled={busy} onClick={resetEmail}>{accountMessage('shOtherMethod','Choose another method')}</button>
          </div>:ticket?<form onSubmit={event=>{event.preventDefault();if(!busy&&!expired&&code.length===6)submitCode(ticket,code);}}>
            <label htmlFor="signin-code">{accountMessage('shEmailCode','Email sign-in code')}</label>
            <input id="signin-code" name="one-time-code" type="text" inputMode="numeric" autoComplete="one-time-code" spellCheck={false} pattern="[0-9]{6}"
              autoFocus value={code} onChange={event=>{
                const next=event.target.value.replace(/\D/g,'').slice(0,6);
                setCode(next);
                if(!busy&&!expired&&next.length===6&&next!==code)submitCode(ticket,next);
              }} required/>
            <p>{accountMessage('shCodeHelp','Check your selected verified email. The six-digit code expires in five minutes or after three incorrect attempts.')}</p>
            <button className="xc-button xc-primary xc-full" disabled={busy||expired||code.length!==6}>{pending==='code'?accountMessage('shVerifying','Verifying…'):accountMessage('shVerifyCode','Verify code')} <ArrowRight size={17}/></button>
            <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={resetEmail}>{accountMessage('shOtherMethod','Choose another method')}</button>
          </form>:offerPasskey?<div className="xc-stack">
            <h2>{Number(canPasskey)+Number(offerEmail)+Number(offerIncoming)>1?accountMessage('shChooseHow','Choose how to sign in'):accountMessage('shSignIn','Sign in')}</h2><p>@{username}</p>
            {emailLocked&&<p role="alert">{accountMessage('shEmailLocked','Email sign-in is locked. Use your passkey to unlock the account, or contact support.')}</p>}
            {canPasskey&&<button className="xc-button xc-primary xc-full" disabled={busy} onClick={()=>usePasskey(username)}><Fingerprint size={18}/> {pending==='username-passkey'?accountMessage('shWaitingPasskey','Waiting for your passkey…'):accountMessage('shUsePasskey','Use passkey')}</button>}
            {offerEmail&&<button className="xc-button xc-secondary xc-full" disabled={busy} onClick={()=>void requestEmail('code')}>{accountMessage('shEmailMeCode','Email me a verification code')}</button>}
            {offerIncoming&&<button className="xc-button xc-secondary xc-full" disabled={busy} onClick={()=>void requestEmail('incoming')}>{accountMessage('shSendEmailSignIn','Send an email to sign in')}</button>}
          </div>:<form onSubmit={event=>{
            event.preventDefault();autofill.current?.abort();
            void beginUsername(username).then(result=>{
              if(result?.ticket)setTicket(result.ticket);
              else if(result?.method==='passkey'){
                const passkey=result.canPasskey!==false,email=!!result.canEmail,incoming=!!result.canIncoming;
                setOfferPasskey(true);setCanPasskey(passkey);setOfferEmail(email);setOfferIncoming(incoming);setEmailLocked(!!result.emailLocked);
                if(Number(passkey)+Number(email)+Number(incoming)===1){
                  if(passkey)usePasskey(username);else void requestEmail(email?'code':'incoming');
                }
              }
            });
          }}>
            <label>{accountMessage('shUsername','X-Center username')}<input autoComplete={isDesktopDashboard?"username":"username webauthn"} name="username" spellCheck={false}
              value={username} onChange={event=>setUsername(event.target.value)} placeholder={accountMessage('shYourUsername','Your username')} required/></label>
            <button className="xc-button xc-primary xc-full" disabled={busy||!username.trim()}>{pending==='username'?accountMessage('shCheckingUsername','Checking username…'):accountMessage('shContinue','Continue')} <ArrowRight size={17}/></button>
          </form>}
          {offerPasskey&&!ticket&&!incoming?<button className="xc-button xc-secondary xc-signin-method-back" disabled={busy} onClick={returnToUsername}><ArrowLeft size={17}/> {accountMessage('shBack','Back')}</button>:null}
          {!offerPasskey&&!ticket&&<><div className="xc-divider"><span>{accountMessage('shOr','or')}</span></div>
          <button type="button" className="xc-button xc-secondary xc-full" disabled={busy} onClick={()=>usePasskey()}>
            <Fingerprint size={19}/>{pending==='passkey'?accountMessage('shWaitingPasskey','Waiting for your passkey…'):accountMessage('shPasskeySignIn','Sign in with a passkey')}
          </button></>}
        </>}
        {expired&&<p role="alert">{accountMessage('shExpiredHelp','This request expired. Choose another sign-in method or request a new code.')}</p>}
        {notice && <p className="xc-notice" role="alert">{notice}</p>}
        {!signup&&(ticket||emailLocked||notice)&&<a href={'mailto:support@'+identityDomain}>{accountMessage('shContactSupport','Contact support')}</a>}
        {(!nativeCancel||!signup)&&(signup||!offerPasskey&&!ticket)&&<div className="xc-auth-footer">{signup?accountMessage('shHaveAccount','Already have an account?'):accountMessage('shNewHere','New to X-Center?')}{' '}
          <a href={(signup?'/signin':'/signup')+suffix}>{signup?accountMessage('shSignIn','Sign in'):accountMessage('shCreateAccount','Create an account')}</a></div>}
        </>}
        {!signup&&!ticket&&!offerPasskey&&canUseQr&&<button className="xc-button xc-secondary xc-full xc-auth-qr-action" type="button" disabled={busy} onClick={()=>{autofill.current?.abort();setQr(true);}}>
          <QrCode size={18}/> {accountMessage('shOtherDevice','Sign in on another device')}
        </button>}
        </>}
        {appPath&&app&&<form method="post" action={appPath+'?cancel=1'} onSubmit={()=>autofill.current?.abort()}>
          <button className="xc-button xc-secondary xc-full" name="action" value="deny" disabled={busy}>
            {accountMessage('cancel','Cancel')}
          </button>
        </form>}
        {nativeCancel&&!busy&&<a href={nativeCancel} className="xc-button xc-secondary xc-full" onClick={()=>autofill.current?.abort()}>{accountMessage('cancel','Cancel')}</a>}
  </SignInFrame>;
}

type NamedPasskey = {id:string;label:string};

function Security({account,update,addPasskey}:{account:Account;update:()=>Promise<void>;addPasskey:()=>Promise<NamedPasskey>}){
  const [editing,setEditing]=useState<NamedPasskey|null>(null);
  const [status,setStatus]=useState('');
  const [confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false);
  async function act(task:()=>Promise<void>){
    setBusy(true);
    setStatus('');
    try { await task(); }
    catch(error) { setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('shActionFailed','Action failed.')); }
    finally { setBusy(false); }
  }
  const [choosingEmail,setChoosingEmail]=useState<'code'|'incoming'|null>(null);
  const [selectedEmail,setSelectedEmail]=useState('');
  function saveEmail(enabled:boolean,address?:string,method:'code'|'incoming'='code'){
    return act(async()=>{
      if(!(await api('session/access')).confirmed)await confirmIdentity();
      await api('security/email-codes',{enabled,address,method});await update();setChoosingEmail(null);setStatus(accountMessage('pkPrefSaved','Sign-in preference saved.'));
    });
  }
  return <section className="xc-card xc-pad">
    <div className="xc-row-head"><span className="xc-symbol xc-mint"><Fingerprint size={22}/></span><div>
      <h2>{accountMessage('pkTitle','Passkeys')}</h2><p>{accountMessage('pkHelp','Use a device passkey or physical security key to sign in.')}</p></div></div>
    {([{method:'code',title:accountMessage('pkEmailCodes','Email sign-in codes'),description:accountMessage('pkEmailCodesHelp','Receive a six-digit code.'),enabled:account.emailCodeEnabled},{method:'incoming',title:accountMessage('pkEmailSend','Send email to sign in'),description:accountMessage('pkEmailSendHelp','Authorize sign-in by sending a prepared message.'),enabled:account.emailIncomingEnabled}] as const).map(option=><label className="xc-list-row" key={option.method}><span className="xc-security-setting-copy"><strong>{option.title}</strong><small>{option.description} {accountMessage('pkOffDefault','Off by default.')}</small></span>
      <input type="checkbox" role="switch" checked={!!option.enabled||choosingEmail===option.method} disabled={busy||!account.emailCodeAddresses?.length} onChange={event=>{
        if(event.currentTarget.checked){
          if(account.emailCodeAddress)void saveEmail(true,account.emailCodeAddress,option.method);
          else{setChoosingEmail(option.method);setSelectedEmail('');}
        }else{setChoosingEmail(null);if(option.enabled)void saveEmail(false,undefined,option.method);}
      }}/></label>)}
    {!account.emailCodeAddresses?.length&&<p>{accountMessage('pkNeedEmail','Add and verify an eligible email address in your profile to enable email sign-in.')}</p>}
    {(account.emailCodeEnabled||account.emailIncomingEnabled)&&!choosingEmail&&<div className="xc-list-row"><div><strong>{accountMessage('pkSignInEmail','Sign-in email')}</strong><p>{account.emailCodeAddress}</p></div><button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>{setChoosingEmail(account.emailCodeEnabled?'code':'incoming');setSelectedEmail(account.emailCodeAddress??'');}}>{accountMessage('pkChange','Change')}</button></div>}
    {choosingEmail&&<form className="xc-stack" onSubmit={event=>{event.preventDefault();void saveEmail(true,selectedEmail,choosingEmail);}}>
      <label>{accountMessage('pkVerifiedEmail','Verified sign-in email')}<select value={selectedEmail} required onChange={event=>setSelectedEmail(event.target.value)}><option value="">{accountMessage('pkChooseEmail','Choose an email')}</option>{account.emailCodeAddresses?.map(address=><option key={address} value={address}>{address}</option>)}</select></label>
      <small>{accountMessage('pkEmailLimits','Both email sign-in methods use this address. Three requests per day and five incorrect attempts before account lock.')}</small>
      <div className="xc-actions"><button className="xc-button xc-primary" disabled={busy||!selectedEmail}>{accountMessage('pkSave','Save')}</button><button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setChoosingEmail(null)}>{accountMessage('cancel','Cancel')}</button></div>
    </form>}
    {account.passkeys.map(key=><div className="xc-list-row" key={key.id}>
      <div className="xc-row-head"><KeyRound size={19}/><strong>{key.label}</strong></div>
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>{setEditing(key);setConfirm('');}}>{accountMessage('pkRename','Rename')}</button>
        {account.passkeys.length>1&&<button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>{
          if(confirm!==key.id){setConfirm(key.id);return;}
          void act(async()=>{const result=await api('passkey/remove',{id:key.id});const signaled=await removeFolderPasskeys(result.removedCredentials??[key.id],result.credentialCleanup);await update();setConfirm('');setEditing(null);setStatus(signaled?accountMessage('pkRevokedSignaled','Passkey revoked. Password manager removal requested.'):accountMessage('pkRevokedManual','Passkey revoked. Remove its saved copy from your password manager if it remains visible.'));});
        }}>{confirm===key.id?accountMessage('pkConfirmRemoval','Confirm removal'):accountMessage('pkRemove','Remove')}</button>}
      </div>
    </div>)}
    {editing?<form className="xc-inline-form" onSubmit={event=>{
      event.preventDefault();
      void act(async()=>{await api('passkey/rename',{id:editing.id,name:editing.label});await update();setEditing(null);setStatus(accountMessage('pkNameSaved','Passkey name saved.'));});
    }}>
      <label>{accountMessage('pkName','Passkey name')}<input required value={editing.label} onChange={event=>setEditing({...editing,label:event.target.value})} maxLength={64}/></label>
      <button className="xc-button xc-primary" disabled={busy}>{accountMessage('pkSaveName','Save name')}</button>
      <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setEditing(null)}>{accountMessage('naDone','Done')}</button>
    </form>:<button type="button" className="xc-button xc-primary" disabled={busy} onClick={()=>void act(async()=>{
      setConfirm('');
      setEditing(await addPasskey());
      setStatus(accountMessage('pkAdded','Passkey added. Review its suggested name.'));
    })}><KeyRound size={16}/> {accountMessage('pkAdd','Add passkey')}</button>}
    {status&&<p role="status">{status}</p>}
  </section>;
}

export default function WebApp(){
  const initialPath=location.pathname==='/offline-downloads'&&!location.search&&!location.hash;
  if(initialPath&&webOffline())history.replaceState(null,'','/dashboard');
  if(initialPath&&!webOffline())return <OfflineDownloadsHome/>;
  return <AccountWebApp/>;
}

function AccountWebApp(){
  const [sidebar,setSidebar]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [offline,setDashboardOffline]=useState(webOffline);
  const [retryOffline,setRetryOffline]=useState(false);
  useEffect(()=>{
    const unavailable=()=>setRetryOffline(true);
    window.addEventListener('xid:offline-unavailable',unavailable);
    return ()=>window.removeEventListener('xid:offline-unavailable',unavailable);
  },[]);
  useEffect(()=>{
    const update=()=>{
      if(!navigator.onLine)setServiceUnavailable(true);
      setDashboardOffline(webOffline());
    };
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return ()=>{
      window.removeEventListener('online',update);
      window.removeEventListener('offline',update);
    };
  },[]);

  const sidebarRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!sidebar)return;
    const previous=document.activeElement as HTMLElement|null;
    const links=()=>Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a,button:not(:disabled)')??[]);
    const layout=matchMedia('(max-width:900px)');
    const resized=()=>{if(!layout.matches)setSidebar(false);};
    layout.addEventListener('change',resized);
    (sidebarRef.current?.querySelector<HTMLElement>('a[aria-current=page]')??links()[0])?.focus();
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();setSidebar(false);}
      if(event.key==='Tab'){
        const choices=links(),first=choices[0],last=choices.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',key);
    return ()=>{
      layout.removeEventListener('change',resized);
      document.removeEventListener('keydown',key);
      previous?.focus({preventScroll:true});
    };
  },[sidebar]);
  const [preferences,setPreferences]=useState(()=>{try{return parsePreferences(localStorage.getItem(preferencesKey));}catch{return parsePreferences(null);}});
  setAccountLanguage(preferences.language);
  useEffect(()=>{document.documentElement.dataset.theme=preferences.theme;document.documentElement.lang=preferences.language==='system'?navigator.language:preferences.language;},[preferences]);
  function changePreferences(value:Preferences){setAccountLanguage(value.language);setPreferences(value);try{localStorage.setItem(preferencesKey,JSON.stringify(value));}catch{}}
  const [account,setAccount]=useState<Account|null|undefined>(undefined);
  const [routeSnapshot,setRouteSnapshot]=useState(()=>routeKey(new URL(window.location.href)));
  const currentRoute=useRef(new URL(window.location.href));
  const [tabMemory]=useState(()=>new WebTabMemory());
  const [fileViewMemory]=useState(()=>new FileViewMemory());
  const ordinaryFileRoute=useRef<string|null>(null);
  const routeCheck=useRef<AbortController|null>(null);
  const [routePending,setRoutePending]=useState(false);
  const [routeFailure,setRouteFailure]=useState('');
  const [browserAccounts,setBrowserAccounts]=useState<BrowserAccount[]>([]);
  const [switching,setSwitching]=useState(false);
  const [deleteText,setDeleteText]=useState<string|null>(null);
  const adding=new URLSearchParams(window.location.search).get('addAccount')==='1';
  const [locked,setLocked]=useState(false);
  const [webAudio]=useState(createWebAudioSession);
  const webPlayback=useWebAudioState(webAudio);

  const playbackOwner=
    !locked&&!adding&&account?.profile
      ?account.id??account.profile.username
      :null;

  useLayoutEffect(()=>{
    webAudio.setScope(playbackOwner);
    tabMemory.setScope(playbackOwner);
    ordinaryFileRoute.current=null;

    return ()=>{
      webAudio.setScope(null);
      tabMemory.setScope(null);
      ordinaryFileRoute.current=null;
      fileViewMemory.clear();
    };
  },[webAudio,tabMemory,playbackOwner,fileViewMemory]);

  useEffect(()=>{
    const leave=()=>webAudio.stop();

    const refresh=()=>{
      webAudio.reconcilePause();
      void webAudio.verify();
    };

    const visibility=()=>{
      if(!document.hidden)refresh();
    };

    window.addEventListener('pagehide',leave);
    window.addEventListener('focus',refresh);

    document.addEventListener(
      'visibilitychange',visibility
    );

    return ()=>{
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('focus',refresh);

      document.removeEventListener(
        'visibilitychange',visibility
      );
    };
  },[webAudio]);
  const [emailLock,setEmailLock]=useState(false);
  const [unlockInBrowser,setUnlockInBrowser]=useState(false);
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    const owner=account?.id;
    if(!owner||offline||locked)return;
    return startDirectoryRefresh(owner,
      (path,signal)=>api(path,undefined,'GET',signal),
      async listing=>(await import('./offline-music.web')).saveWebFileIndex(owner,listing),
      ()=>!webOffline()&&!!offlineSessionExpiry(owner),
      async(signal,live)=>(await import('./offline-music.web')).refreshWebLeases(owner,signal,live));
  },[account?.id,offline,locked]);
  useEffect(()=>{
    const owner=account?.id;
    if(!owner||offline||locked||refreshing)return;
    let live=true;
    async function replay(){
      if(!live||!owner||webOffline()||offlineVaultOwner()!==owner)return;
      const {webUploadStore}=await import('./offline-music.web');
      const sendDirectory=(path:string,data?:object)=>{
        if(!live||webOffline()||offlineVaultOwner()!==owner)throw new Error('Account changed.');
        return api(path,data);
      };
      if(account?.canSendMail)void syncMailboxDrafts(owner,webUploadStore(owner),sendDirectory).catch(()=>{});
      void flushReminders(owner,webUploadStore(owner),sendDirectory).catch(()=>{});
      for(const kind of ['calendar','contacts'] as const)void journalFor(kind).flush(owner,webUploadStore(owner),sendDirectory).catch(()=>{});
      const result=await flush(owner,webUploadStore(owner),(...args)=>{
        if(!live||offlineVaultOwner()!==owner)throw new Error('Account changed.');
        return api(...args);
      });
      if(live&&result.completed)window.dispatchEvent(new Event('xid-upload-complete'));
      if(live&&result.failed)setNotice(accountMessage('outboxFailed','Some uploads are pending. Check storage and destination access.'));
      const edits=await flushEdits(owner,webUploadStore(owner),(...args)=>{
        if(!live||offlineVaultOwner()!==owner)throw new Error('Account changed.');
        return api(...args);
      });
      if(live&&edits.completed)window.dispatchEvent(new Event('xid-upload-complete'));
      markStaleCopies(owner,edits.applied);
      // Open viewers pick up the new checksum, so their next save is not a conflict.
      if(live&&edits.applied.length)offlineEditsSynced(edits.applied);
      if(live&&edits.copies)setNotice(accountMessage('offlineEditCopy','A file changed while you were offline, so your edit was saved as a separate copy.'));
      else if(live&&edits.failed)setNotice(accountMessage('offlineEditsPending','Some offline edits are still waiting to sync.'));
      await refreshDownloads();
    }
    const abort=new AbortController();
    const refreshDownloads=async()=>{
      if(!live)return;
      const store=await import('./offline-music.web');
      await refreshStaleCopies(owner,()=>store.listOfflineTracks(owner),
        copy=>store.downloadOfflineTrack(owner,copy.folder,copy.id,abort.signal,()=>{},copy.storage??'music'),
        ()=>live&&offlineVaultOwner()===owner&&!webOffline());
    };
    const unsubscribe=watchChangedCopies(owner,refreshDownloads);
    const run=()=>void replay().catch(()=>{});
    run();const timer=setInterval(run,60000);
    return ()=>{live=false;unsubscribe();abort.abort();clearInterval(timer);};
  },[account?.id,offline,locked,refreshing]);
  const [busy,setBusy]=useState(false);
  const [signInAction,setSignInAction]=useState<SignInAction|null>(null);
  const [intro,setIntro]=useState(false);
  const [releaseRows,setReleaseRows]=useState<string[][]>([]);
  const [previousRelease,setPreviousRelease]=useState<string|null>(null);
  const [showTechnical,setShowTechnical]=useState(false);
  const [renderScreenshots,setRenderScreenshots]=useState(false);
  const [sampleMode,setSampleMode]=useState(false);
  const [dev,setDev]=useState(()=>{try{return (localStorage.getItem(developerModeKey)??sessionStorage.getItem(developerModeKey))==='on';}catch{return false;}});
  const developerPanel=useDeveloperPanel();
  function toggleDeveloper(enabled:boolean){
    setDev(enabled);
    if(!enabled){setShowTechnical(false);setSampleMode(false);setRenderScreenshots(false);}
    try{localStorage.setItem(developerModeKey,enabled?'on':'off');}catch{}
  }
  useEffect(()=>{
    if(!developerPanel.revealed){setSampleMode(false);setRenderScreenshots(false);return;}
    const refresh=developerPanel.refresh;
    const hide=developerPanel.hide;
    const visibility=()=>{if(document.hidden)hide();};
    window.addEventListener('pointerdown',refresh);
    window.addEventListener('keydown',refresh);
    window.addEventListener('popstate',hide);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      window.removeEventListener('pointerdown',refresh);
      window.removeEventListener('keydown',refresh);
      window.removeEventListener('popstate',hide);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[developerPanel.revealed,developerPanel.refresh,developerPanel.hide]);
  const didShow=useRef(false);
  const path=window.location.pathname.replace(/^\//,'');
  function acknowledge(){
    setReleaseRows([]);
    try{
      const seen=localStorage.getItem(seenReleaseKey);
      if(seen!==currentRelease.version)localStorage.setItem(releaseBaselineKey,releaseBaselineSnapshot(seen));
      localStorage.setItem(seenReleaseKey,currentRelease.version);
    }catch{}
  }
  function dismissIntro(){
    setIntro(false);
    try{localStorage.setItem(onboardingKey,'complete');}catch{}
    acknowledge();
  }
  const backupRoute=/^apps\/([A-Za-z0-9_-]{1,100})\/backups$/.exec(path)?.[1];
  const permissionRoute=/^permissions\/([A-Za-z0-9_-]{1,100})$/.exec(path);
  const profileSection=/^profile\/(visibility|username|developer)$/.exec(path)?.[1];
  const invite=new URLSearchParams(window.location.hash.slice(1)).get('invite');
  const friendReturn=path==='friends'&&invite&&/^(?:[A-Za-z2-9]{10}|[A-Za-z0-9_-]{32})$/.test(invite)?'/friends#invite='+invite:'';
  const mailRoute=/^mail\/[0-9a-f-]{36}$/.test(path);
  const next=path==='native-session'||path==='reauth'?window.location.pathname+window.location.search:
    new URLSearchParams(window.location.search).get('continue')??(friendReturn||(backupRoute||permissionRoute||mailRoute||profileSection?'/'+path:''));
  const finderContinuation=/^\/files#finder-approval=[A-Za-z0-9_-]{43}(?:&account=[a-z0-9._-]{3,24})?(?:&callback_scheme=(?:authnjs-dashboard|xcenter-id))?$/;
  const finderTicket=path==='files'?new URLSearchParams(window.location.hash.slice(1)).get('finder-approval'):null;
  const finderAccount=path==='files'?new URLSearchParams(window.location.hash.slice(1)).get('account'):null;
  const fileContinuation=/^\/files(?:\?(?:folder=[0-9a-f-]{36}(?:&new=secure)?|new=secure))?$/;
  const fileDestination=path==='files'?window.location.pathname+window.location.search:'';
  const continuation=/^\/friends#invite=(?:[A-Za-z2-9]{10}|[A-Za-z0-9_-]{32})$/.test(next)||/^\/profile\/(?:visibility|username|developer)$/.test(next)||/^\/reauth\?request=[A-Za-z0-9_-]{43}$/.test(next)||interactionReturn.test(next)||/^\/apps\/[A-Za-z0-9_-]{1,100}\/backups$/.test(next)||nativeReturn.test(next)||/^\/permissions\/[A-Za-z0-9_-]{1,100}$/.test(next)||/^\/mail\/[0-9a-f-]{36}$/.test(next)||fileContinuation.test(next)||finderContinuation.test(next)?next:finderTicket&&finderContinuation.test('/files'+window.location.hash)?'/files'+window.location.hash:fileContinuation.test(fileDestination)?fileDestination:null;
  const [emailToken,setEmailToken]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('verify-email'));
  useEffect(()=>{
    const update=()=>setEmailToken(new URLSearchParams(window.location.hash.slice(1)).get('verify-email'));
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[]);
  const emailConfirmation=useRef<string|null>(null);
  const codeSubmission=useRef(false);
  const authDestination=emailToken?'/profile'+window.location.hash:continuation??'/dashboard';
  const authorizing=!emailToken&&isAuthorization(window.location.pathname,next);
  const resume=!adding&&!locked&&!!account?.profile&&!!continuation&&
    (['','signin','signup','dashboard'].includes(path)||authorizing&&path==='profile');
  const [returningToApp,setReturningToApp]=useState(false);
  function continueSignIn(){
    if(authorizing)setReturningToApp(true);
    window.location.replace(authDestination);
  }
  function accountIdentity(value:Account|null|undefined){return value?.id??value?.profile?.username??null;}
  async function load(){return loadSession();}
  async function loadSession(signal?:AbortSignal){
    const result=await api('me',undefined,'GET',signal,authorizing);
    if(signal?.aborted)throw signal.reason;

    selectOfflineVaultOwner(!result.locked&&result.account?.profile?result.account.id:undefined,result.sessionExpiresAt);
    if(!adding&&account?.profile&&accountIdentity(result.account)!==accountIdentity(account)){
      webAudio.stop();
      window.location.reload();
      return;
    }
    if(result.locked||!result.account?.profile)
      webAudio.stop();
    setAccount(result.account);setLocked(!!result.locked);setEmailLock(!!result.emailLocked);
  }
  useEffect(()=>{
    if(!offline&&!refreshing)return;
    const owner=offlineVaultOwner();
    const expires=owner?offlineSessionExpiry(owner):0;
    if(!expires){setAccount(null);return;}
    function clear(){setAccount(null);setNotice(accountMessage('shReconnectSession','Reconnect to restore your saved account session.'));}
    const expire=scheduleOfflineExpiry(expires,clear);
    function accountChanged(){if(!owner||offlineVaultOwner()!==owner||!offlineSessionExpiry(owner))clear();}
    window.addEventListener('storage',accountChanged);
    return ()=>{expire();window.removeEventListener('storage',accountChanged);};
  },[offline,refreshing]);

  useEffect(()=>{
    if(!offline||/\bXCenterIDOffline\/1\b/.test(navigator.userAgent))return;
    let live=true;
    let probe:AbortController|undefined;
    const refresh=async()=>{
      if(!navigator.onLine||document.hidden||probe||!live)return;
      const attempt=new AbortController();
      probe=attempt;
      const timer=setTimeout(()=>attempt.abort(),10000);
      setRefreshing(true);
      try{
        const result=await api('me',undefined,'GET',attempt.signal,true);
        if(!live||!result||!('account' in result))return;
        if(result.locked||!result.account?.profile||result.account.id!==account?.id){
          selectOfflineVaultOwner(result.locked?undefined:result.account?.id,result.sessionExpiresAt);
          webAudio.stop();
          window.location.reload();
          return;
        }
        setAccount(result.account);
        setServiceUnavailable(false);
        setDashboardOffline(webOffline());
        setNotice('');
      }catch(error){
        if(live&&error instanceof AccountApiError&&[401,403].includes(error.status)){
          selectOfflineVaultOwner();
          webAudio.stop();
          window.location.reload();
        }
      }finally{
        clearTimeout(timer);
        probe=undefined;
        if(live)setRefreshing(false);
      }
    };
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    const retry=setInterval(refresh,60000);
    return ()=>{
      live=false;
      probe?.abort();
      clearInterval(retry);
      window.removeEventListener('online',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[offline,account?.id]);

  async function verifyRoute(
    controller:AbortController,
    showSkeleton:boolean,
    restoredFolder?:string
  ){
    const attempt=new AbortController();
    const cancel=()=>attempt.abort();
    controller.signal.addEventListener('abort',cancel,{once:true});
    const timeout=setTimeout(cancel,12000);
    try{
      const result=await api('me',undefined,'GET',attempt.signal);
      if(controller.signal.aborted)return;
      if(result.locked||!result.account?.profile||accountIdentity(result.account)!==accountIdentity(account)){
        selectOfflineVaultOwner(!result.locked&&result.account?.profile?result.account.id:undefined,result.sessionExpiresAt);
        webAudio.stop();
        window.location.reload();return;
      }
      if(restoredFolder&&!webOffline()){
        let ordinary=false;

        try{
          const listing=await api(
            'files?folder='+encodeURIComponent(restoredFolder),
            undefined,'GET',attempt.signal
          );

          ordinary=!!(
            Array.isArray(listing?.breadcrumbs)&&
            listing.breadcrumbs.at(-1)?.id===restoredFolder&&
            !listing.breadcrumbs.some(
              (item:any)=>item.secure||item.hidden
            )
          );
        }catch{}

        if(controller.signal.aborted)return;

        if(!ordinary){
          // A remembered folder may have been deleted,
          // moved, hidden or secured since it was visited.
          // Do not automatically restore protected content.
          history.replaceState(null,'','/files');

          currentRoute.current=new URL(
            '/files',location.origin
          );

          ordinaryFileRoute.current=null;
          setRouteSnapshot('/files');
        }
      }

      setAccount(result.account);setRouteFailure('');
    }catch(error){
      if(controller.signal.aborted)return;
      if(error instanceof AccountApiError&&[401,403].includes(error.status)){
        selectOfflineVaultOwner();
        webAudio.stop();
        setAccount(null);
      }else if(!webOffline()&&account?.id&&offlineSessionExpiry(account.id)&&
        (!(error instanceof AccountApiError)||[502,503,504].includes(error.status))){
        setServiceUnavailable(true);
        setDashboardOffline(true);
      }else if(showSkeleton)setRouteFailure(error instanceof Error?localizedProblem(error.message):accountMessage('uiPageLoadError','Could not load this page.'));
    }finally{
      clearTimeout(timeout);
      controller.signal.removeEventListener('abort',cancel);
      if(!controller.signal.aborted&&showSkeleton)setRoutePending(false);
    }
  }
  function navigateDashboard(
    url:URL,
    push=true,
    restoreTab=false
  ){
    if(!account?.profile||locked||adding||!dashboardRoute(url,location.origin)||
       !dashboardRoute(currentRoute.current,location.origin))return false;
    if(push&&routeKey(url)===routeKey(new URL(location.href))&&!routeFailure){setSidebar(false);return true;}
    const previous=push
      ?new URL(location.href):currentRoute.current;

    tabMemory.remember(
      previous,location.origin,ordinaryFileRoute.current
    );

    if(previous.pathname==='/files'&&
       url.pathname!=='/files'){
      ordinaryFileRoute.current=null;
    }

    if(push)history.pushState(null,'',routeKey(url));
    currentRoute.current=url;
    routeCheck.current?.abort();
    const controller=new AbortController();routeCheck.current=controller;
    setSidebar(false);setSwitching(false);setNotice('');setDeleteText(null);
    developerPanel.hide();setSampleMode(false);setRenderScreenshots(false);setShowTechnical(false);
    const immediate=!!account?.id&&offlineVaultOwner()===account.id&&!!offlineSessionExpiry(account.id)&&
      cachedDashboardRoute(url,location.origin)&&!(restoreTab&&url.pathname==='/files'&&url.search);
    setRouteFailure('');setRoutePending(!immediate);setRefreshing(immediate&&!webOffline());setRouteSnapshot(routeKey(url));
    window.scrollTo({top:0,behavior:'instant'});
    document.querySelector('.xc-main')?.scrollTo({top:0,behavior:'instant'});
    const restoredFolder=
      restoreTab&&url.pathname==='/files'
        ?url.searchParams.get('folder')??undefined
        :undefined;

    void verifyRoute(controller,!immediate,restoredFolder).finally(()=>{
      if(!controller.signal.aborted)setRefreshing(false);
    });
    return true;
  }
  useEffect(()=>{
    if(!account?.profile||locked||adding)return;
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>('a[href]');
      if(!link||link.hasAttribute('data-xid-reconnect')||link.hasAttribute('download')||link.target&&link.target!=='_self')return;
      const tab=link.dataset.xidTab;

      if(tab&&(webTabIds as readonly string[]).includes(tab)){
        const target=tabMemory.target(
          tab as WebTabId,
          new URL(location.href),
          location.origin
        );

        if(navigateDashboard(
          new URL(target,location.origin),true,true
        ))event.preventDefault();

        return;
      }

      if(navigateDashboard(new URL(link.href),true))
        event.preventDefault();
    };
    const pop=()=>{
      const target=new URL(location.href);
      if(dashboardRoute(target,location.origin)&&sameNestedRoute(currentRoute.current,target)){
        currentRoute.current=target;return;
      }
      if(!navigateDashboard(target,false))location.reload();
    };
    const desktop=(event:Event)=>{
      const target=(event as CustomEvent).detail;
      if(typeof target==='string'&&navigateDashboard(new URL(target,location.origin),true))event.preventDefault();
    };
    const fresh=()=>{
      if(routeCheck.current&&!routeCheck.current.signal.aborted&&routePending)return;
      routeCheck.current?.abort();const controller=new AbortController();routeCheck.current=controller;
      void verifyRoute(controller,false);
    };
    const nested=()=>{
      const target=new URL(location.href);

      if(
        dashboardRoute(target,location.origin)&&
        sameNestedRoute(currentRoute.current,target)
      )currentRoute.current=target;
    };

    document.addEventListener('click',click);
    window.addEventListener('popstate',pop);
    window.addEventListener('xid:nested-navigation',nested);
    window.addEventListener('xid:desktop-navigate',desktop);window.addEventListener('focus',fresh);
    const restored=(event:PageTransitionEvent)=>{if(event.persisted)fresh();};
    window.addEventListener('pageshow',restored);
    return ()=>{
      document.removeEventListener('click',click);
      window.removeEventListener('popstate',pop);
      window.removeEventListener('xid:nested-navigation',nested);
      window.removeEventListener('xid:desktop-navigate',desktop);window.removeEventListener('focus',fresh);window.removeEventListener('pageshow',restored);};
  },[account?.id,account?.profile?.username,locked,adding,routePending,routeFailure]);
  useEffect(()=>()=>routeCheck.current?.abort(),[]);
  useEffect(()=>{
    if(path!=='profile'||!emailToken||!account||locked||adding)return;
    const request=(account.id??account.profile?.username??'')+':'+emailToken;
    if(emailConfirmation.current===request)return;
    emailConfirmation.current=request;
    setNotice(accountMessage('shVerifyingEmail','Verifying email address…'));
    void api('email/confirm',{token:emailToken}).then(async()=>{
      window.history.replaceState(window.history.state,'','/profile');
      setEmailToken(null);
      setNotice(accountMessage('shEmailVerified','Email verified.'));
      await load();
    }).catch(error=>setNotice(localizedProblem(error.message)));
  },[path,emailToken,account,locked,adding]);
  const needSignInAccounts=path===''||!dashboardRoute(new URL(window.location.href),location.origin)||account===null||emailLock;
  useEffect(()=>{
    if(!needSignInAccounts)return;
    const controller=new AbortController();
    void api('switcher',undefined,'GET',controller.signal).then(result=>{
      if(!controller.signal.aborted&&Array.isArray(result?.accounts))setBrowserAccounts(result.accounts);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[needSignInAccounts]);
  useEffect(()=>{
    let settled=false;
    const owner=offlineVaultOwner();
    const eligible=owner&&offlineSessionExpiry(owner)&&!adding&&!continuation&&!emailToken&&
      dashboardRoute(new URL(location.href),location.origin);
    const saved=eligible&&owner?import('./offline-music.web').then(async cache=>{
      const cached=await cache.readWebDashboardRead(owner,owner+'/screen/me') as {account?:Account}|null;
      if(!settled&&cached?.account?.id===owner&&offlineSessionExpiry(owner)){
        setAccount(cached.account);
        setRefreshing(!webOffline());
        return true;
      }
      return false;
    }).catch(()=>false):Promise.resolve(false);
    const startup=new AbortController();
    const timeout=setTimeout(()=>startup.abort(),12000);
    void loadSession(startup.signal).catch(async error=>{
      if((!(error instanceof AccountApiError)||[502,503,504].includes(error.status))&&
          await saved&&!settled&&owner&&offlineSessionExpiry(owner)){
        setServiceUnavailable(true);
        setDashboardOffline(true);
        return;
      }
      if(settled)return;
      setNotice(webOffline()?accountMessage('shOfflineSaved','You’re offline. Open a saved account while connected to prepare this device.'):accountMessage('shServiceDown','The account service is temporarily unavailable.'));
      setAccount(null);
    }).finally(()=>{clearTimeout(timeout);settled=true;setRefreshing(false);});
    return ()=>{settled=true;clearTimeout(timeout);startup.abort();};
  },[]);
  useEffect(()=>{
    if(!account?.profile||locked||
      !['','dashboard'].includes(path)||didShow.current||continuation||emailToken||signInAction)return;
    didShow.current=true;
    try{
      if(!localStorage.getItem(onboardingKey))setIntro(true);
      else{const seen=localStorage.getItem(seenReleaseKey);setPreviousRelease(seen);setReleaseRows(releaseAnnouncement(seen));}
    }catch{setIntro(true);}
  },[account,locked,path,continuation,emailToken,signInAction]);

  useEffect(()=>{
    if(resume)window.location.replace(authDestination);
  },[resume,authDestination]);

  async function passkey(mode:'signup'|'login'|'add',value?:string){
    if(mode==='add'&&isDesktopDashboard){const key=await desktopAddPasskey();await load();return key as NamedPasskey;}
    const optionsJSON=await api(mode+'/options',mode==='add'?{name:value}:{username:value,addAccount:adding});
    const response=mode==='login'?await startAuthentication({optionsJSON}):await startRegistration({optionsJSON});
    let result;
    try{result=await api(mode+'/finish',{response,addAccount:adding});}
    catch(error){
      if(mode==='login'&&error instanceof AccountApiError&&error.body?.code==='credential_removed')await removeFolderPasskeys([response.id]);
      throw error;
    }
    if(mode==='login')await reconcileLoginPasskeys(response.id);
    // Authorization already has a validated destination. Loading the dashboard
    // here used to race its session effect against the passkey redirect.
    if(mode==='add'||!authorizing)await load();
    return result.passkey as NamedPasskey;
  }
  function login(mode:'signup'|'login',value?:string){
    setNotice('');setSignInAction(mode==='signup'?'signup':value?'username-passkey':'passkey');
    void passkey(mode,value).then(()=>{
      if(mode==='login'&&authorizing)return continueSignIn();
      const target=mode==='signup'?'/profile':(emailToken?'/profile':'/dashboard');
      window.location.assign(target+(continuation?'?continue='+encodeURIComponent(continuation):'')+window.location.hash);
    }).catch(error=>setNotice(error?.name==='NotAllowedError'?accountMessage('shPasskeyCanceled','The passkey request was canceled. Try again when ready.'):localizedProblem(error?.message??accountMessage('shSignInFailed','Sign-in could not be completed.'))))
      .finally(()=>setSignInAction(null));
  }
  async function beginUsername(username:string,method?:'code'|'incoming'){
    setSignInAction('username');setNotice('');
    try {return await api(method==='code'?'login/request-code':method==='incoming'?'login/incoming':'login/username',{username,addAccount:adding});}
    catch(error){setNotice(error instanceof Error?localizedProblem(error.message):accountMessage('shNoAccount','Could not find this account.'));}
    finally{setSignInAction(null);}
  }
  async function checkIncoming(ticket:string,signal:AbortSignal){
    const result=await api('login/incoming/check',{ticket,addAccount:adding},'POST',signal);
    if(result.pending||signal.aborted)return false;
    continueSignIn();
    return true;
  }
  function submitCode(ticket:string,code:string){
    if(codeSubmission.current)return;
    codeSubmission.current=true;
    setSignInAction('code');setNotice('');
    void api('login/code',{ticket,code,addAccount:adding}).then(continueSignIn)
      .catch(error=>setNotice(localizedProblem(error.message))).finally(()=>{codeSubmission.current=false;setSignInAction(null);});
  }
  const startupPanels=<>{intro&&<Intro close={dismissIntro}/>}
    {!intro&&!signInAction&&releaseRows.length>0&&<ReleaseNotes rows={releaseRows} previous={previousRelease} close={acknowledge} openFull={()=>{
      let seen='';
      try{seen=localStorage.getItem(seenReleaseKey)??'';}catch{}
      acknowledge();
      window.location.assign('/changelog?from=dashboard&changes=1&since='+encodeURIComponent(seen));
    }}/>}</>;
  if(path==='changelog'||path.startsWith('changelog/')){
    const release=releaseByVersion(path.slice('changelog/'.length));
    const query=new URLSearchParams(window.location.search);
    const from=query.get('from');
    const changesOnly=query.get('changes')==='1';
    let previous:string|null=null;
    try{previous=savedReleaseBaseline(localStorage.getItem(seenReleaseKey),localStorage.getItem(releaseBaselineKey));}catch{}
    if(changesOnly&&query.has('since')){
      const since=query.get('since');
      previous=since&&releaseByVersion(since)?since:null;
    }
    const back=from==='dashboard'?'/dashboard':from==='settings'?'/settings':release?'/changelog?from=settings':account?'/settings':'/';
    return <main className="xc-setup xc-changelog"><Logo href="/"/>
      <div className="xc-changelog-back"><a className="xc-button xc-secondary" href={back}><ArrowLeft size={16}/> {accountMessage('shBack','Back')}</a></div>
      {path==='changelog'?<ReleaseArchive previous={previous} changesOnly={changesOnly}/>:release?<FullRelease release={release}/>:<><h1>{accountMessage('shVersionUnavailable','Version unavailable')}</h1><a href="/changelog">{accountMessage('shVersionHistory','Version history')}</a></>}
      {!!account&&dev&&release&&<section className="xc-card xc-pad">
        <button className="xc-button xc-secondary" type="button" aria-expanded={showTechnical} onClick={()=>setShowTechnical(!showTechnical)}>{accountMessage('uiDeveloperNotes',"Developer notes")}</button>
        {showTechnical&&<DeveloperRelease version={releaseId(release)}/>}
      </section>}
    </main>;
  }
  if(path==='docs')return <SdkReference/>;
  if(path==='docs/encryption')return <EncryptionDocumentation/>;
  if(path==='docs/sdk'||path.startsWith('docs/sdk/'))return <SdkReference slug={path.slice('docs/sdk/'.length)||undefined}/>;
  if(path==='passkey-cleanup')return <PasskeyCleanup/>;
  const nativeConfirmation=new URLSearchParams(window.location.search).get('request');
  const folderApprovalParams=new URLSearchParams(location.hash.slice(1));
  const enrollment=folderApprovalParams.get('desktop-enroll');
  if(path==='reauth'&&enrollment&&/^[A-Za-z0-9_-]{43}$/.test(enrollment))return <DesktopEnrollment ticket={enrollment}/>;
  const desktopFolderTicket=folderApprovalParams.get('desktop-folder-approval');
  const desktopFolderProof=folderApprovalParams.get('proof');
  if(path==='reauth'&&desktopFolderTicket&&desktopFolderProof&&/^[A-Za-z0-9_-]{43}$/.test(desktopFolderTicket)&&/^[A-Za-z0-9_-]{43}$/.test(desktopFolderProof))return <FinderApproval ticket={desktopFolderTicket} proof={desktopFolderProof}/>;
  if(path==='reauth'&&nativeConfirmation)return <main className="xc-setup"><Logo href="/"/><Reauthenticate request={nativeConfirmation}/></main>;

  if(authorizing&&(account===undefined||resume||returningToApp))return <AuthorizationSkeleton
    label={accountMessage('shLoadingAuthorization','Loading authorization…')}/>;
  if(account===undefined)return <div className="xc-shell xc-loading-shell">
    <header className="xc-topbar"><Logo href="/"/><div className="xc-top-actions" aria-hidden="true"><span className="xc-skeleton-icon"/><span className="xc-skeleton-icon"/></div></header>
    <aside className="xc-side" aria-hidden="true"><Skeleton card={false} count={7} label={accountMessage('shLoadingNav','Loading navigation')}/></aside>
    <main className="xc-main"><div className="xc-page-title" aria-hidden="true"><span className="xc-skeleton-line medium"/></div><Skeleton kind={skeletonKind(path.split('/')[0]||'dashboard')} label={accountMessage('shLoadingAccount','Loading your account')}/></main>
  </div>;
  if(locked&&!adding)return <main className="xc-setup"><Logo href="/"/><h1>{accountMessage('shLocked','Account locked')}</h1>
    {emailLock&&(unlockInBrowser?<SignInQr continuation={null} browser={{username:browserAccounts.find(entry=>entry.current)?.username}}
      back={()=>setUnlockInBrowser(false)}/>:<button className="xc-button xc-primary" disabled={!!signInAction}
      onClick={()=>isDesktopDashboard?setUnlockInBrowser(true):login('login')}>{accountMessage('shUnlock','Unlock with a passkey')}</button>)}<SupportPage/>
    {nativeReturn.test(path==='native-session'?window.location.pathname+window.location.search:continuation??'')&&
      <button className="xc-button xc-secondary" disabled={busy} onClick={()=>{
        const target=path==='native-session'?window.location.pathname+window.location.search:continuation!;
        const params=new URL(target,window.location.origin).searchParams;setBusy(true);
        void api('native/authorize',{
          challenge:params.get('challenge'),
          state:params.get('state'),
          callback_scheme:params.get('callback_scheme')??undefined
        })
          .then(result=>window.location.assign(result.location)).catch(error=>setNotice(localizedProblem(error.message))).finally(()=>setBusy(false));
      }}>{accountMessage('shReturnApp','Return to the app')}</button>}
    <button className="xc-button xc-secondary" onClick={()=>window.location.reload()}>{accountMessage('shCheckAgain','Check again')}</button>
    <button className="xc-button xc-secondary" onClick={()=>{
      webAudio.stop();
      void api('logout',{}).then(async()=>{
        selectOfflineVaultOwner();
        if(account?.id)await clearOfflineTracks(account.id).catch(()=>{});
        window.location.assign('/signin');
      }).catch(error=>setNotice(localizedProblem(error.message)));
    }}>{accountMessage('shSignOut','Sign out')}</button>
    {notice&&<p role="alert">{notice}</p>}</main>;
  if(!account||adding)return <><SignIn signup={path==='signup'} continuation={continuation} pending={signInAction} notice={notice} authenticate={username=>login('login',username)} beginUsername={beginUsername} submitCode={submitCode} checkIncoming={checkIncoming} create={username=>login('signup',username)} onAutofill={continueSignIn} adding={adding} previousAccounts={browserAccounts} onError={setNotice} onCancel={()=>window.location.replace(cancelAddAccount(continuation,new URLSearchParams(location.search).get('returnTo'),location.origin))}/>{startupPanels}</>;

  if(finderTicket&&/^[A-Za-z0-9_-]{43}$/.test(finderTicket)){
    if(finderAccount&&/^[a-z0-9._-]{3,24}$/.test(finderAccount)&&account.profile?.username!==finderAccount){
      const callbackScheme=
        folderApprovalParams.get('callback_scheme')==='xcenter-id'
          ?'&callback_scheme=xcenter-id':'';

      const destination='/files#finder-approval='+finderTicket+
        '&account='+finderAccount+callbackScheme;
      return <main className="xc-setup"><Logo href="/dashboard"/><section className="xc-card xc-pad xc-stack">
        <h1>{accountMessage('shMatchingAccount','Choose the matching account')}</h1><p>{accountMessage('shFinderBelongs','This Finder request belongs to @{name}.').replace('{name}',finderAccount)}</p>
        <AccountSwitcher entries={browserAccounts.filter(entry=>entry.username===finderAccount)} destination={destination}
          add={browserAccounts.length<3?'/signin?addAccount=1&continue='+encodeURIComponent(destination):undefined} onError={setNotice}/>
        <a href="/dashboard">{accountMessage('shOpenDashboard','Open your account dashboard')}</a>{notice&&<p role="alert">{notice}</p>}
      </section></main>;
    }
    return <FinderApproval ticket={finderTicket}/>;
  }

  if(path==='native-session'&&account.profile){
    const params=new URLSearchParams(window.location.search);
    const challenge=params.get('challenge');
    const state=params.get('state');
    const valid=!!challenge&&!!state&&
      nativeReturn.test(window.location.pathname+window.location.search);
    return <SignInFrame mobile>
      <h1>{accountMessage('shDeviceSignIn','Sign in to X-Center ID on your device')}</h1>
      <div className="xc-native-consent-account"><small>{accountMessage('shSigningInAs','Signing in as')}</small><button className="xc-native-account-choice" aria-label={accountMessage('shSwitchAccount','Switch account')} onClick={()=>setSwitching(!switching)}><span className="xc-avatar">{account.profile.hasPicture?<img src="/account/avatar" alt=""/>:<UserRound size={20}/>}</span><span><strong>{account.profile.givenName} {account.profile.surname}</strong><small>@{account.profile.username}</small></span><ChevronRight size={20}/></button><TrustBadges verified={account.verified} admin={account.admin}/></div>
      {valid?<button className="xc-button xc-primary" disabled={busy} onClick={()=>{
        setBusy(true);
        void api('native/authorize',{
          challenge,state,
          callback_scheme:params.get('callback_scheme')??undefined
        }).then(({location})=>window.location.assign(location))
          .catch(error=>setNotice(localizedProblem(error.message))).finally(()=>setBusy(false));
      }}>{accountMessage('shReturnApp','Return to the app')} <ArrowRight size={17}/></button>:<p>{accountMessage('shStartFromApp','Start sign-in from the X-Center ID app.')}</p>}
      {valid&&!busy&&switching&&<AccountSwitcher entries={browserAccounts.filter(entry=>!entry.current)} destination={continuation??'/dashboard'} add={browserAccounts.length<3?'/signin?addAccount=1&continue='+encodeURIComponent(continuation!):undefined} onError={setNotice}/>}
      {!busy&&<a className="xc-button xc-secondary" href={nativeSessionCancellation(continuation)??'/dashboard'}>{accountMessage('cancel','Cancel')}</a>}
      {notice&&<p role="alert">{notice}</p>}
    </SignInFrame>;
  }
  if(path==='reauth')return <main className="xc-setup"><Logo href="/"/><Reauthenticate
    request={new URLSearchParams(window.location.search).get('request')??undefined}
    complete={()=>{const target=new URLSearchParams(window.location.search).get('continue');
      window.location.assign(target&&/^\/native-session\?challenge=[A-Za-z0-9_-]{43}&state=[A-Za-z0-9_-]{43}(?:&callback_scheme=(?:authnjs-dashboard|xcenter-id))?$/.test(target)?target:'/admin');}}/></main>;
  const profile=account.profile;
  if(!profile) return <div className="xc-setup"><Logo href="/"/><div className="xc-page-title">
    <span className="xc-pill"><Fingerprint size={15}/> {accountMessage('shPasskeySaved','Passkey saved')}</span><h1>{accountMessage('shSetupProfile','Set up your profile')}</h1>
    <p>{accountMessage('shSetupHelp','Add your personal details to finish setup.')}</p></div>
    <ProfilePage account={account} update={load} complete={()=>{
      window.location.assign(continuation??'/dashboard');
    }}/></div>;

  const name=profile.givenName+' '+profile.surname;
  const picture=profile.hasPicture?profile.avatar??'/account/avatar':null;
  const permissionClient=permissionRoute?.[1];
  const storageRoute=/^developer\/storage\/([0-9a-f-]{36})$/.exec(path)?.[1];
  const page=backupRoute?'apps':profileSection?'profile':storageRoute?'developer':!path||path==='signin'||path==='signup'?'dashboard':permissionClient?'permissions':mailRoute?'mail':path.startsWith('admin/users/')?'admin':path;
  const [title,summary]=titles[page]??[accountMessage('overviewTitle','Account overview'),accountMessage('overviewSummary','Manage the details, devices, and apps connected to your X-Center ID.')];
  const shortcutIcons = {
    profile:[UserRound,'xc-sky'],security:[Fingerprint,'xc-mint'],
    permissions:[ShieldCheck,'xc-lavender'],devices:[Laptop,'xc-sky'],
  } as const;

  const appsRoot=<><section className="xc-card"><ConnectedApps/></section><section className="xc-card xc-pad">
    <div className="xc-row-head"><span className="xc-symbol xc-lavender"><Grid2X2 size={22}/></span><div><h2>{accountMessage('uiAppsUsingXCenterID',"Apps using X-Center ID")}</h2><p>{accountMessage('uiManageAppsHint',"Manage your connected apps or register your own integration.")}</p></div></div>
    <div className="xc-list-row"><div><strong>{accountMessage('ddGuideTitle',"Integration guide")}</strong><p>{accountMessage('uiSetUpSignInAndUseTheAPIFromAnyPlatform',"Set up sign-in and use the API from any platform.")}</p></div><a className="xc-button xc-secondary" href="/docs#manual"><Code2 size={16}/> {accountMessage('uiDeveloperDocs',"Developer docs")}</a></div>
    <div className="xc-list-row"><div><strong>{accountMessage('ddNavPortal',"Developer portal")}</strong><p>{accountMessage('uiRegisterOrReviewYourApplications',"Register or review your applications.")}</p></div><a className="xc-button xc-secondary" href="/developer"><Code2 size={16}/> {accountMessage('dpDeveloperApps',"Developer apps")}</a></div>
  </section></>;

  let content:ReactNode;
  if(backupRoute)content=<section className="xc-card"><AppBackups offline={!!offline} key={backupRoute} client={backupRoute}/></section>;
  else if(storageRoute)content=<ApplicationStorage id={storageRoute} admin={account.admin}/>;
  else if(page==='profile')content=<>
    <ProfilePage account={account} update={load} section={profileSection}/>
  </>;
  else if(page==='permissions')content=<PermissionsPage client={permissionClient} offline={!!offline}/>;
  else if(page==='devices')content=null;
  else if(page==='calendar'||page==='contacts')content=<section className="xc-card xc-pad"><DirectoryPage owner={account.id!} outbox={offlineSessionExpiry(account.id!)?()=>webUploadStore(account.id!):undefined} key={account.id+page} kind={page} offline={offline} cached={async path=>(await import('./offline-music.web')).readWebDashboardRead(account.id!,account.id+'/screen/'+path)} request={api} colors={webDirectoryColors}/></section>;
  else if(page==='items')content=<TrackedItems key={account.id} offline={!!offline} request={api} colors={{ink:'var(--ink, currentColor)',muted:'var(--muted, currentColor)',line:'var(--line, #8888)',accent:'#4167c4'}}/>;
  else if(page==='friends')content=<FriendsPage/>;
  else if(page==='files'||page==='storage')content=<FilesPage
    key={page}
    summary={page==='storage'}
    offlineOwner={account.id}
    viewMemory={page==='files'?fileViewMemory:undefined}
    onOrdinaryRoute={page==='files'?value=>{
      if(location.pathname==='/files')
        ordinaryFileRoute.current=value;
    }:undefined}
  />;
  else if(page==='mail-clients')content=<MailClients username={account.profile?.username}/>;
  else if(page==='mail')content=null;
  else if(page==='security')content=<><Security account={account} update={load} addPasskey={()=>passkey('add')}/><AccountActivity key={account.profile?.username}/></>;
  else if(page==='support')content=<SupportPage offline={!!offline}/>;
  else if(page==='admin')content=account.admin?<AdminPage/>:<section className="xc-card xc-pad">{accountMessage('nfAdminRequired',"Administrator access is required.")}</section>;
  else if(page==='developer')content=<section className="xc-card xc-pad"><DeveloperPortal owner={account.id} back={()=>{if(!navigateDashboard(new URL('/apps',location.origin)))window.location.assign('/apps');}}/></section>;
  else if(page==='apps')content=null;
  else if(page==='settings'&&dev&&developerPanel.open)content=<section className="xc-card xc-pad xc-stack">
    <button className="xc-button xc-secondary xc-self-start" type="button" onClick={developerPanel.hide}><ArrowLeft size={16}/> {accountMessage('uiBackToSettings',"Back to Settings")}</button>
    <h2>{accountMessage('uiDeveloperOptions',"Developer Options")}</h2><ContainerPreferences developer key={account.id} owner={account.id}/>
    <button className="xc-button xc-secondary xc-self-start" onClick={()=>setRenderScreenshots(true)}>{accountMessage('uiRenderScreenshots',"Render screenshots")}</button>
    <a href="/samples">{accountMessage('uiOpenSampleIntegrations',"Open sample integrations")}</a>
    <button className="xc-button xc-secondary xc-self-start" onClick={()=>setSampleMode(!sampleMode)}>{sampleMode?accountMessage('uiExitSampleDashboard',"Exit sample dashboard"):accountMessage('uiOpenSampleDashboard',"Open sample dashboard")}</button>
    {sampleMode&&<div className="xc-sample"><span className="xc-pill">{accountMessage('uiSampleData',"Sample data")}</span><h2>{accountMessage('uiSampleDashboard',"Sample dashboard")}</h2>
      {Object.entries(sample).map(([section,items])=><div key={section}><h3>{section}</h3>{items.map(item=><p key={item.id}>{item.title} · {item.detail}</p>)}</div>)}</div>}
  </section>;
  else if(page==='settings')content=<><PreferenceControls value={preferences} change={changePreferences}/><SignInGroups owner={account.id} key={'groups-'+account.id}/>
    {account.id&&<AccountNotifications key={'alerts-'+account.id} owner={account.id} offline={!!offline}
      request={(path,data,signal)=>api(path,data,undefined,signal)}
      preview={paint=>previewDashboardReads([notificationPath],([snapshot])=>paint(snapshot),account.id)}
      colors={{ink:'var(--ink)',muted:'var(--muted)',line:'var(--line)',accent:'var(--accent, #4167c4)'}}/>}
    {account.id&&<OfflineVaultSettings key={account.id} owner={account.id}/>}<DavSettings offline={!!offline} key={(account.id??account.profile?.username)+':'+!!offline}/><section className="xc-card xc-pad">
    <div className="xc-list-row xc-first-setting"><span>{accountMessage('shInternetAccounts','Internet Accounts')}</span><a className="xc-button xc-secondary" href="/mail-clients">{accountMessage('shManageInternet','Manage Internet Accounts')}</a></div>
    {/\bXCenterIDDesktopSettings\/1\b/.test(navigator.userAgent)&&<div className="xc-list-row"><div><strong>{accountMessage('shDesktopSettings','Desktop settings')}</strong><p>{/Macintosh/.test(navigator.userAgent)?accountMessage('shDesktopHelp','Finder access, background operation and launch at login.'):accountMessage('shDesktopUpdates','Dashboard updates')}</p></div><a className="xc-button xc-secondary" href="xcenter-id-desktop://settings">{accountMessage('shOpenDesktop','Open desktop settings')}</a></div>}
    {!isDesktopDashboard&&<div className="xc-list-row">
      <div>
        <strong>{accountMessage('shApp','X-Center ID app')}</strong>
        <p>{accountMessage('shAppHelp','Continue in the installed desktop or mobile app.')}</p>
      </div>
      <a className="xc-button xc-secondary" href="xcenter-id://settings">{accountMessage('shOpenInApp','Open in app')}</a>
    </div>}
    <ContainerPreferences key={account.id} owner={account.id}/><div className="xc-list-row"><span>{accountMessage('shFeedback','Feedback and support')}</span><a className="xc-button xc-secondary" href="/support">{accountMessage('shContactSupport','Contact support')}</a></div>
    <div className="xc-list-row"><div className="xc-row-head"><CircleHelp size={22}/><div><strong>{accountMessage('shIntro','Introduction')}</strong><p>{accountMessage('shIntroHelp','See how your X-Center ID works.')}</p></div></div><button className="xc-button xc-secondary" onClick={()=>setIntro(true)}>{accountMessage('shViewIntro','View introduction')}</button></div>
    <div className="xc-list-row"><strong>{accountMessage('shVersionHistory','Version history')}</strong><a className="xc-button xc-secondary" href="/changelog?from=settings">{accountMessage('shViewChangelog','View changelog')}</a></div>
    <div className="xc-list-row"><div><strong>{accountMessage('diagVersion','App version')}</strong><p>{accountMessage('shWebApp','X-Center ID for web')}</p><WebBuildRevision/></div>
      <button type="button" className="xc-button xc-secondary" onClick={developerPanel.tap}>{currentRelease.version}</button></div>
    {developerPanel.revealed&&<>
      <label className="xc-list-row"><span>{accountMessage('uiDeveloperMode',"Developer Mode")}</span><input type="checkbox" role="switch" checked={dev} onChange={event=>toggleDeveloper(event.target.checked)}/></label>
      {dev&&<div className="xc-list-row"><span>{accountMessage('uiDeveloperOptions',"Developer Options")}</span><button type="button" className="xc-button xc-secondary" onClick={developerPanel.show}>{accountMessage('uiOpenDeveloperOptions',"Open Developer Options")}</button></div>}
    </>}
    <div className="xc-list-row"><div><strong>{accountMessage('shDeleteAccount','Delete account')}</strong><p>{accountMessage('shDeleteHelp','Permanently remove your account and its data.')}</p></div>
      <button className="xc-button xc-secondary" type="button" onClick={()=>setDeleteText('')}>{accountMessage('shDeleteAccount','Delete account')}</button></div>
    {deleteText!==null&&<form className="xc-stack" onSubmit={event=>{
      event.preventDefault();setBusy(true);setNotice('');
      void (async()=>{await confirmIdentity();webAudio.stop();const result=await api('delete',{confirmation:deleteText});if(account?.id)await clearOfflineTracks(account.id).catch(()=>{});const signaled=await removeFolderPasskeys(result.removedCredentials,result.credentialCleanup);window.location.replace(!signaled&&result.credentialCleanup?'/passkey-cleanup#'+result.credentialCleanup:'/signin');})()
        .catch(error=>setNotice(localizedProblem(error.message))).finally(()=>setBusy(false));
    }}>
      <p>{accountMessage('shDeleteWarning','This revokes your sessions and removes your profile, account files, mail, and linked app data.')}</p>
      <label>{accountMessage('shDeleteConfirm','Enter @{name} to confirm').replace('{name}',profile.username)} <input value={deleteText} onChange={event=>setDeleteText(event.target.value)} autoComplete="off"/></label>
      <div className="xc-actions"><button type="button" className="xc-button xc-secondary" onClick={()=>setDeleteText(null)}>{accountMessage('cancel','Cancel')}</button>
        <button className="xc-button xc-primary" type="submit" disabled={busy||deleteText!==profile.username}>{accountMessage('shDeleteForever','Permanently delete account')}</button></div>
    </form>}
  </section></>;
  else content=<>
    <section className="xc-hero">
      <div><p className="xc-kicker">{accountMessage('personalAccount','Personal account')}</p><h2>{accountGreeting(profile.givenName)}</h2><p>@{profile.username}</p><TrustBadges verified={account.verified} admin={account.admin}/>
        <div><a className="xc-button xc-hero-button" href="/profile">{accountMessage('viewProfile','View profile')} <ArrowRight size={16}/></a></div></div>
      <div className="xc-avatar xc-hero-avatar">{picture?<img src={picture} alt=""/>:<UserRound size={43}/>}</div>
    </section>
    <section className="xc-shortcuts" aria-label={accountMessage('shShortcuts','Account shortcuts')}>
      {accountShortcuts().map(({id,label,description})=>{
        const [Icon,tint]=shortcutIcons[id];
        return <a className="xc-card xc-shortcut" key={id} href={'/'+id}>
          <span className={'xc-symbol '+tint}><Icon size={22}/></span><div><h2>{label}</h2><p>{description}</p></div><ChevronRight className="xc-arrow" size={19}/>
        </a>;
      })}
    </section>
    <section className="xc-card xc-pad xc-account-status"><div className="xc-row-head"><span className="xc-symbol xc-mint"><ShieldCheck size={22}/></span>
      <div><h2>{accountMessage('accountStatus','Account status')}</h2><p>{accountStatus(account.passkeys.length,account.emails.filter(email=>email.verified).length)}</p></div></div>
    </section>
  </>;

  return <WebAudioContext.Provider value={webAudio}><div className="xc-shell">
    <header className="xc-topbar"><button className="xc-icon-link xc-menu-toggle" aria-label={sidebar?accountMessage('shCloseSidebar','Close page sidebar'):accountMessage('shOpenSidebar','Open page sidebar')} aria-expanded={sidebar} onClick={()=>setSidebar(!sidebar)}><Menu size={23}/></button><Logo href="/dashboard"/><div className="xc-top-actions">{refreshing&&<span role="status" className="xc-nav-refresh"><LoaderCircle size={17} aria-hidden="true"/><span className="xc-sr">{accountMessage('refreshing','Refreshing…')}</span></span>}
      {webPlayback.playing&&webPlayback.track&&
        <button
          type="button"
          className="xc-icon-link xc-now-playing"
          aria-label={formatAccountMessage('uiBackName',{name:webPlayback.track.name})}
          title={formatAccountMessage('uiPlayingName',{name:webPlayback.track.name})}
          onClick={()=>{
            const libraryId=webAudio.requestReturn();

            if(!libraryId)return;

            if(!navigateDashboard(
              new URL(
                '/files?folder='+encodeURIComponent(libraryId),
                location.origin
              )
            )){
              setNotice(accountMessage('uiCouldNotReturnToThePlayingLibrary',"Could not return to the playing library."));
            }
          }}
        >
          <span className="xc-playing-wave" aria-hidden="true">
            <i/><i/><i/>
          </span>
        </button>}
      <a href="/settings" className="xc-icon-link" aria-label={accountMessage('shOpenSettings','Open settings')}><Settings size={20}/></a>
      <a href="/profile" className="xc-avatar" aria-label={accountMessage('shOpenProfile','Open profile')}>{picture?<img src={picture} alt=""/>:<UserRound size={19}/>}</a>
    </div></header>
    {sidebar&&<button className="xc-nav-backdrop" aria-label={accountMessage('shCloseSidebar','Close page sidebar')} onClick={()=>setSidebar(false)}/>}
    <aside className="xc-side" data-open={sidebar} ref={sidebarRef}>
      <nav aria-label={accountMessage('shSections','Account sections')}>{sections.map(([id,label,Icon])=><a key={id} href={'/'+id} aria-current={page===id?'page':undefined}><Icon size={19}/><span>{accountMessage(id==='items'?'trackedItems':id,label)}</span></a>)}
        {account.admin&&<a href="/admin" aria-current={page==='admin'?'page':undefined}><ShieldCheck size={19}/><span>{accountMessage('shAdmin','Administration')}</span></a>}
      </nav>
      <div className="xc-sidebar-account">
        <div className="xc-sidebar-account-row">
          <button type="button" className="xc-sidebar-profile" aria-expanded={switching} aria-controls={switching?'xc-other-accounts':undefined} onClick={()=>setSwitching(!switching)}>
            <span className="xc-avatar">{picture?<img src={picture} alt=""/>:<UserRound size={18}/>}</span><span>@{profile.username}</span>
          </button>
          {switching&&<SidebarAccounts key={account.id} add={addAccountHref(location.href,location.origin)} close={setSwitching}/>}
          <button type="button" className="xc-icon-link" aria-label={accountMessage('shSignOut','Sign out')} title={accountMessage('shSignOut','Sign out')}
            onClick={()=>{
      webAudio.stop();
      void api('logout',{}).then(async()=>{
        selectOfflineVaultOwner();
        if(account?.id)await clearOfflineTracks(account.id).catch(()=>{});
        window.location.assign('/signin');
      }).catch(error=>setNotice(localizedProblem(error.message)));
    }}><LogOut size={18}/></button>
        </div>
      </div>
    </aside>
    <main className="xc-main">
      <div className="xc-page-title"><h1>{title}</h1><p>{summary}</p></div>
      <WebUpdateNotice settings={page==='settings'}/>
      {notice&&<p className="xc-notice" role="status">{notice}</p>}
      <Activity
        key={'devices:'+playbackOwner+':'+offline}
        mode={!routePending&&!routeFailure&&page==='devices'
          ?'visible':'hidden'}
      >
        <DevicesPage/>
      </Activity>

      <Activity
        key={'apps:'+playbackOwner+':'+offline}
        mode={!routePending&&!routeFailure&&page==='apps'&&!backupRoute
          ?'visible':'hidden'}
      >
        {appsRoot}
      </Activity>

      <Activity
        key={'mail:'+playbackOwner}
        mode={!routePending&&!routeFailure&&page==='mail'
          ?'visible':'hidden'}
      >
        <MailPage account={account}/>
      </Activity>

      {offline&&<p role="status">{retryOffline?accountMessage('naStillOffline','Still offline. Reconnect and try again.'):accountMessage('offlineBanner','Offline · Uploads will wait for a connection')}{(/\bXCenterIDOffline\/1\b/.test(navigator.userAgent))&&<> · <a href="/files" data-xid-reconnect="" onClick={()=>setRetryOffline(false)}>{accountMessage('shReconnect','Reconnect')}</a></>}</p>}
      <Fragment key={account.id+':'+routeSnapshot}>{routePending?<Skeleton kind={skeletonKind(page)} label={formatAccountMessage('uiLoadingName',{name:title})}/>:routeFailure?<section className="xc-card xc-pad xc-stack"><p role="alert">{routeFailure}</p><button type="button" className="xc-button xc-secondary xc-self-start" onClick={()=>navigateDashboard(new URL(location.href),false)}>{accountMessage('tryAgain','Try again')}</button></section>:<>{content}{page==='dashboard'&&!sampleMode&&<TrackedItems compact openItems={()=>navigateDashboard(new URL('/items',location.origin))} offline={!!offline} key={account.id+':'+offline} request={api} colors={{ink:'var(--ink, currentColor)',muted:'var(--muted, currentColor)',line:'var(--line, #8888)',accent:'#4167c4'}}/>}</>}</Fragment>
    </main>
    <nav className="xc-bottom" aria-label={accountMessage('shMainScreens','Main screens')}>{[
      ['dashboard','Home',Home],['devices','Devices',Smartphone],['apps','Apps',Grid2X2],['files','Files',FolderOpen],['mail','Mail',Mail],
    ].map(([id,label,Icon])=>{const ItemIcon=Icon as typeof UserRound;const selected=id===primaryTabFor(page);return <a key={String(id)} data-xid-tab={String(id)} href={'/'+id} aria-current={selected?'page':undefined}><ItemIcon size={22}/><span>{accountMessage(id==='dashboard'?'home':String(id),String(label))}</span></a>;})}</nav>
    {dev&&developerPanel.open&&renderScreenshots&&<ScreenshotGallery close={()=>setRenderScreenshots(false)}/>}
    {startupPanels}
  </div></WebAudioContext.Provider>;
}
