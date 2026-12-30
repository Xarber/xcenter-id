import {initialSessionView,nextSessionView} from './session-view';
import {sessionProbe} from './session-probe';
import {editReplay} from './preview-continuity';
import {recoverSessionOutbox} from './session-outbox';
import {resetUnavailable,validOfflineSession} from './reset-file-scope';
import {portraitSource,savedAccount} from './saved-account';
import SavedAccountPortrait from './SavedAccountPortrait';
import {flush} from './pending-uploads';
import {syncMailboxDrafts} from './pending-mail';
import {flushReminders} from './pending-reminders';
import {journalFor} from './pending-directory';
import {flushEdits} from './pending-edits';
import {offlineEditsSynced} from './offline-edit-events';
import {markStaleCopies,refreshStaleCopies,watchChangedCopies} from './offline-copy-refresh';
import TrackedItems from './TrackedItems';
import AccountNotifications from './AccountNotifications';
import {notificationPath} from './account-alerts';
import {DirectoryViewport,useCompactEditor} from './DirectoryViewport';
import DirectoryPage from './DirectoryPage';
import {startDirectoryRefresh,scheduleOfflineExpiry} from './offline-file-index';
import OfflineMusicHome from './OfflineMusicHome';
import {addNetworkStateListener,getNetworkStateAsync} from 'expo-network';
import {nativeUploadStore,hasNativeOfflineStore,activeOfflineOwner,clearNativeDownloads,nativeOfflineTracks,readNativeDashboardRead,saveNativeDashboardRead,type DeviceOfflineTrack} from './native-offline-music';
import DavSettings from './DavSettings';
import {isAuthenticationCallback} from './native-callback';
import {parseDesktopLink,isSignInLink,isBrowserAuthorization} from './deep-links';
import ContainerPreferences from './ContainerPreferences';
import {clearInterruptedPhotoImports} from './native-files';
import {useDialog} from './dialog-model';
import {UpdateProvider} from './NativeUpdateControl';
import NativeUpdateDiagnostics from './NativeUpdateDiagnostics';
import {
  invalidateShareUploadSession,
  provisionShareUploadSession
} from './share-upload-session';
import {developerModeKey,useDeveloperPanel} from './developer-panel';
import { dashboardThemes } from './native-surfaces';
import ReleaseNotes from './ReleaseNotes';
import {currentRelease,onboardingKey,releaseAnnouncement,releaseByVersion,releaseBaselineKey,releaseBaselineSnapshot,savedReleaseBaseline,seenReleaseKey} from './release-info';
import SignInGroups from './SignInGroups';
import SignInSky from './SignInSky';
import {useSignInViewport} from './use-sign-in-viewport';
import {StatusBar} from 'react-native';
import Animated, {Easing, FadeIn, ReduceMotion} from 'react-native-reanimated';
import {introduction} from './introduction';
import {parsePreferences,preferencesKey} from './preferences';
import {DisplayPreferences,SettingsList} from './NativeSettings';
import {setAccountLanguage,formatAccountMessage,localizedProblem} from './account-locale';
import NativeSupport from './NativeSupport';
import { accountMessage } from './account-locale';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { openBrowserAsync } from 'expo-web-browser';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useReducer, type ComponentProps } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, BackHandler, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useColorScheme, useWindowDimensions } from 'react-native';
import { Tabs, ScreenStack, ScreenStackItem } from 'react-native-screens';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DrawerLayout, { DrawerPosition, DrawerType, type DrawerLayoutMethods } from 'react-native-gesture-handler/ReanimatedDrawerLayout';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AccountEntry } from '@authnjs/expo';
import { sample } from './sample';
import NativeFileStack from './NativeFileStack';
import MusicIndicator from './MusicIndicator';
import {
  usePersistentMusic,
  type MusicReturnRequest
} from './native-music';
import IncomingFileShare from './IncomingFileShare';
import NativeSections, { type NativeSection } from './NativeSections';
import AppBackups from './AppBackups';
import {
  isPrimaryTab,primaryTabFor,nativeRoute,nativeRouteKey,
  sidebarNativeRoutes,nativeDetailTitles,
  createNativeTabState,selectNativeTab,
  replaceNativeTabStack,pushActiveTabRoute,
  dismissActiveTabRoute,
  type NativeDetail,type NativeRoute,type PrimaryTab
} from './native-navigation';
import { AccountRequestError, setNativeOfflineSession, previewNativeDashboardRead, accountHost, cleanupNativePasskeys, nativePasskeySession, nativeRequest, nativeReauthenticate, readStoredAccounts, saveStoredAccounts, type StoredAccount } from './native-account';
import type {Account} from './web-account';

type Icon = ComponentProps<typeof Ionicons>['name'];
const pages = [
  ['dashboard','Home','home-outline'],['profile','Profile','id-card-outline'],
  ['devices','Devices','phone-portrait-outline'],['device-signin','Device sign-in','qr-code-outline'],['security','Sign-in & security','key-outline'],
  ['apps','Apps','apps-outline'],['permissions','Permissions','shield-checkmark-outline'],
  ['storage','Data usage','server-outline'],['files','Files','folder-open-outline'],['friends','Friends','people-outline'],['items','Tracked items','location-outline'],['contacts','Contacts','book-outline'],['calendar','Calendar','calendar-outline'],['mail','Mail','mail-outline'],
  ['mail-clients','Internet Accounts','mail-open-outline'],['settings','Settings','settings-outline'],['support','Support','help-circle-outline'],['admin','Administration','shield-outline'],['developer','Developer apps','code-slash-outline'],
] as const satisfies ReadonlyArray<readonly [string,string,Icon]>;
const primaryTabs = [
  ['dashboard', 'house', require('../assets/native-tabs/home-outline.png')],
  ['devices', 'iphone', require('../assets/native-tabs/phone-portrait-outline.png')],
  ['apps', 'square.grid.2x2', require('../assets/native-tabs/apps-outline.png')],
  ['files', 'folder', require('../assets/native-tabs/folder-open-outline.png')],
  ['mail', 'envelope', require('../assets/native-tabs/mail-outline.png')],
] as const;
const sidebarPages = [
  'dashboard', 'devices', 'apps', 'files', 'mail',
  'profile', 'security', 'permissions', 'storage', 'friends', 'items', 'calendar', 'contacts', 'settings', 'admin',
] as const;
const navigationLabel=(id:string,label:string)=>accountMessage(({dashboard:'home','mail-clients':'shInternetAccounts',support:'shSupport',items:'trackedItems'} as Record<string,string>)[id]??id,label);
const pageById = Object.fromEntries(pages.map(page => [page[0], page])) as Record<(typeof pages)[number][0], (typeof pages)[number]>;


const copy:Record<string,string> = {
  dashboard:'Review your passkeys, profile, and connected apps.', profile:'Edit your photo, name, birthday, and email.',
  'device-signin':'Use a QR code or enter the code shown on your other device.',
  devices:'Review active sessions and sign out other devices.', security:'Manage enrolled passkeys and security keys.',
  apps:'Review connected apps and open the developer portal.', permissions:'Choose what each app can access.',
  storage:'Review file storage used by your account.', files:'Upload, download, and manage private files.',
  items:'Find your items and manage sharing and alerts.',
  friends:'Manage invitations and shared files.',
  mail:'Read and send mail from your mailbox.', settings:'Manage your X-Center ID experience.',developer:'Register and manage your integrations.',support:'Send feedback or get help.',admin:'Manage accounts and support requests.',
};


function NativeAccount() {
  const showDialog=useDialog();
  const [reducedMotion,setReducedMotion]=useState(true);
  useEffect(()=>{void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);const subscription=AccessibilityInfo.addEventListener('reduceMotionChanged',setReducedMotion);return ()=>subscription.remove();},[]);
  const systemTheme=useColorScheme();
  const [preferences,setPreferences]=useState(()=>parsePreferences(null));
  const drawer=useRef<DrawerLayoutMethods|null>(null);
  const [otaDiagnostics,setOtaDiagnostics]=useState(false);
  const [sidebarOpen,setSidebarOpen]=useState(false);
  const [fileDepth,setFileDepth]=useState(1);
  const [filePreviewVisible,setFilePreviewVisible]=useState(false);
  const [sharedUploadRevision,setSharedUploadRevision]=useState(0);
  const {width:windowWidth,height:windowHeight,fontScale}=useWindowDimensions();
  const closeSidebar=()=>drawer.current?.closeDrawer();
  useEffect(()=>{
    if(!sidebarOpen)return;
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{
      drawer.current?.closeDrawer();
      return true;
    });
    return ()=>subscription.remove();
  },[sidebarOpen]);
  const [switching,setSwitching]=useState(false);
  const [switchError,setSwitchError]=useState('');
  useEffect(()=>{if(!switching)setSwitchError('');},[switching]);
  const [deleteName,setDeleteName]=useState<string|null>(null);
  const [stored,setStored]=useState<StoredAccount[]>([]);
  const storedRef=useRef<StoredAccount[]>([]);
  const cacheGeneration=useRef(0);
  const activeRef=useRef<string|null>(null);
  const setStoredAccounts=(value:StoredAccount[])=>{storedRef.current=value;setStored(value);};
  setAccountLanguage(preferences.language);
  useEffect(()=>{void AsyncStorage.getItem(preferencesKey).then(raw=>{const value=parsePreferences(raw);setAccountLanguage(value.language);setPreferences(value);});},[]);
  function preference(value:typeof preferences){setAccountLanguage(value.language);setPreferences(value);void AsyncStorage.setItem(preferencesKey,JSON.stringify(value));}
  const dark=preferences.theme==='dark'||preferences.theme==='system'&&systemTheme==='dark';
  const colors=dashboardThemes[dark?'dark':'light'];
  type DashboardPage=(typeof pages)[number][0];
  type DashboardRoute=NativeRoute<DashboardPage>;

  const [{token,generation},setToken]=useReducer(nextSessionView,initialSessionView);
  const [account,setAccount]=useState<Account|null>(null);
  const [refreshing,setRefreshing]=useState(false);
  const [offline,setOffline]=useState<{token:string;owner?:string;expires?:number;tracks:DeviceOfflineTrack[]}>();
  const [locked,setLocked]=useState(false);

  const navigationScope=
    token&&account&&!locked?token:null;

  const initialNavigation=()=>
    createNativeTabState<DashboardPage>(tab=>tab);

  const [scopedNavigation,setScopedNavigation]=useState(
    ()=>({
      scope:null as string|null,
      value:initialNavigation()
    })
  );

  const navigation=
    scopedNavigation.scope===navigationScope
      ?scopedNavigation.value:initialNavigation();

  const selectedTab=navigation.selected;
  const routes=navigation.stacks[selectedTab];
  const route=routes[routes.length-1];
  const tab=pageById[route.page];

  const scopeRef=useRef(navigationScope);
  scopeRef.current=navigationScope;

  const tabRef=useRef(selectedTab);
  tabRef.current=selectedTab;

  const navigationRef=useRef(navigation);
  navigationRef.current=navigation;

  function updateNavigation(
    update:(value:typeof navigation)=>typeof navigation
  ){
    const scope=navigationScope;

    setScopedNavigation(current=>{
      if(scope!==scopeRef.current)return current;

      const value=current.scope===scope
        ?current.value:initialNavigation();

      const next=update(value);

      if(next===value&&current.scope===scope)
        return current;

      return {scope,value:next};
    });
  }

  useLayoutEffect(()=>{
    setScopedNavigation(current=>
      current.scope===navigationScope
        ?current
        :{
          scope:navigationScope,
          value:initialNavigation()
        }
    );

    setFileDepth(1);
    setFilePreviewVisible(false);
  },[navigationScope]);

  function selectTab(id:PrimaryTab){
    updateNavigation(current=>
      selectNativeTab(current,id)
    );
  }

  function setRoutes(value:DashboardRoute[]){
    updateNavigation(current=>
      replaceNativeTabStack(current,value)
    );
  }

  // Explicit secondary/sidebar destinations still open
  // their intended route. Primary bottom-tab selection
  // resumes the previous stack instead of resetting it.
  const setTab=(
    page:(typeof pages)[number],
    client?:string
  )=>{
    if(isPrimaryTab(page[0])&&!client){
      selectTab(page[0]);
      return;
    }

    setRoutes(
      sidebarNativeRoutes(
        page[0],primaryTabFor(page[0]),client
      )
    );
  };

  function resetNavigation(){
    updateNavigation(()=>initialNavigation());
  }

  const pushTab=(
    page:(typeof pages)[number],
    client?:string
  )=>{
    if(
      isPrimaryTab(page[0])&&
      !(page[0]==='apps'&&client)
    ){
      setTab(page,client);
      return;
    }

    pushRoute(nativeRoute(page[0],client));
  };

  function pushRoute(
    next:DashboardRoute,
    from?:string,
    owner=selectedTab
  ){
    updateNavigation(current=>
      pushActiveTabRoute(current,owner,next,from)
    );
  }

  function popTab(
    id:string,
    count:number,
    owner=selectedTab
  ){
    updateNavigation(current=>
      dismissActiveTabRoute(current,owner,id,count)
    );
  }

  useEffect(()=>{
    if(
      selectedTab==='files'||
      routes.length<2||
      sidebarOpen
    )return;

    const subscription=BackHandler.addEventListener(
      'hardwareBackPress',()=>{
        if(tabRef.current!==selectedTab)return false;

        popTab(nativeRouteKey(route),1,selectedTab);
        return true;
      }
    );

    return ()=>subscription.remove();
  },[routes,selectedTab,sidebarOpen]);

  const nativeTabProvenance=useRef(0);

  const music=usePersistentMusic(
    token&&account&&!locked?token:null
  );

  const [musicReturn,setMusicReturn]=
    useState<MusicReturnRequest|null>(null);

  const musicReturnNonce=useRef(0);

  useEffect(()=>{
    setMusicReturn(null);
  },[token,locked]);
  const [emailLock,setEmailLock]=useState(false);
  const [loading,setLoading]=useState(true);
  const [pending,setPending]=useState(false);
  const [pendingAction,setPendingAction]=useState<'passkey'|'signup'|'qr'>('passkey');
  const [intro,setIntro]=useState(false);
  const [releaseNotes,setReleaseNotes]=useState<string|null>(null);
  const [releaseBaseline,setReleaseBaseline]=useState<string|null>(null);
  const [releaseRows,setReleaseRows]=useState<string[][]>([]);
  const [startup,setStartup]=useState<{onboarded:string|null;seen:string|null}|null>(null);
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  const [incomingVersion,setIncomingVersion]=useState<string|null>(null);
  const [incomingPublicLink,setIncomingPublicLink]=useState<string|null>(null);
  const lastPublicLink=useRef<{value:string;time:number}|null>(null);
  const [entryBusy,setEntryBusy]=useState(false);
  const [introStep,setIntroStep]=useState(0);
  const [developer,setDeveloper]=useState(false);
  const developerPanel=useDeveloperPanel();
  useEffect(()=>{void AsyncStorage.getItem(developerModeKey).then(value=>setDeveloper(value==='on')).catch(()=>{});},[]);
  useEffect(()=>{
    if(tab[0]!=='settings'||!foreground)developerPanel.hide();
  },[tab,foreground,developerPanel.hide]);
  function toggleDeveloper(enabled:boolean){
    setDeveloper(enabled);
    if(!enabled)setSampleMode(false);
    void AsyncStorage.setItem(developerModeKey,enabled?'on':'off').catch(()=>{});
  }
  const [sampleMode,setSampleMode]=useState(false);
  const [error,setError]=useState('');
  const [releaseBack,setReleaseBack]=useState<string|null>(null);

  useEffect(()=>{
    let live=true;
    void Promise.all([AsyncStorage.getItem(onboardingKey),AsyncStorage.getItem(seenReleaseKey),AsyncStorage.getItem(releaseBaselineKey)]).then(([onboarded,seen,baseline])=>{
      if(live){setStartup({onboarded,seen});setReleaseBaseline(savedReleaseBaseline(seen,baseline));}
    }).catch(()=>{if(live)setStartup({onboarded:null,seen:null});});
    return ()=>{live=false;};
  },[]);
  useEffect(()=>{
    const update=(url:string)=>{
      // Authentication responses belong to the active
      // AuthSession transaction, not the dashboard router.
      if(isAuthenticationCallback(url))return;

      const linkedRelease=/^(?:authnjs-dashboard|xcenter-id):\/\/(?:\/)?changelog\/((?:authnjs-)?\d+\.\d+\.\d+)$/.exec(url)?.[1];

      if(linkedRelease&&releaseByVersion(linkedRelease)){
        setIncomingVersion(linkedRelease);
        return;
      }

      if(url.toLowerCase().startsWith('xcenter-id:')){
        const parsed=parseDesktopLink(url);
        if(!parsed)return;

        const now=Date.now();
        const previous=lastPublicLink.current;

        if(previous?.value===parsed.href&&now-previous.time<1500)
          return;

        lastPublicLink.current={value:parsed.href,time:now};
        setIncomingPublicLink(parsed.href);
        return;
      }

      // Never send the existing private callback URLs
      // through the public navigation handler.
      const version=/^authnjs-dashboard:\/\/(?:\/)?changelog\/((?:authnjs-)?\d+\.\d+\.\d+)$/.exec(url)?.[1];
      if(version&&releaseByVersion(version))setIncomingVersion(version);
    };
    void Linking.getInitialURL().then(value=>{if(value)update(value);}).catch(()=>{});
    const subscription=Linking.addEventListener('url',event=>update(event.url));
    const visibility=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return ()=>{subscription.remove();visibility.remove();};
  },[]);
  useEffect(()=>{
    if(loading||pending||entryBusy||locked||!foreground||!startup)return;
    if(incomingVersion){
      setReleaseNotes(incomingVersion);setIncomingVersion(null);setStartup(null);return;
    }
    if(!account?.profile)return;
    if(!startup.onboarded)setIntro(true);
    else{
      const rows=releaseAnnouncement(startup.seen);
      if(rows.length){setReleaseRows(rows);setReleaseNotes('latest');}
    }
    setStartup(null);
  },[loading,pending,entryBusy,locked,foreground,startup,incomingVersion,account?.profile]);
  useEffect(()=>{
    if(!loading&&!pending&&foreground&&incomingVersion&&!startup){
      setReleaseNotes(incomingVersion);setIncomingVersion(null);
    }
  },[loading,pending,foreground,incomingVersion,startup]);
  useEffect(()=>{
    if(!incomingPublicLink||
       loading||pending||entryBusy||locked||
       !foreground||!token||!account?.profile||
       startup||intro||releaseNotes)return;

    const url=parseDesktopLink(incomingPublicLink);

    setIncomingPublicLink(null);

    if(!url)return;

    closeSidebar();

    if(isSignInLink(url)){
      if(isBrowserAuthorization(url)){
        showDialog(
          accountMessage('naSignInRequested','Sign-in requested'),
          accountMessage('naReviewBrowser','Review this authorization request in your browser.'),
          [
            {text:accountMessage('cancel','Cancel'),style:'cancel'},
            {text:accountMessage('naReviewRequest','Review request'),onPress:()=>{
              void openBrowserAsync(url.href).catch(()=>{
                setError(accountMessage('naAuthOpenFailed','Could not open the authorization request.'));
              });
            }}
          ]
        );
        return;
      }

      const page=pages.find(candidate=>candidate[0]==='device-signin')!;

      if(url.pathname==='/device'&&!url.searchParams.has('code')){
        setTab(page);
        return;
      }

      const request=url.pathname==='/device'
        ?{code:url.searchParams.get('code')}
        :{target:url.pathname};

      const requestAccount=token;
      const requestLink=url.href;

      // Load an authenticated, session-bound review.
      // Approval still requires an explicit user decision.
      void nativeRequest('device/review',requestAccount,request)
        .then(review=>{
          if(activeRef.current!==requestAccount||
             lastPublicLink.current?.value!==requestLink)return;

          setRoutes([
            ...sidebarNativeRoutes('device-signin','devices'),
            {
              ...nativeRoute('device-signin'),
              detail:{kind:'device-review',review}
            }
          ]);
        })
        .catch(()=>{
          if(activeRef.current===requestAccount&&
             lastPublicLink.current?.value===requestLink)
            setError(accountMessage('naLinkExpired','This sign-in request could not be opened or has expired.'));
        });

      return;
    }

    const pageId=url.pathname==='/'?'dashboard':url.pathname.slice(1);
    const page=pages.find(candidate=>candidate[0]===pageId);

    if(page&&!url.search){
      setTab(page);
      return;
    }

    if(pageId==='changelog'){
      setReleaseNotes('history');
      return;
    }

    // Deep folder and documentation routes remain available
    // in the browser until equivalent native routes are added.
    showDialog(
      accountMessage('naOpenPage','Open X-Center ID page'),
      accountMessage('naOpenInBrowser','This page needs to open in your browser.'),
      [
        {text:accountMessage('cancel','Cancel'),style:'cancel'},
        {text:accountMessage('naOpenPageButton','Open page'),onPress:()=>{
          void openBrowserAsync(url.href).catch(()=>{
            setError(accountMessage('naPageFailed','Could not open this page.'));
          });
        }}
      ]
    );
  },[
    incomingPublicLink,loading,pending,entryBusy,locked,
    foreground,token,account?.profile,startup,intro,releaseNotes
  ]);

  function acknowledge(){
    void AsyncStorage.multiSet([[seenReleaseKey,currentRelease.version],[releaseBaselineKey,releaseBaselineSnapshot(releaseBaseline)]]).catch(()=>{});
  }
  function dismissIntro(){
    setIntro(false);
    void AsyncStorage.multiSet([[onboardingKey,'complete'],[seenReleaseKey,currentRelease.version]]).catch(()=>{});
  }
  function openRelease(mode:string|null){
    if(releaseNotes==='latest')acknowledge();
    setReleaseBack(releaseNotes==='history'&&mode!=='history'?releaseNotes:null);
    setReleaseNotes(mode);
  }
  async function remember(value:string|null,entries:StoredAccount[]){
    if(activeRef.current!==value)
      invalidateShareUploadSession();

    await saveStoredAccounts({active:value,entries});
    cacheGeneration.current++;
    activeRef.current=value;
    setStoredAccounts(entries);
  }
  async function forget(value:string){
    if(activeRef.current!==value)return;
    const owner=await activeOfflineOwner(value);
    const savedOwner=owner??storedRef.current.find(entry=>entry.token===value)?.id;
    if(savedOwner)await clearNativeDownloads(savedOwner,value).catch(()=>{});
    if(activeRef.current!==value)return;
    setOffline(undefined);
    setNativeOfflineSession(undefined);
    await remember(null,storedRef.current.filter(entry=>entry.token!==value));
    closeSidebar();setSidebarOpen(false);setSwitching(false);setAccount(null);setToken(null);setLocked(false);resetNavigation();developerPanel.hide();setSampleMode(false);
  }
  async function load(value:string,select=false,signal?:AbortSignal){
    const expire=async()=>{
        const inactive=storedRef.current.map(item=>item.token===value?{...item,sessionExpiresAt:0}:item);
        if(activeRef.current!==value){
          if(select&&inactive.some(item=>item.token===value))await remember(activeRef.current,inactive);
          return;
        }
        cacheGeneration.current++;
        setNativeOfflineSession(undefined);
        invalidateShareUploadSession();
        setAccount(null);setToken(null);setOffline(undefined);
        // An intermediate access denial must not erase unsent uploads.
        // Leave this entry inactive until an online check succeeds.
        activeRef.current=null;
        await remember(null,inactive);
        resetNavigation();
    };
    const result=await sessionProbe(
      attempt=>nativeRequest('me',value,undefined,'GET',attempt,true),expire,signal);
    if(signal?.aborted)return;
    if(!select&&activeRef.current!==value)return;
    cacheGeneration.current++;
    if(result.locked){
      setNativeOfflineSession(undefined);
      setOffline(undefined);
      const owner=await activeOfflineOwner(value);
      const savedOwner=owner??storedRef.current.find(entry=>entry.token===value)?.id;
      if(savedOwner)await clearNativeDownloads(savedOwner,value).catch(()=>{});
      invalidateShareUploadSession();

      const inactive=storedRef.current.map(item=>item.token===value?{...item,sessionExpiresAt:0}:item);
      if(select||activeRef.current===value)await remember(value,inactive);
      closeSidebar();setSidebarOpen(false);setSwitching(false);
      setToken(value);setAccount(null);setLocked(true);setEmailLock(!!result.emailLocked);return;
    }
    if(!result.account){
      await expire();
      throw new Error(accountMessage('naExpiredSignIn','This sign-in expired. Sign in again.'));
    }
    const person=result.account.profile;
    const id=result.account.id??person?.username??value;
    const entry={id,token:value,name:person?[person.givenName,person.surname].join(' '):result.account.name,
      username:person?.username??'',hasPicture:!!person?.hasPicture,sessionExpiresAt:result.sessionExpiresAt};
    const existing=storedRef.current.find(item=>item.id===id||item.token===value);
    if(!existing&&storedRef.current.length>=3){
      if(select)void nativeRequest('logout',value,{}).catch(()=>{});
      throw new Error('Sign out of one account before adding another.');
    }
    const next=existing?storedRef.current.map(item=>item===existing?entry:item):[...storedRef.current,entry];
    if(existing&&existing.id!==id)throw new Error(accountMessage('naSwitchFailed','Could not switch accounts.'));
    if(existing&&existing.token!==value){
      const {nativeUploadStore,hasNativeOfflineStore,replaceNativeDownloadSession}=await import('./native-offline-music');
      const current=storedRef.current;
      const publish=async()=>{
        if(current!==storedRef.current||signal?.aborted)throw Error('Account changed.');
        await remember(value,next);
      };
      try{
        if(hasNativeOfflineStore())await recoverSessionOutbox(existing,{id:result.account.id,token:value},nativeUploadStore,
          ()=>replaceNativeDownloadSession(existing,entry,publish));
        else await publish();
      }catch{
        throw new Error(accountMessage('outboxRecoveryFailed','Could not transfer offline changes. Check free space and sign in again.'));
      }
      void nativeRequest('logout',existing.token,{},'POST',undefined,true).catch(()=>{});
    }else if(select||JSON.stringify(next)!==JSON.stringify(storedRef.current))await remember(value,next);
    const session=result.sessionExpiresAt?{token:value,owner:id,expires:result.sessionExpiresAt}:undefined;
    setNativeOfflineSession(session);
    if(session)void saveNativeDashboardRead(id,value,'me',{account:result.account,sessionExpiresAt:session.expires}).catch(()=>{});
    setOffline(undefined);setLocked(false);setToken(value);setAccount(result.account);

    if(person?.username)
      provisionShareUploadSession(value,person.username);
    else
      invalidateShareUploadSession();
  }
  useEffect(()=>{
    if(!offline?.expires)return;
    return scheduleOfflineExpiry(offline.expires,()=>{
      setNativeOfflineSession(undefined,true);
      setAccount(null);
      setToken(null);
      setOffline(prior=>prior?{token:prior.token,tracks:[]}:undefined);
    });
  },[offline?.token,offline?.expires]);

  useEffect(()=>{
    const owner=account?.id;
    if(!owner||offline||locked||!token)return;
    return startDirectoryRefresh(owner,
      (path,signal)=>nativeRequest(path,token,undefined,'GET',signal),
      async listing=>(await import('./native-offline-music')).saveNativeFileIndex(owner,token,listing),
      ()=>activeRef.current===token&&AppState.currentState==='active'&&
        (storedRef.current.find(item=>item.token===token)?.sessionExpiresAt??0)>Date.now(),
      async(signal,live)=>(await import('./native-offline-music')).refreshNativeLeases(owner,token,signal,live));
  },[account?.id,token,offline,locked]);
  const resumedEdits=useMemo(editReplay,[token,account?.id,offline,locked]);
  useEffect(()=>{
    const owner=account?.id;
    if(!owner||offline||locked||!token)return;
    let live=true;
    async function replay(){
      if(!live||!owner||!token||activeRef.current!==token)return;
      const {nativeUploadStore}=await import('./native-offline-music');
      const sendDirectory=(path:string,data?:object)=>{
        if(!live||activeRef.current!==token)throw new Error('Account changed.');
        return nativeRequest(path,token,data);
      };
      if(account?.canSendMail)void syncMailboxDrafts(owner,nativeUploadStore(owner,token),sendDirectory).catch(()=>{});
      void flushReminders(owner,nativeUploadStore(owner,token),sendDirectory).catch(()=>{});
      for(const kind of ['calendar','contacts'] as const)void journalFor(kind).flush(owner,nativeUploadStore(owner,token),sendDirectory).catch(()=>{});
      void flush(owner,nativeUploadStore(owner,token),(...args)=>{
        if(!live||activeRef.current!==token)throw new Error('Account changed.');
        return nativeRequest(args[0],token,args[1],args[2]);
      }).then(result=>{
        if(live&&result.completed)setSharedUploadRevision(value=>value+1);
        if(live&&result.failed)setError(accountMessage('outboxFailed','Some uploads are pending. Check storage and destination access.'));
      }).catch(()=>{});
      const edits=await flushEdits(owner,nativeUploadStore(owner,token),(...args)=>{
        if(!live||activeRef.current!==token)throw new Error('Account changed.');
        return nativeRequest(args[0],token,args[1],args[2]);
      });
      if(!live||activeRef.current!==token)return;
      resumedEdits.settle(edits.applied);
      if(edits.completed)setSharedUploadRevision(value=>value+1);
      markStaleCopies(owner,edits.applied);
      if(live&&edits.applied.length)offlineEditsSynced(edits.applied);
      if(live&&edits.copies)setError(accountMessage('offlineEditCopy','A file changed while you were offline, so your edit was saved as a separate copy.'));
      else if(live&&edits.failed)setError(accountMessage('offlineEditsPending','Some offline edits are still waiting to sync.'));
      await refreshDownloads();
    }
    const abort=new AbortController();
    const refreshDownloads=async()=>{
      if(!live)return;
      const device=await import('./native-offline-music');
      await refreshStaleCopies(owner,()=>device.nativeOfflineTracks(owner,token),
        copy=>device.downloadNativeTrack(owner,token,copy.folder,copy.id,false,()=>{},!!copy.favorite,copy.storage??'music',abort),
        ()=>live&&activeRef.current===token,()=>device.nativeDownloadRunning(owner));
    };
    const unsubscribe=watchChangedCopies(owner,refreshDownloads);
    const run=()=>void replay().catch(()=>{if(live)resumedEdits.settle([]);});
    run();const timer=setInterval(run,60000);
    return ()=>{live=false;unsubscribe();abort.abort();clearInterval(timer);};
  },[token,account?.id,offline,locked,resumedEdits]);
  async function openOffline(value:string,preloaded?:Awaited<ReturnType<typeof savedAccount>>){
    if(activeRef.current!==value)return;
    const generation=++cacheGeneration.current;
    const entry=storedRef.current.find(item=>item.token===value);
    const cached=entry?preloaded??await savedAccount(entry,readNativeDashboardRead):null;
    const expires=cached?.expires??entry?.sessionExpiresAt;
    const valid=entry&&validOfflineSession(value,activeRef.current,expires);
    const tracks=valid?await nativeOfflineTracks(entry.id,value).catch(()=>[]):[];
    if(activeRef.current!==value||generation!==cacheGeneration.current)return;
    if(!validOfflineSession(value,activeRef.current,expires)){
      setNativeOfflineSession(undefined,true);
      setAccount(null);setToken(null);setOffline({token:value,tracks:[]});
      return;
    }
    setNativeOfflineSession(entry&&expires?{token:value,owner:entry.id,expires}:undefined,true);
    if(entry&&cached?.account.id===entry.id){
      setToken(value);
      setAccount(cached.account);
    }

    setOffline({
      token:value,owner:entry?.id,expires,
      tracks:tracks.filter(track=>track.owner===entry?.id&&track.leaseExpiresAt>Date.now())
    });
  }
  useEffect(()=>{
    void readStoredAccounts().then(async saved=>{
      setStoredAccounts(saved.entries);activeRef.current=saved.active;
      if(!saved.active){invalidateShareUploadSession();return;}
      const entry=saved.entries.find(item=>item.token===saved.active);
      const cached=entry?await savedAccount(entry,readNativeDashboardRead):null;
      if(cached&&activeRef.current===saved.active){
        await openOffline(saved.active,cached);
        setRefreshing(true);
        setLoading(false);
      }
      const network=await getNetworkStateAsync().catch(()=>null);
      if(activeRef.current!==saved.active)return;
      if(network?.isConnected===false||network?.isInternetReachable===false){
        if(!cached)await openOffline(saved.active);
        return;
      }
      try{await load(saved.active);}
      catch(error){
        if(error instanceof AccountRequestError&&![502,503,504].includes(error.status))throw error;
        if(!cached&&activeRef.current===saved.active)await openOffline(saved.active);
      }
    }).catch(()=>setError(accountMessage('naRestoreFailed','Could not restore your session. Sign in to try again.')))
      .finally(()=>{setRefreshing(false);setLoading(false);});
  },[]);
  useEffect(()=>{
    if(loading||locked)return;
    const listener=addNetworkStateListener(network=>{
      const value=activeRef.current;
      if(!value)return;
      if(network.isConnected===false||network.isInternetReachable===false){
        if(!offline)void openOffline(value);
      }else if(offline&&network.isConnected){
        void load(value).catch(()=>{});
      }
    });
    return ()=>listener.remove();
  },[loading,locked,offline?.token]);
  useEffect(()=>{
    if(!token)return;
    const listener=AppState.addEventListener('change',state=>{
      if(state!=='active'||pending)return;
      const generation=cacheGeneration.current;
      void load(token).catch(error=>{
        if(!offline&&generation===cacheGeneration.current&&resetUnavailable(error))
          return openOffline(token);
      }).catch(()=>{});
    });
    return ()=>listener.remove();
  },[token,pending,offline?.token]);
  // An API outage can end without a connectivity event (Wi-Fi stayed up).
  useEffect(()=>{
    if(!offline||pending||loading||locked)return;
    const value=offline.token;
    let live=true;
    let controller:AbortController|undefined;
    const timer=setInterval(async()=>{
      if(controller||AppState.currentState!=='active'||activeRef.current!==value)return;
      const attempt=new AbortController();
      controller=attempt;
      const deadline=setTimeout(()=>attempt.abort(),10000);
      try{
        const network=await getNetworkStateAsync().catch(()=>null);
        if(!live||attempt.signal.aborted||network?.isConnected===false||network?.isInternetReachable===false)return;
        setRefreshing(true);
        await load(value,false,attempt.signal);
      }catch{
        // load handles explicit denial. Retry transport failures on the next tick.
      }finally{
        clearTimeout(deadline);
        controller=undefined;
        if(live)setRefreshing(false);
      }
    },60000);
    return ()=>{live=false;controller?.abort();clearInterval(timer);setRefreshing(false);};
  },[offline?.token,pending,loading,locked]);
  function finishAccountSelection(){
    closeSidebar();setSwitching(false);resetNavigation();developerPanel.hide();setSampleMode(false);
  }
  async function useSession(value:string){
    await load(value,true);
    finishAccountSelection();
  }
  async function switchSavedAccount(entry:StoredAccount){
    const active=activeRef.current;
    const entries=storedRef.current;
    const unavailable=accountMessage('naSwitchOffline','Reconnect to open this account.');
    const saved=await savedAccount(entry,readNativeDashboardRead);
    if(!saved)throw Error(unavailable);
    const tracks=await nativeOfflineTracks(entry.id,entry.token).catch(()=>[]);
    if(active!==activeRef.current||entries!==storedRef.current||!entries.includes(entry)||saved.expires<=Date.now())
      throw Error(unavailable);
    // Keep the older of the two deadlines even if the device restarts before
    // the next online session check. Never transfer an outbox between owners.
    const next=entries.map(item=>item===entry?{...item,sessionExpiresAt:saved.expires}:item);
    await remember(entry.token,next);
    if(!validOfflineSession(entry.token,activeRef.current,saved.expires)){
      setNativeOfflineSession(undefined,true);
      setAccount(null);setToken(null);setOffline({token:entry.token,tracks:[]});
      return;
    }
    const session={token:entry.token,owner:entry.id,expires:saved.expires};
    setNativeOfflineSession(session,true);
    setOffline({...session,tracks:tracks.filter(track=>track.owner===entry.id&&track.leaseExpiresAt>Date.now())});
    setToken(entry.token);setAccount(saved.account);setLocked(false);setEmailLock(false);
    finishAccountSelection();
  }
  async function selectAccount(value:string){
    if(pending)return;
    const saved=storedRef.current.find(item=>item.token===value);
    if(!offline&&saved?.username&&saved.sessionExpiresAt!==undefined&&saved.sessionExpiresAt<=Date.now())
      return signIn(false,true,false,saved.username);
    const report=switching?setSwitchError:setError;
    setPending(true);report('');
    try{
      if(offline&&saved)await switchSavedAccount(saved);
      else try{await useSession(value);}
      catch(error){
        if(!saved||!resetUnavailable(error))throw error;
        await switchSavedAccount(saved);
      }
    }
    catch(error){
      if(error instanceof AccountRequestError&&(error.status===401||error.status===403)){
        report(accountMessage('naExpiredSignIn','This sign-in expired. Sign in again.'));
      }else report(error instanceof Error?localizedProblem(error.message):accountMessage('naSwitchFailed','Could not switch accounts.'));
    }
    finally{setPending(false);}
  }
  async function signIn(signUp=false,adding=false,qr=false,username?:string){
    if(pending||storedRef.current.length>=3&&!locked&&!username)return;
    setPendingAction(qr?'qr':signUp?'signup':'passkey');
    setPending(true);setError('');
    try {
      const value=await nativePasskeySession(signUp,adding,qr,username);
      if(value)await useSession(value);
    } catch(failure){
      setError(failure instanceof Error?localizedProblem(failure.message):accountMessage('naSignInFailed','Could not sign in.'));
    } finally {setPending(false);}
  }
  async function signOut(){
    if(!token||pending)return;
    invalidateShareUploadSession();
    setPending(true);setError('');
    try {await nativeRequest('logout',token,{});await forget(token);}
    catch(failure){
      if(failure instanceof AccountRequestError&&failure.status===403)await forget(token);
      else setError(accountMessage('naSignOutFailed','Could not sign out. Try again when you are online.'));
    } finally {setPending(false);}
  }
  async function deleteAccount(){
    if(!token||!account?.profile||deleteName!==account.profile.username)return;
    setPending(true);setError('');
    try{
      if(!await nativeReauthenticate(token))return;
      const result=await nativeRequest('delete',token,{confirmation:deleteName});
      await cleanupNativePasskeys(result.credentialCleanup);
      await forget(token);setDeleteName(null);
    }catch(failure){setError(failure instanceof Error?localizedProblem(failure.message):accountMessage('naDeleteFailed','Could not delete the account.'));}
    finally{setPending(false);}
  }
  async function openPasskeyEnrollment(){
    try {await openBrowserAsync(accountHost+'/security');if(token)await load(token);}
    catch{setError(accountMessage('naEnrollFailed','Could not open secure passkey enrollment.'));}
  }
  function action(label:string,icon:Icon,press:()=>void){
    return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} disabled={pending} style={({pressed})=>[
      styles.button,{backgroundColor:colors.soft,opacity:pressed || pending ? 0.65 : 1},
    ]}><Ionicons name={icon} size={18} color={colors.accent}/>
      <Text style={{color:colors.accent,fontWeight:'700',flexShrink:1}}>{label}</Text></Pressable>;
  }
  function accountRows(entries:StoredAccount[]){
    return <View style={{gap:8}}>
      {entries.map(entry=><Pressable key={entry.id} accessibilityRole="button" disabled={pending}
        accessibilityLabel={entry.username?entry.name+', @'+entry.username:entry.name} onPress={()=>void selectAccount(entry.token)}
        style={({pressed})=>({minHeight:48,flexDirection:'row',alignItems:'center',gap:10,opacity:pressed ? .65 : 1})}>
        <SavedAccountPortrait entry={entry} color={colors.accent}/>
        <View style={{flex:1,minWidth:0}}><Text numberOfLines={1} style={{fontWeight:'700',color:colors.ink}}>{entry.name}</Text>
          {!!entry.username&&<Text numberOfLines={1} style={{color:colors.muted}}>@{entry.username}</Text>}</View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
      </Pressable>)}
      {stored.length<3&&!(switching&&switchError&&offline)&&(!offline?action(accountMessage('uiAddAnotherAccount',"Add another account"),'add-outline',()=>void signIn(false,true)):
        <Text style={{color:colors.muted}}>{accountMessage('naAddOffline','Reconnect to add another account.')}</Text>)}
    </View>;
  }
  const activePortrait=account?.profile?.hasPicture&&token
    ?portraitSource(account.profile.avatar,accountHost,token,!!offline):undefined;
  const signedOut=!loading&&!locked&&(!token||!account);
  const compactEntry=windowHeight<600||fontScale>1.3;
  const editingLandscape=useCompactEditor(Platform.OS==='ios'&&!signedOut&&windowHeight<520&&
    (route.page==='calendar'||route.page==='contacts'));
  const signInView=useSignInViewport(signedOut&&!stored.length,reducedMotion);
  if(offline&&!account&&!locked&&!loading)return <SafeAreaView style={[styles.screen,{backgroundColor:colors.background}]}>
    <OfflineMusicHome token={offline.token} owner={offline.owner} expires={offline.expires} tracks={offline.tracks} colors={colors}
      reconnect={()=>void load(offline.token).catch(()=>setError(accountMessage('naStillOffline','Still offline. Reconnect and try again.')))}
      forget={()=>void forget(offline.token).catch(()=>setError(accountMessage('naRemoveOfflineFailed','Could not remove the offline session.')))}/>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger,padding:16}}>{error}</Text>}
  </SafeAreaView>;
  if(intro)return <SafeAreaView style={[styles.screen,{backgroundColor:colors.background}]}>
    <ScrollView contentContainerStyle={[styles.content,styles.tour]}>
      <Image source={require('../public/assets/branding/xcenter-id-192.png')} accessibilityLabel="X-Center ID" style={styles.tourLogo}/>
      <Animated.View style={{gap:12}} key={introStep} entering={FadeIn.duration(180).easing(Easing.bezier(.23,1,.32,1)).reduceMotion(ReduceMotion.System)}>
        <Ionicons name={(['person-circle-outline','apps-outline','shield-checkmark-outline','code-slash-outline'] as const)[introStep]} size={35} color={colors.accent}/>
        <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{accountMessage('inStep','Step {current} of {total}').replace('{current}',String(introStep+1)).replace('{total}',String(introduction.length))}</Text>
        <Text accessibilityRole="header" style={[styles.title,{color:colors.ink}]}>{introduction[introStep].title}</Text>
        <Text style={{color:colors.muted,fontSize:17,lineHeight:25}}>{introduction[introStep].description}</Text>
      </Animated.View>
      <View aria-hidden style={{flexDirection:'row',gap:6}}>{introduction.map((step,index)=><View key={step.title}
        style={{flex:1,height:4,borderRadius:6,backgroundColor:index<=introStep?colors.accent:colors.line}}/>)}</View>
      <View style={styles.preferenceChoices}>
        {action(accountMessage('inSkip','Skip'),'close-outline',dismissIntro)}
        {introStep>0&&action(accountMessage('shBack','Back'),'arrow-back-outline',()=>setIntroStep(introStep-1))}
        {action(introStep===introduction.length-1?accountMessage('inOpenApp','Open app'):accountMessage('shContinue','Continue'),'arrow-forward-outline',()=>introStep===introduction.length-1?dismissIntro():setIntroStep(introStep+1))}
      </View>
    </ScrollView>
  </SafeAreaView>;
  const showTabs=!!(token && account && !locked);
  const renderBody=(
    screenRoute:DashboardRoute=route,
    owner:PrimaryTab=selectedTab,
    screenActive=true,
    hasStackTitle=false
  )=>{
    const tab=pageById[screenRoute.page];
    const directory=Platform.OS==='ios'&&!signedOut&&(tab[0]==='calendar'||tab[0]==='contacts');
    const ScreenScroll=directory?DirectoryViewport:ScrollView;
    return <ScreenScroll {...directory?{active:screenActive,reducedMotion}:{}}
    contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content,signedOut&&styles.signInContent]} keyboardShouldPersistTaps="handled"
    {...signInView.viewport} automaticallyAdjustKeyboardInsets={Platform.OS==='ios'&&!signedOut}
    keyboardDismissMode={Platform.OS==='ios'?'interactive':signedOut?'on-drag':'none'}>
        {loading?<ActivityIndicator accessibilityLabel={accountMessage('naOpening','Opening account')}/>:locked&&token?
          <View style={[styles.card,{backgroundColor:colors.panel,borderColor:colors.line,borderWidth:1}]}>
            <Text accessibilityRole="header" style={[styles.title,{color:colors.ink}]}>{accountMessage('shLocked','Account locked')}</Text>
            {emailLock&&action(accountMessage('shUnlock',"Unlock with a passkey"),'finger-print',()=>void signIn(false,false,false,storedRef.current.find(item=>item.token===token)?.username))}
            <NativeSupport token={token} colors={colors}/>
            {action(accountMessage('shCheckAgain',"Check again"),'refresh-outline',()=>void load(token).catch(()=>setError(accountMessage('naCheckFailed','Could not check your account.'))))}
            {action(accountMessage('shSignOut','Sign out'),'log-out-outline',()=>void signOut())}
          </View>:!token||!account?
          <View style={styles.signInGroup}>
          {stored.length>0?<View style={[styles.card,{backgroundColor:colors.panel}]}>
            <Text accessibilityRole="header" style={[styles.title,{color:colors.ink}]}>{accountMessage('shSelectAccount','Select an account')}</Text>
            {accountRows(stored)}
            {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
          </View>:
          <AccountEntry transparent={false} appearance={dark?'dark':'light'} compact={compactEntry}
            message={accountMessage} describeError={localizedProblem} submitButtonRef={signInView.submit}
            icon={(name,color)=><Ionicons accessible={false} name={({
              passkey:'finger-print',signup:'person-add-outline',qr:'qr-code-outline',back:'chevron-back',
              mail:'mail-outline',support:'chatbubble-ellipses-outline',
            } as const)[name]} size={19} color={color}/>}
            pending={pending} pendingAction={pendingAction} error={error}
            onSignIn={()=>void signIn()} onCreateAccount={()=>void signIn(true)} onOtherDevice={()=>void signIn(false,false,true)}
            onUsernamePasskey={username=>void signIn(false,false,false,username)}
            onEmailRequest={username=>nativeRequest('login/request-code',undefined,{username})}
            onIncomingRequest={username=>nativeRequest('login/incoming',undefined,{username})}
            onIncomingCheck={async(ticket,signal)=>{const result=await nativeRequest('login/incoming/check',undefined,{ticket},'POST',signal);if(result.pending||signal?.aborted)return false;await useSession(result.token);return true;}}
            onUsernameSubmit={async username=>{setEntryBusy(true);try{return await nativeRequest('login/username',undefined,{username});}finally{setEntryBusy(false);}}}
            onCodeSubmit={async(ticket,code)=>{setEntryBusy(true);try{const session=await nativeRequest('login/code',undefined,{ticket,code});await useSession(session.token);}finally{setEntryBusy(false);}}}/>}
          </View>:
          <>{!screenRoute.detail&&!hasStackTitle&&<>
          <Text accessibilityRole="header" style={[styles.title,{color:colors.ink}]}>{accountMessage(tab[0],tab[1])}</Text>
          <Text style={{color:colors.muted}}>{tab[0]==='dashboard'?accountMessage('overviewSummary',copy.dashboard):copy[tab[0]]}</Text></>}
          {refreshing?<Text accessibilityRole="progressbar" style={{color:colors.muted}}>{accountMessage('refreshing','Refreshing…')}</Text>:offline&&<Text accessibilityRole="alert" style={{color:colors.muted}}>{accountMessage('offlineBanner','Offline · Uploads will wait for a connection')}</Text>}
          {tab[0]==='settings'?<View style={{gap:16}}>
          <DisplayPreferences colors={colors} active={screenActive} disabled={pending}
            preferences={preferences} change={preference} reducedMotion={reducedMotion}/>
          {token&&<>
            <View style={[styles.card,{backgroundColor:colors.panel,borderColor:colors.line,borderWidth:1}]}>
              <SignInGroups owner={account.id} key={'groups-'+generation} token={token} colors={colors}/>
            </View>
            {account.id&&<AccountNotifications key={`alerts-${generation}`} offline={!!offline} owner={account.id}
              accountHost={accountHost} colors={colors}
              request={(path,data,signal)=>nativeRequest(path,token,data,undefined,signal)}
              preview={paint=>previewNativeDashboardRead(token,notificationPath,paint)}/>}
            <View style={[styles.card,{backgroundColor:colors.panel,borderColor:colors.line,borderWidth:1}]}>
              <ContainerPreferences token={token} colors={colors}/>
            </View>
            <DavSettings key={`dav-${generation}-${!!offline}`} token={token} colors={colors} offline={!!offline}/>
          </>}
          <SettingsList colors={colors} disabled={pending} options={[
            {label:accountMessage('shInternetAccounts','Internet Accounts'),icon:'mail-open-outline',press:()=>pushTab(pageById['mail-clients'])},
            {label:accountMessage('shSupport','Support'),icon:'help-circle-outline',press:()=>pushTab(pageById.support)},
            {label:accountMessage('shDevDocs','Developer documentation'),icon:'code-slash-outline',indicator:'external',press:()=>void openBrowserAsync(accountHost+'/docs')},
            {label:accountMessage('shViewIntro','View introduction'),icon:'compass-outline',press:()=>{setIntroStep(0);setIntro(true);}}
          ]}/>
          <SettingsList colors={colors} disabled={pending} options={[
            {label:accountMessage('shVersionHistory','Version history'),icon:'time-outline',press:()=>openRelease('history')},
            {label:accountMessage('updateDiagnostics','Update diagnostics'),icon:'pulse-outline',press:()=>setOtaDiagnostics(true)},
            {label:formatAccountMessage('uiVersionNumber',{version:currentRelease.version}),icon:'information-circle-outline',indicator:'none',press:developerPanel.tap}
          ]}/>
          <Modal visible={screenActive&&otaDiagnostics} presentationStyle="pageSheet" onRequestClose={()=>setOtaDiagnostics(false)}>
            <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
              <ScrollView contentContainerStyle={[styles.content,{gap:16}]}>
                {action(accountMessage('uiBackToSettings',"Back to Settings"),'arrow-back-outline',()=>setOtaDiagnostics(false))}
                <NativeUpdateDiagnostics colors={colors}/>
              </ScrollView>
            </SafeAreaView>
          </Modal>
          {developerPanel.revealed&&<View onTouchStart={developerPanel.refresh}>
            <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{color:colors.ink,flex:1}}>{accountMessage('uiDeveloperMode',"Developer Mode")}</Text>
              <Switch accessibilityLabel={accountMessage('uiDeveloperMode',"Developer Mode")} value={developer} onValueChange={toggleDeveloper}/></View>
            {developer&&<SettingsList colors={colors} disabled={pending} options={[
              {label:accountMessage('uiDeveloperOptions','Developer Options'),icon:'code-slash-outline',press:()=>{setSampleMode(false);developerPanel.show();}}
            ]}/>}
          </View>}
          <Modal visible={screenActive&&developer&&developerPanel.open} presentationStyle="pageSheet" onRequestClose={developerPanel.hide}>
            <SafeAreaView style={{flex:1,backgroundColor:colors.panel}} onTouchStart={developerPanel.refresh}>
              <ScrollView contentContainerStyle={[styles.content,{gap:16}]}>
                {action(accountMessage('uiBackToSettings',"Back to Settings"),'arrow-back-outline',developerPanel.hide)}
                <Text accessibilityRole="header" style={[styles.title,{color:colors.ink}]}>{accountMessage('uiDeveloperOptions',"Developer Options")}</Text>
                {token&&<ContainerPreferences developer token={token} colors={colors}/> }
                {action(sampleMode?accountMessage('uiExitSampleDashboard',"Exit sample dashboard"):accountMessage('uiOpenSampleDashboard',"Open sample dashboard"),'eye-outline',()=>setSampleMode(!sampleMode))}
                {sampleMode&&<View style={styles.card}><Text style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('uiSampleData',"Sample data")}</Text>
                  {Object.values(sample).flat().map(item=><Text key={item.id} style={{color:colors.muted}}>{item.title}</Text>)}</View>}
              </ScrollView>
            </SafeAreaView>
          </Modal>
          {account.profile&&<SettingsList colors={colors} disabled={pending||!!offline} options={[
            {label:accountMessage('shDeleteAccount','Delete account'),icon:'trash-outline',danger:true,indicator:'none',press:()=>setDeleteName('')}
          ]}/>}
          {deleteName!==null&&<View style={{gap:10}}>
            <Text style={{color:colors.ink}}>{accountMessage('naDeleteWarning','Permanently remove your profile, account files, mail, and linked app data. Enter @{name} to confirm.').replace('{name}',account.profile?.username??'')}</Text>
            <TextInput accessibilityLabel={accountMessage('naDeleteLabel','Enter your username to confirm deletion')} value={deleteName} onChangeText={setDeleteName}
              autoCapitalize="none" autoCorrect={false} style={{minHeight:44,color:colors.ink,borderWidth:1,borderColor:colors.line,padding:8}}/>
            {action(accountMessage('cancel','Cancel'),'close-outline',()=>setDeleteName(null))}
            {deleteName===account.profile?.username&&action(accountMessage('shDeleteForever','Permanently delete account'),'trash-outline',()=>showDialog(accountMessage('naDeleteTitle','Delete your account?'),accountMessage('naCannotUndo','This cannot be undone.'),[
              {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('naDelete','Delete'),style:'destructive',onPress:()=>void deleteAccount()},
            ]))}
          </View>}
        </View>:tab[0]==='calendar'||tab[0]==='contacts'?<DirectoryPage owner={account.id!} outbox={hasNativeOfflineStore()?()=>nativeUploadStore(account.id!,token):undefined} key={account.id+tab[0]} kind={tab[0]} colors={colors} offline={!!offline}
          navigation={{active:screenActive,current:screenRoute.detail?.kind==='contact'||screenRoute.detail?.kind==='contact-edit'?screenRoute.detail:undefined,
            push:detail=>{if(tabRef.current===owner)pushRoute({...screenRoute,detail},nativeRouteKey(screenRoute),owner);},
            back:count=>popTab(nativeRouteKey(screenRoute),count,owner)}}
          cached={path=>readNativeDashboardRead(account.id!,token,path)} request={(path,data,method)=>nativeRequest(path,token,data,method)}/>:screenRoute.backupClient?<AppBackups offline={!!offline} client={screenRoute.backupClient} token={token} colors={colors}/>:<NativeSections key={(account.id??generation)+':'+tab[0]} section={tab[0] as NativeSection} account={account} token={token} colors={colors}
          expired={()=>void load(token).catch(()=>setError(accountMessage('naCheckFailed','Could not check your account.')))} reload={()=>load(token)} passkeys={()=>void openPasskeyEnrollment()}
          permissionClient={screenRoute.permissionClient} detail={screenRoute.detail}
          active={screenActive} offline={!!offline}
          openDetail={(detail:NativeDetail)=>{
            if(tabRef.current===owner)
              pushRoute(
                {...screenRoute,detail},
                nativeRouteKey(screenRoute),owner
              );
          }}
          closeDetail={()=>popTab(
            nativeRouteKey(screenRoute),1,owner
          )}
          navigate={(id,client)=>{
            if(
              tabRef.current!==owner||
              nativeRouteKey(
                navigationRef.current.stacks[owner].at(-1)!
              )!==nativeRouteKey(screenRoute)
            )return;

            const next=pages.find(page=>page[0]===id);

            if(next)pushTab(next,client);
          }}/>}
        {error&&!signedOut&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{error}</Text>}</>}
  </ScreenScroll>;};
  const fullscreenFilePreview=
    showTabs&&selectedTab==='files'&&filePreviewVisible;

  const screen=<SafeAreaView edges={
    fullscreenFilePreview?[]:
      showTabs?['top','left','right']:undefined
  }
    style={[styles.screen,{backgroundColor:signedOut?'#101c36':colors.background}]}>
    <StatusBar barStyle={signedOut||dark?'light-content':'dark-content'}/>
    {signedOut&&<SignInSky animate={!reducedMotion&&foreground}/>}
    {!fullscreenFilePreview&&!editingLandscape&&(!signedOut||stored.length>0&&!compactEntry)&&<View style={styles.header}>
      {showTabs&&<Pressable accessibilityLabel={accountMessage('shOpenSidebar','Open page sidebar')} accessibilityRole="button"
        accessibilityState={{expanded:sidebarOpen}} onPress={()=>drawer.current?.openDrawer()} style={{padding:10}}>
        <Ionicons name="menu-outline" size={26} color={colors.accent}/>
      </Pressable>}
      <Ionicons accessible={false} name="id-card-outline" color={signedOut?'#a9c6ff':colors.accent} size={28}/>
      <Text style={[styles.brand,{color:signedOut?'#f5f8ff':colors.ink}]}>X-Center ID</Text>
      {showTabs&&music.state?.status.playing&&
        <MusicIndicator
          playing={music.state.status.playing}
          reducedMotion={reducedMotion}
          color={colors.accent}
          background={colors.soft}
          onPress={()=>{
            const current=music.state;
            if(!current)return;

            closeSidebar();
            setTab(pageById.files);
            setSampleMode(false);

            setMusicReturn({
              libraryId:current.libraryId,
              trackId:current.track.id,
              nonce:++musicReturnNonce.current
            });
          }}
        />}
    </View>}
    <ReleaseNotes mode={releaseNotes} rows={releaseRows} previous={releaseBaseline} colors={colors} developer={developer}
      close={()=>openRelease(null)} open={openRelease} back={releaseBack?()=>{setReleaseNotes(releaseBack);setReleaseBack(null);}:()=>openRelease(null)}/>
    {token&&account&&!locked&&!releaseNotes&&
      <IncomingFileShare key={`share-${generation}`} token={token}
        username={account.profile?.username??'Account'}
        onUploaded={()=>setSharedUploadRevision(value=>value+1)}
        colors={colors}/>}
    {showTabs ? <Tabs.Host
      key={`tabs-${generation}`}
      tabBarHidden={fullscreenFilePreview}
      colorScheme={dark?'dark':'light'}
      nativeContainerStyle={{backgroundColor:colors.background}}
      ios={{tabBarTintColor:colors.accent,tabBarMinimizeBehavior:Platform.OS==='ios'&&parseInt(Platform.Version,10)>=26?'never':undefined}}
      navStateRequest={{selectedScreenKey:selectedTab,baseProvenance:nativeTabProvenance.current}}
      onTabSelected={({nativeEvent})=>{
        const {selectedScreenKey,provenance,actionOrigin}=nativeEvent;
        nativeTabProvenance.current=provenance;
        if(!isPrimaryTab(selectedScreenKey))return;
        if(actionOrigin==='user'){
          selectTab(selectedScreenKey);
          setSampleMode(false);
        }
      }}
    >{primaryTabs.map(([id, symbol, icon])=><Tabs.Screen key={id} screenKey={id}
      title={navigationLabel(id,pageById[id][1])}
      style={{backgroundColor:colors.background}}
      ios={{icon:{type:'sfSymbol',name:symbol}}}
      android={{icon:{type:'imageSource',imageSource:icon},standardAppearance:{
        tabBarBackgroundColor:colors.panel,tabBarItemLabelVisibilityMode:'labeled',
        normal:{tabBarItemIconColor:colors.muted,tabBarItemTitleFontColor:colors.muted},
        selected:{tabBarItemIconColor:colors.accent,tabBarItemTitleFontColor:colors.accent},
      }}}
    >{id==='files'&&account&&token
      ?<NativeFileStack key={account.id}
      offline={!!offline}
      resumedEdits={resumedEdits}
      active={selectedTab==='files'}
      onConnectionLost={()=>openOffline(token)}
      refreshSignal={sharedUploadRevision}
      account={account} token={token} colors={colors} reload={()=>load(token)} onDepthChange={setFileDepth}
      onPreviewChange={setFilePreviewVisible}
      music={music}
      musicReturn={musicReturn}
      onMusicReturnHandled={nonce=>setMusicReturn(
        current=>current?.nonce===nonce?null:current
      )}
      expired={()=>void load(token).catch(()=>setError(accountMessage('naCheckFailed','Could not check your account.')))}
      passkeys={()=>void openPasskeyEnrollment()} permissionClient="" navigate={()=>{}}
    />:<ScreenStack style={{flex:1}}>{navigation.stacks[id].map((item,index)=><ScreenStackItem
      key={nativeRouteKey(item)} screenId={nativeRouteKey(item)} stackPresentation="push" gestureEnabled={index>0}
      fullScreenSwipeEnabled={index>0}
      onDismissed={({nativeEvent})=>popTab(
        nativeRouteKey(item),nativeEvent.dismissCount,id
      )}
      headerConfig={{hidden:index===0,title:item.detail?.kind==='contact'?accountMessage('dxContact','Contact'):
        item.detail?.kind==='contact-edit'?accountMessage('dxEditContact','Edit contact'):item.detail?nativeDetailTitles[item.detail.kind]:item.backupClient?accountMessage('uiAppBackups','App backups'):navigationLabel(item.page,pageById[item.page][1]),backgroundColor:colors.panel,color:colors.accent,titleColor:colors.ink}}
      contentStyle={{backgroundColor:colors.background}}>
      {(
        selectedTab===id||
        (
          isPrimaryTab(item.page)&&
          !item.backupClient&&
          (!item.detail||item.detail.kind==='mail-message')
        )
      )&&renderBody(
        item,id,
        selectedTab===id&&
          index===navigation.stacks[id].length-1,
        index>0
      )}
      </ScreenStackItem>)}</ScreenStack>}</Tabs.Screen>)}</Tabs.Host>
      :signedOut&&Platform.OS==='ios'
        ?<KeyboardAvoidingView style={styles.screen} behavior="padding">{renderBody()}</KeyboardAvoidingView>
        :renderBody()}
  </SafeAreaView>;
  if(!showTabs||!account)return screen;
  return <DrawerLayout ref={drawer} drawerPosition={DrawerPosition.LEFT} drawerType={DrawerType.FRONT}
    drawerWidth={Math.min(320, Math.round(windowWidth*.85))} edgeWidth={
      routes.length>1||
      (selectedTab==='files'&&fileDepth>1)?0:24
    }
    drawerBackgroundColor={colors.panel} overlayColor="#0007"
    onDrawerOpen={()=>setSidebarOpen(true)} onDrawerClose={()=>{setSidebarOpen(false);setSwitching(false);}}
    renderNavigationView={()=> <SafeAreaView edges={['top','left','bottom']} style={styles.sidebar} onAccessibilityEscape={closeSidebar}
      accessibilityViewIsModal={sidebarOpen}>
      <View style={styles.sidebarContent}>
        <ScrollView style={{flex:1}}>{sidebarPages.filter(id=>id!=='admin'||account.admin).map(id=>pageById[id]).map(page=><Pressable key={page[0]} accessibilityRole="button" accessibilityLabel={navigationLabel(page[0],page[1])} accessibilityState={{selected:tab[0]===page[0]}}
          onPress={()=>{setTab(page);closeSidebar();setSampleMode(false);}}
          style={{minHeight:48,flexDirection:'row',gap:12,alignItems:'center',paddingHorizontal:12,borderRadius:10,backgroundColor:tab[0]===page[0]?colors.soft:colors.panel}}>
          <Ionicons accessible={false} name={page[2]} size={21} color={colors.accent}/><Text style={{color:colors.ink,flex:1,paddingVertical:8}}>{navigationLabel(page[0],page[1])}</Text>
        </Pressable>)}</ScrollView>
        {switching&&<ScrollView style={{flexGrow:0,flexShrink:0,maxHeight:'52%',borderRadius:20,marginVertical:8,backgroundColor:colors.soft}} contentContainerStyle={styles.card}>
          {accountRows(stored.filter(entry=>entry.token!==token))}
          {!!switchError&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{switchError}</Text>}
        </ScrollView>}
        <View style={{flexDirection:'row',alignItems:'center',gap:8,borderTopWidth:1,borderColor:colors.line}}>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:switching}} onPress={()=>setSwitching(!switching)}
            style={{minHeight:48,flex:1,flexDirection:'row',alignItems:'center',gap:8}}>
            {activePortrait?<Image source={activePortrait}
              style={{width:30,height:30,borderRadius:15}}/>:<Ionicons accessible={false} name="person-circle-outline" size={30} color={colors.accent}/>}
            <Text numberOfLines={1} style={{color:colors.ink,flex:1}}>@{account.profile?.username??accountMessage('uiAccountLabel','Account')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('shSignOut','Sign out')} onPress={()=>void signOut()} style={{padding:12}}>
            <Ionicons name="log-out-outline" size={22} color={colors.accent}/>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>}
  >{screen}</DrawerLayout>;
}

export default function App(){
  useEffect(()=>{clearInterruptedPhotoImports();},[]);
  return <GestureHandlerRootView style={styles.screen}><SafeAreaProvider><UpdateProvider><NativeAccount/></UpdateProvider></SafeAreaProvider></GestureHandlerRootView>;
}

const styles=StyleSheet.create({
  screen:{flex:1},
  sidebar:{flex:1},
  sidebarContent:{flex:1,paddingHorizontal:14,paddingTop:10},
  tour:{flexGrow:1,justifyContent:'center',gap:24},
  tourLogo:{width:58,height:58,borderRadius:15},
  signInContent:{flexGrow:1,justifyContent:'center',maxWidth:520,paddingVertical:12},
  signInGroup:{gap:18},
  header:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:20,paddingVertical:15},
  brand:{fontSize:22,fontWeight:'800',letterSpacing:-.7},
  preferenceChoices:{flexDirection:'row',flexWrap:'wrap',gap:6},
  content:{width:'100%',maxWidth:720,alignSelf:'center',paddingHorizontal:18,paddingVertical:26,gap:14},
  title:{fontSize:31,fontWeight:'800',letterSpacing:-.9},
  card:{gap:12,padding:17,borderRadius:20},
  button:{alignSelf:'flex-start',maxWidth:'100%',minHeight:48,alignItems:'center',flexDirection:'row',paddingHorizontal:14,
    paddingVertical:10,borderRadius:12,gap:8},
});
