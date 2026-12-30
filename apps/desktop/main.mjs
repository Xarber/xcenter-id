import {screen, app, clipboard, BrowserWindow, dialog, Menu, session, shell, Tray, nativeImage, ipcMain, Notification, net} from 'electron';
import {parseDesktopLink,isSignInLink,isBrowserAuthorization} from './deep-links.mjs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFile,access} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createDesktopUpdates} from './desktop-update-control.mjs';
import {readDesktopPreferences,saveDesktopPreferences} from './desktop-preferences.mjs';
import {sessionName} from './finder-accounts.mjs';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {destinations, desktopNavigation, externalNavigation, issuer} from './navigation.mjs';
import {removeFinderShortcuts} from './finder-service.mjs';
import {createFinderIntegration} from './finder.mjs';
import {createProviderHost,nativeProviderControl} from './file-provider-host.mjs';
import {desktopBundleTrust} from './web-bundle-trust.mjs';
import {prepareDesktopDashboard} from './web-bundle-startup.mjs';
import {createBundleTransport} from './web-bundle-transport.mjs';
import {offlineDownloadsURL,openOfflineDashboard} from './web-bundle-offline.mjs';
import {installChromiumDashboard} from './web-bundle-chromium.mjs';
import {startDashboardWithTrial} from './web-bundle-trial.mjs';
import {shouldBlockDashboardWorker} from './web-bundle-session.mjs';
import {createDesktopSummary} from './desktop-summary.mjs';
import {createDesktopAirPlay} from './desktop-airplay.mjs';

const offlinePage = fileURLToPath(new URL('./offline.html', import.meta.url));
const mac = process.platform === 'darwin';
let window;
let recoveringDashboard=false;
let dashboardRuntime=null;
let runningDashboard=null;
let startingDashboard=null;
let offlineDashboardWindow=null;
let lastDashboardEvent=null;

function describeDashboard(candidate){
  if(!candidate)return null;

  return {
    revision:candidate.manifest.revision,
    version:candidate.manifest.version,
    sequence:candidate.manifest.sequence,
    digest:candidate.digest,
    source:candidate.source,
    verified:true
  };
}

let accountWindowStarting=true;
let showAfterStartup=false;
let queuedMenuPath=null;
let deepLinksReady=false;
const pendingDeepLinks=[];
const signInNotifications=new Map();
const signInLifetime=5*60*1000;
const maxPendingLinks=8;
let finder,cloudFinder,accountSession,tray,settingsWindow,preferencesPath;
let preferences={runInBackground:true},finderStatus='Connecting account files…',quitting=false;
const settingsPage=fileURLToPath(new URL('./desktop-settings.html',import.meta.url));
const settingsURL=pathToFileURL(settingsPage).href;
const brandPath=process.resourcesPath&&!process.defaultApp?join(process.resourcesPath,'xcenter-id-512.png'):
  fileURLToPath(new URL('../dashboard/public/assets/branding/xcenter-id-512.png',import.meta.url));

// Native AirPlay is limited to the main account
// window and the existing authenticated media grant API.

async function airPlayRequest(fileId,method,payload){
  const response=await accountSession.fetch(
    issuer+'/account/files/'+fileId+'?airplay=1',
    {
      method,
      credentials:'include',
      redirect:'error',
      cache:'no-store',
      signal:AbortSignal.timeout(8000),

      headers:{
        'Origin':issuer,
        'Content-Type':'application/json',
        'X-AuthNJS-Request':'account-consent'
      },

      body:JSON.stringify(payload)
    }
  );

  if(response.status!==(method==='POST'?201:200))
    throw new Error('Video receiver authorization unavailable.');

  const body=await response.text();

  if(body.length>4096)
    throw new Error('Invalid video receiver response.');

  return JSON.parse(body);
}

const nativeAirPlay=mac?createDesktopAirPlay({
  issue:fileId=>airPlayRequest(
    fileId,'POST',{}
  ),

  revoke:(fileId,grant)=>airPlayRequest(
    fileId,'DELETE',{grant}
  ),

  launch:()=>{
    const binary=app.isPackaged
      ?join(process.resourcesPath,'xid-airplay')
      :fileURLToPath(
        new URL('./macos/xid-airplay',import.meta.url)
      );

    return spawn(binary,[],{
      shell:false,
      stdio:['pipe','pipe','ignore']
    });
  }
}):null;

function validAirPlaySender(event){
  if(
    !nativeAirPlay||
    quitting||
    !window||
    window.isDestroyed()
  )return false;

  const contents=window.webContents;

  return (
    event.sender===contents&&
    event.senderFrame===contents.mainFrame&&
    desktopNavigation(event.senderFrame?.url)&&
    desktopNavigation(contents.getURL())
  );
}

const summaries=mac?createDesktopSummary({
  binary:app.isPackaged?join(process.resourcesPath,'xid-summary'):
    fileURLToPath(new URL('./macos/xid-summary',import.meta.url)),
  currentWindow:()=>quitting?null:window,
}):null;

function configureAirPlay(){
  if(!nativeAirPlay)return;

  ipcMain.handle('xid-airplay:start',(event,input)=>{
    if(
      !validAirPlaySender(event)||
      !window.isVisible()||
      !window.isFocused()
    )return false;

    return nativeAirPlay.start(
      event.sender,input
    );
  });

  ipcMain.handle('xid-airplay:status',(event,lease)=>{
    if(!validAirPlaySender(event))
      return false;

    return nativeAirPlay.status(
      event.sender,lease
    );
  });

  ipcMain.handle('xid-airplay:stop',(event,lease)=>{
    if(!validAirPlaySender(event))
      return false;

    return nativeAirPlay.stop(
      event.sender,lease
    );
  });

  accountSession.cookies.on(
    'changed',(_event,cookie)=>{
      if(
        cookie.name===sessionName&&
        cookie.domain===new URL(issuer).hostname
      ){
        // Account switching and session revocation
        // must not leave the former native player open.
        nativeAirPlay.stopAll();
      }
    }
  );
}

function showWindow(){
  if(quitting)return;

  if(accountWindowStarting){
    showAfterStartup=true;
    return;
  }
  if(!window||window.isDestroyed()){
    if(app.isPackaged&&!net.isOnline()){
      accountWindowStarting=true;
      void startAccountWindow().finally(()=>{
        accountWindowStarting=false;
        showAfterStartup=false;
      });
      return;
    }
    createWindow(accountSession);
  }
  if(mac)app.dock?.show();
  if(window.isMinimized())window.restore();
  window.show();window.focus();
}
function openIncomingPage(url){
  if(quitting)return;

  // Full OAuth interactions must preserve the external
  // browser's cookies and registered callback behavior.
  if(isBrowserAuthorization(url)){
    openExternal(url.href);
    return;
  }

  showWindow();

  if(window&&!window.isDestroyed()&&window!==offlineDashboardWindow)
    void window.loadURL(url.href).catch(()=>undefined);
}

function presentSignInRequest(url){
  if(quitting)return;

  const key=url.href;

  if(signInNotifications.has(key))return;

  if(!Notification.isSupported()){
    openIncomingPage(url);
    return;
  }

  // Bound notification state to prevent unbounded memory use.
  if(signInNotifications.size>=maxPendingLinks)return;

  let notification;

  const release=()=>{
    const entry=signInNotifications.get(key);
    if(!entry)return;
    clearTimeout(entry.timer);
    signInNotifications.delete(key);
    try{entry.notification.close();}catch{}
  };

  const review=()=>{
    if(!signInNotifications.has(key)||quitting)return;
    release();
    openIncomingPage(url);
  };

  try{
    notification=new Notification({
      title:'Sign-in requested',
      body:'Click to review the authorization request.',
      timeoutType:'never'
    });

    const timer=setTimeout(release,signInLifetime);
    timer.unref?.();

    signInNotifications.set(key,{notification,timer});

    notification.once('click',review);
    notification.once('failed',review);
    notification.show();
  }catch{
    release();
    openIncomingPage(url);
  }
}

function handleIncomingLink(value){
  if(typeof value!=='string'||
     !value.toLowerCase().startsWith('xcenter-id:'))
    return false;

  const url=parseDesktopLink(value);

  if(!url)return false;

  if(!deepLinksReady){
    if(pendingDeepLinks.length<maxPendingLinks&&
       !pendingDeepLinks.includes(url.href))
      pendingDeepLinks.push(url.href);

    return true;
  }

  if(isSignInLink(url))presentSignInRequest(url);
  else openIncomingPage(url);

  return true;
}

function handleIncomingArguments(argv){
  let handled=false;

  for(const value of argv){
    if(handleIncomingLink(value))handled=true;
  }

  return handled;
}

function hideToMenuBar(){
  settingsWindow?.hide();
  window?.hide();
  app.dock?.hide();
}
function updateTray(){
  if(!tray)return;
  tray.setToolTip('X-Center ID — '+finderStatus);
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Open X-Center ID',click:showWindow},
    ...(preferences.finderEnabled&&cloudFinder?[
      {label:'Files in Finder',click:()=>void cloudFinder.openFiles().catch(showFinderError)},
      {label:'Protected folders in Finder',click:()=>void finder.openFiles().catch(showFinderError)},
    ]:[]),
    {label:'Lock protected folders',enabled:preferences.finderEnabled,click:()=>void finder.lock().catch(showFinderError)},
    {type:'separator'},{label:'Desktop settings…',click:showDesktopSettings},
    {type:'separator'},{label:'Quit X-Center ID Completely',click:()=>app.quit()},
  ]));
}
function showDesktopSettings(){
  if(quitting)return;
  if(settingsWindow&&!settingsWindow.isDestroyed()){settingsWindow.show();settingsWindow.focus();return;}
  settingsWindow=new BrowserWindow({title:'Desktop settings',width:520,height:mac?730:490,minWidth:420,minHeight:355,
    resizable:true,show:false,parent:window?.isVisible()?window:undefined,
    webPreferences:{session:session.fromPartition('xid-desktop-settings'),sandbox:true,contextIsolation:true,nodeIntegration:false,
      preload:fileURLToPath(new URL('./desktop-settings-preload.cjs',import.meta.url))}});
  const contents=settingsWindow.webContents;
  contents.on('will-navigate',event=>event.preventDefault());
  contents.on('will-redirect',event=>event.preventDefault());
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  settingsWindow.once('ready-to-show',()=>settingsWindow?.show());
  settingsWindow.on('closed',()=>{settingsWindow=undefined;});
  void settingsWindow.loadFile(settingsPage);
}
function validateSettingsSender(event){
  if(event.sender!==settingsWindow?.webContents||event.senderFrame?.url!==settingsURL)
    throw new Error('Desktop settings are unavailable.');
}
const desktopUpdatesEnabled=()=>app.isPackaged&&desktopBundleTrust.enabled===true&&desktopBundleTrust.updatesEnabled===true;
let settingsWrite=Promise.resolve();
function writeSettings(operation){
  const next=settingsWrite.then(operation);
  settingsWrite=next.catch(()=>{});
  return next;
}
async function setPreferences(patch){
  const next={...preferences,...patch};
  await saveDesktopPreferences(preferencesPath,next);
  preferences=next;
}
const updates=createDesktopUpdates({
  getRuntime:()=>desktopUpdatesEnabled()&&runningDashboard&&!quitting?dashboardRuntime:null,
  preferences:()=>preferences,
  requestRestart:digest=>writeSettings(()=>setPreferences({requestedUpdate:digest}))
});
function checkOnForeground(){
  if(!runningDashboard||!desktopUpdatesEnabled()||quitting)return;
  void updates.check({automatic:true}).catch(()=>{});
}
function settingsModel(){
  const login=mac?app.getLoginItemSettings():{};
  return {...preferences,mac,updatesEnabled:desktopUpdatesEnabled(),updates:updates.snapshot(),openAtLogin:login.openAtLogin,loginStatus:login.status,finderStatus,desktopVersion:app.getVersion()};
}
async function desktopSourceRevision(){
  try{
    const stamp=JSON.parse(
      await readFile(
        new URL('./desktop-build-revision.json',import.meta.url),
        'utf8'
      )
    );

    return typeof stamp.revision==='string'&&
      /^[a-f0-9]{40}$/.test(stamp.revision)
        ?stamp.revision:null;
  }catch{
    return null;
  }
}

async function dashboardDiagnostics(){
  const local=dashboardRuntime
    ?await dashboardRuntime.diagnostics()
    :null;

  const active=
    window&&!window.isDestroyed()
      ?runningDashboard:null;

  return {
    desktopVersion:app.getVersion(),
    shellRevision:await desktopSourceRevision(),
    active,
    mode:active?'local':'hosted-or-unavailable',
    lastEvent:lastDashboardEvent,
    local
  };
}

function configureSettings(){
  ipcMain.handle(
    'xid-desktop-settings:copy-diagnostics',
    async event=>{
      validateSettingsSender(event);

      clipboard.writeText(
        JSON.stringify(
          await dashboardDiagnostics(),
          null,
          2
        )
      );

      return true;
    }
  );

  ipcMain.handle(
    'xid-desktop-settings:diagnostics',
    async event=>{
      validateSettingsSender(event);
      return dashboardDiagnostics();
    }
  );
  ipcMain.handle('xid-desktop-settings:get',event=>{validateSettingsSender(event);return settingsModel();});
  ipcMain.handle('xid-desktop-settings:check',async(event,digest)=>{
    validateSettingsSender(event);
    return updates.check({digest});
  });
  ipcMain.handle('xid-desktop-settings:restart',event=>{
    validateSettingsSender(event);
    if(!desktopUpdatesEnabled()||!preferences.requestedUpdate||quitting)return false;
    app.relaunch();
    app.quit();
    return true;
  });
  ipcMain.handle('xid-desktop-settings:set',(event,input)=>writeSettings(async()=>{
    validateSettingsSender(event);
    const allowed=mac?['runInBackground','openAtLogin','finderEnabled']:[];
    if(desktopUpdatesEnabled())allowed.push('autoCheck','autoDownload');
    if(!input||typeof input!=='object'||Object.keys(input).length!==1||
       Object.keys(input).some(key=>!allowed.includes(key)||typeof input[key]!=='boolean'))throw new Error('Invalid settings.');
    if('autoCheck' in input||'autoDownload' in input)await setPreferences(input);
    if(typeof input.finderEnabled==='boolean'&&input.finderEnabled!==preferences.finderEnabled){
      const previous=preferences;
      const next={...preferences,finderEnabled:input.finderEnabled};
      try{
        if(input.finderEnabled){
          await (cloudFinder??finder).setEnabled(true);
        }else{
          await finder.setEnabled(false);
          await cloudFinder?.setEnabled(false);
        }
        await saveDesktopPreferences(preferencesPath,next);
        preferences=next;
      }catch(error){
        await finder.setEnabled(previous.finderEnabled&&!cloudFinder).catch(()=>{});
        await cloudFinder?.setEnabled(previous.finderEnabled).catch(()=>{});
        throw error;
      }
      if(!preferences.finderEnabled)finderStatus='Finder integration is off';
      updateTray();setMenu();
    }
    if(typeof input.runInBackground==='boolean'){
      const next={...preferences,runInBackground:input.runInBackground};
      await saveDesktopPreferences(preferencesPath,next);preferences=next;
      setMenu();
      // A disabled background preference takes effect when the main window closes.
      if(!preferences.runInBackground&&window&&!window.isVisible())showWindow();
    }
    if(typeof input.openAtLogin==='boolean')app.setLoginItemSettings({openAtLogin:input.openAtLogin});
    return settingsModel();
  }));
}


function openExternal(url) {
  const validated = externalNavigation(url);
  if (validated) void shell.openExternal(validated).catch(() => undefined);
}

function showPage(path='/'){
  if(quitting)return;

  if(accountWindowStarting){
    showAfterStartup=true;
    queuedMenuPath=path;
    return;
  }
  if(!window||!window.isVisible())showWindow();
  const target=window;
  if(!target||target===offlineDashboardWindow){
    if(target)reopenConnectedDashboard(target);
    return;
  }
  const contents=target.webContents;

  const fallback=()=>{
    if(target!==window||target.isDestroyed())
      return;

    return target.loadURL(issuer+path).catch(()=>undefined);
  };
  if(!desktopNavigation(contents.getURL())){void fallback();return;}
  // Only named routes from our menu; no remote data or credentials in this call.
  void contents.executeJavaScript('!window.dispatchEvent(new CustomEvent("xid:desktop-navigate",{cancelable:true,detail:'+JSON.stringify(path)+'}))')
    .then(handled=>{if(!handled)void fallback();}).catch(()=>void fallback());
}

function showFinderError(error) {
  const options={type:'warning',title:'X-Center ID Files',message:error.message,buttons:['OK']};
  void (window?.isVisible()?dialog.showMessageBox(window,options):dialog.showMessageBox(options));
}

function navigateHistory(target, direction) {
  if(accountWindowStarting||quitting)return;
  if (!target || target !== window || target.isDestroyed()) return;
  const history = target.webContents.navigationHistory;
  if (direction === 'back' && history.canGoBack()) history.goBack();
  if (direction === 'forward' && history.canGoForward()) history.goForward();
}

function setMenu() {
  const items = Object.entries(destinations).map(([label, path], index) => ({
    label, accelerator: 'CommandOrControl+' + (index + 1), click: () => showPage(path),
  }));
  if (mac) items.push({type: 'separator'},
    {label:'Back',accelerator:'Command+[',click:(_item,target)=>navigateHistory(target,'back')},
    {label:'Forward',accelerator:'Command+]',click:(_item,target)=>navigateHistory(target,'forward')},
    {type:'separator'},
    ...(preferences.finderEnabled&&cloudFinder?[
      {label:'Files in Finder',click:()=>void cloudFinder.openFiles().catch(showFinderError)},
      {label:'Protected folders in Finder',click:()=>void finder.openFiles().catch(showFinderError)},
    ]:[]),
    {label:'Lock Finder folders',enabled:preferences.finderEnabled,click:()=>void finder.lock().catch(showFinderError)},
    {label:'Desktop settings…',click:showDesktopSettings});
  if(!mac)items.push({type:'separator'},{label:'Desktop Settings…',accelerator:'Control+,',click:showDesktopSettings});
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{label:app.name,submenu:[
      {role:'about'},
      {type:'separator'},
      {label:'Desktop Settings…',accelerator:'Command+,',click:showDesktopSettings},
      {type:'separator'},
      {role:'services'},
      {type:'separator'},
      {role:'hide'},{role:'hideOthers'},{role:'unhide'},
      {type:'separator'},
      ...(preferences.runInBackground ? [
        {label:'Keep Running in Menu Bar',accelerator:'Command+Q',click:hideToMenuBar},
        {label:'Quit X-Center ID Completely',click:()=>app.quit()},
      ] : [{role:'quit'}]),
    ]}] : []),
    ...(mac ? [{label:'File',submenu:[{role:'close',accelerator:'Command+W'}]}] : []),
    {label: 'Go', submenu: items},
    {role: 'editMenu'},
    {label: 'View', submenu: [
      {label: 'Reload', accelerator: 'CommandOrControl+R', click: () => {
        if(accountWindowStarting){
          showPage();
          return;
        }

        if (window && desktopNavigation(window.webContents.getURL())) window.webContents.reload();
        else showPage();
      }},
      {type: 'separator'}, {role: 'resetZoom'}, {role: 'zoomIn'}, {role: 'zoomOut'},
      {type: 'separator'}, {role: 'togglefullscreen'},
    ]},
    {role: 'windowMenu'},
    {role: 'help', submenu: [{label: 'Open X-Center ID in browser', click: () => openExternal(issuer)}]},
  ]));
}

function createWindow(accountSession,{
  hidden=false,
  deferLoad=false,
  onLocalFailure=null,
  onExpectedClose=null
}={}) {
  runningDashboard=null;
  const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const width=Math.min(1200,area.width),height=Math.min(760,Math.round(area.height*0.92));
  window = new BrowserWindow({
    title: 'X-Center ID', width,height,x:area.x+Math.round((area.width-width)/2),y:area.y+Math.round((area.height-height)/2),
    minWidth:Math.min(420,width),minHeight:Math.min(520,height), show: false,
    autoHideMenuBar: !mac, backgroundColor: '#101c36',
    webPreferences: {
      session: accountSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
      scrollBounce: mac,

      ...(mac?{
        preload:fileURLToPath(
          new URL(
            './desktop-airplay-preload.cjs',
            import.meta.url
          )
        )
      }:{})
    },
  });
  const target=window;
  const contents = target.webContents;

  if(nativeAirPlay){
    const stop=()=>{nativeAirPlay.stopOwner(contents);summaries?.stop(contents);};

    contents.on(
      'did-start-navigation',
      (_event,_url,_inPlace,isMainFrame)=>{
        if(isMainFrame!==false)stop();
      }
    );

    contents.on('did-navigate-in-page',stop);
    contents.on('render-process-gone',stop);
    contents.once('destroyed',stop);

    target.on('unresponsive',stop);
    target.on('close',stop);
    target.once('closed',stop);
  }

  if(mac){
    void contents.setVisualZoomLevelLimits(1,3).catch(()=>{});
    target.on('swipe',(_event,direction)=>{
      if(direction==='right')navigateHistory(target,'back');
      if(direction==='left')navigateHistory(target,'forward');
    });
  }
  contents.setUserAgent(contents.getUserAgent().replace(/ Electron\/[^ ]+/i, '') + ' XCenterIDDesktop/' + app.getVersion()+' XCenterIDDesktopSettings/1');
  contents.on('will-navigate', event => {
    if(event.url==='xcenter-id-desktop://settings'&&desktopNavigation(contents.getURL())){
      event.preventDefault();showDesktopSettings();return;
    }
    if (!desktopNavigation(event.url)) event.preventDefault();
  });
  contents.on('will-redirect', event => {
    if (event.isMainFrame && !desktopNavigation(event.url)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({url}) => {
    openExternal(url);
    return {action: 'deny'};
  });
  contents.on('did-fail-load', (_event, code, _description, url, mainFrame) => {
    if(!mainFrame||code===-3||!desktopNavigation(url)||
       target.isDestroyed()||target!==window)return;

    if(onLocalFailure){
      onLocalFailure();
      return;
    }

    void target.loadFile(offlinePage).catch(()=>undefined);
  });

  target.once('ready-to-show',()=>{
    if(!deferLoad&&!hidden&&
       !target.isDestroyed()&&target===window)
      target.show();
  });

  target.on('close',event=>{
    if(mac&&preferences.runInBackground&&!quitting){
      event.preventDefault();
      hideToMenuBar();
      return;
    }

    onExpectedClose?.();
  });

  target.on('closed',()=>{
    const wasCurrent=window===target;

    if(wasCurrent)
      window=undefined;

    if(wasCurrent&&mac&&!quitting&&!recoveringDashboard&&
       !preferences.runInBackground)
      app.quit();
  });

  if(!deferLoad)
    void target.loadURL(issuer).catch(()=>undefined);

  return target;
}

// Local dashboard activation is startup-only.
// Never hot-swap an existing document.
let reconnecting=false;
async function reopenConnectedDashboard(target){
  if(reconnecting||target!==offlineDashboardWindow||!net.isOnline()||quitting||accountWindowStarting)return;
  // Do not tear down the offline document on a captive portal or a dead link.
  reconnecting=true;
  try{
    await createBundleTransport({}).readCompatibility({signal:AbortSignal.timeout(5000)});
  }catch{
    if(target===offlineDashboardWindow&&!target.isDestroyed()){
      void target.webContents.executeJavaScript(
        'window.dispatchEvent(new Event("xid:offline-unavailable"))'
      ).catch(()=>{});
    }
    return;
  }finally{reconnecting=false;}
  if(target!==offlineDashboardWindow||target.isDestroyed()||quitting||accountWindowStarting)return;
  accountWindowStarting=true;
  const current=new URL(target.webContents.getURL());
  // Resume only dashboard locations. Never replay a sign-in or management query.
  const resume=current.origin===new URL(issuer).origin&&
    /^\/(?:dashboard|files|mail|contacts|calendar|items|profile|apps|devices|friends|storage|permissions|settings|security)$/.test(current.pathname)
    ?current.pathname+(current.pathname==='/files'&&/^\?folder=[0-9a-f-]{36}$/.test(current.search)?current.search:''):'/files';
  recoveringDashboard=true;
  target.destroy();
  recoveringDashboard=false;
  void startAccountWindow({resume}).finally(()=>{
    accountWindowStarting=false;
    showAfterStartup=false;
  });
}

async function startOfflineAccountWindow(hidden,unreachable=false){
  if(!app.isPackaged||(!unreachable&&net.isOnline()))return false;
  let candidate;
  const close=await openOfflineDashboard({
    root:join(app.getPath('userData'),'desktop-web-bundles'),
    onSelected:value=>{candidate=value;},
    packagedRoot:join(process.resourcesPath,'dashboard-bundle'),
    expectedVersion:app.getVersion(),
    trust:desktopBundleTrust,
    accountSession,
    isOnline:()=>!unreachable&&net.isOnline(),
  });
  if(!close)return false;
  if(quitting){close();return true;}

  const target=createWindow(accountSession,{hidden,deferLoad:true,onLocalFailure:()=>{
    void target.loadFile(offlinePage).catch(()=>undefined);
  }});
  offlineDashboardWindow=target;
  runningDashboard=describeDashboard(candidate);
  lastDashboardEvent={stage:'offline',event:'complete'};
  const contents=target.webContents;
  contents.setUserAgent(contents.getUserAgent()+' XCenterIDOffline/1');
  target.once('closed',()=>{
    offlineDashboardWindow=null;
    close();
  });
  target.webContents.on('will-navigate',event=>{
    if(event.url===issuer+'/files'){
      event.preventDefault();
      if(net.isOnline())void reopenConnectedDashboard(target);
      else void contents.executeJavaScript(
        'window.dispatchEvent(new Event("xid:offline-unavailable"))'
      ).catch(()=>{});
    }
  });
  target.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  await target.loadURL(offlineDownloadsURL).catch(()=>undefined);
  if(!target.isDestroyed()&&!hidden)target.show();
  return true;
}

async function startAccountWindow({hidden=false,resume=''}={}){
  const destination=resume?new URL(resume,issuer).href:issuer;
  const hosted=()=>{
    const target=createWindow(accountSession,{hidden,deferLoad:true});
    void target.loadURL(destination).catch(()=>undefined);
  };
  runningDashboard=null;
  startingDashboard=null;
  dashboardRuntime=null;
  if(await startOfflineAccountWindow(hidden))return;

  let unavailable=false;
  const requestedUpdate=preferences.requestedUpdate;
  const prepared=await prepareDesktopDashboard({
    requestedUpdate,
    automaticDownload:preferences.autoCheck&&preferences.autoDownload,
    onCompatibilityUnavailable:()=>{unavailable=true;},
    onRuntime:runtime=>{
      dashboardRuntime=runtime;
    },
    packaged:app.isPackaged,
    trust:desktopBundleTrust,
    root:join(app.getPath('userData'),'desktop-web-bundles'),
    packagedRoot:join(process.resourcesPath,'dashboard-bundle'),
    expectedVersion:app.getVersion(),
    accountSession,
    signal:AbortSignal.timeout(
      desktopBundleTrust.updatesEnabled===true
        ?30000
        :8000
    )
  });

  if(prepared&&requestedUpdate&&preferences.requestedUpdate===requestedUpdate){
    await writeSettings(async()=>{
      if(preferences.requestedUpdate===requestedUpdate)await setPreferences({requestedUpdate:null});
    }).catch(()=>{});
  }
  if(quitting){
    if(prepared?.trial)
      await prepared.runtime.rejectTrial(
        prepared.candidate.digest
      ).catch(()=>{});

    return;
  }

  if(!prepared){
    if(unavailable&&await startOfflineAccountWindow(hidden,true))return;
    console.info(
      'Desktop dashboard startup',
      'mode=hosted',
      'reason=no-eligible-local-candidate'
    );
    hosted();
    return;
  }

  console.info(
    'Desktop dashboard candidate',
    'version='+prepared.candidate.manifest.version,
    'sequence='+prepared.candidate.manifest.sequence,
    'digest='+prepared.candidate.digest,
    'source='+prepared.candidate.source,
    'trial='+prepared.trial
  );

  try{
    // Compose future account-session request rules
    // into this callback rather than replacing it.
    accountSession.webRequest.onBeforeRequest(
      {urls:[issuer+'/*']},
      (details,finish)=>{
        finish({
          cancel:shouldBlockDashboardWorker(details.url)
        });
      }
    );
  }catch{
    if(prepared.trial)
      await prepared.runtime.rejectTrial(
        prepared.candidate.digest
      ).catch(()=>{});

    if(!quitting)
      hosted();

    return;
  }

  await startDashboardWithTrial({
    prepared,
    hidden,
    url:destination,

    createWindow:options=>{
      runningDashboard=null;
      startingDashboard=null;
      return createWindow(accountSession,options);
    },

    install:async options=>{
      const adapter=await installChromiumDashboard(options);

      startingDashboard=describeDashboard(options.candidate);

      return adapter;
    },

    onDiagnostic:diagnostic=>{
      lastDashboardEvent={
        stage:diagnostic.stage,
        event:diagnostic.event
      };

      if(diagnostic.event==='recover'||
         diagnostic.event==='failed'){
        runningDashboard=null;
        startingDashboard=null;
      }

      if(diagnostic.stage==='active'&&
         diagnostic.event==='complete'){
        runningDashboard=startingDashboard;
        if(!preferences.autoDownload)setImmediate(checkOnForeground);
      }

      console.info(
        'Desktop dashboard diagnostic',
        JSON.stringify({
          stage:diagnostic.stage,
          event:diagnostic.event,
          evidence:diagnostic.evidence
        })
      );
    },

    isQuitting:()=>quitting,

    canReplace:target=>
      !window||window===target,

    onRecoveryState:active=>{
      recoveringDashboard=active;
    }
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Register before readiness to receive macOS cold-start URLs.
  app.on('open-url',(event,value)=>{
    event.preventDefault();
    handleIncomingLink(value);
  });

  app.on('second-instance',(_event,argv)=>{
    if(!handleIncomingArguments(argv)&&deepLinksReady)
      showWindow();
  });

  // Windows/Linux deliver the first link via command-line args.
  handleIncomingArguments(process.argv);

  app.whenReady().then(async () => {
    if(process.platform==='win32')
      app.setAppUserModelId('it.xcenter.id.desktop');

    // The packaged macOS bundle declares the protocol in Info.plist.
    // Register the exact app-specific protocol on other platforms.
    if(!mac&&!process.defaultApp)
      app.setAsDefaultProtocolClient('xcenter-id');
    accountSession = session.fromPartition('persist:xcenter-id');

    configureAirPlay();
    if(summaries){
      ipcMain.handle('xid-summary:generate',summaries.generate);
      ipcMain.on('xid-summary:cancel',summaries.cancel);
    }

    accountSession.setPermissionCheckHandler(() => false);
    accountSession.setPermissionRequestHandler((contents,permission,finish,details)=>{
      const trusted=value=>{
        try{const u=new URL(value);return u.origin===issuer&&u.pathname==='/items';}catch{return false;}
      };
      finish(permission==='geolocation'&&details.isMainFrame===true&&
        trusted(details.requestingUrl)&&trusted(contents?.getURL()));
    });
    preferencesPath=join(app.getPath('userData'),'desktop-preferences.json');
    preferences=await readDesktopPreferences(preferencesPath);
    configureSettings();
    if(mac){
      const volumeIconPath=
        process.resourcesPath&&!process.defaultApp
          ?join(process.resourcesPath,'volume-icon.png')
          :fileURLToPath(new URL('./macos/volume-icon.png',import.meta.url));

      const volumeImage=nativeImage.createFromBuffer(
        await readFile(volumeIconPath)
      );

      if(volumeImage.isEmpty())
        throw new Error('Finder volume icon is unavailable.');

      const trayImage=nativeImage.createFromBuffer(
        volumeImage.resize({width:42,height:42}).toPNG(),
        {scaleFactor:2}
      );

      trayImage.setTemplateImage(false);
      tray=new Tray(trayImage);
      tray.on('click',()=>updateTray());
      const openFinderPath = async path => {
      // LaunchServices may synchronously query the mounted filesystem. Run it
      // outside Electron's main process so the WebDAV server can answer.
      try{await promisify(execFile)('/usr/bin/open',[path],{timeout:15000});return '';}
      catch{return 'Finder could not open the mounted volume.';}
      };
      await removeFinderShortcuts(join(app.getPath('userData'),'Finder Locations','X-Center ID')).catch(()=>{});
      finder = createFinderIntegration(accountSession, openFinderPath, {
      onCredentialsRemoved:receipt=>/^[A-Za-z0-9_-]{43}$/.test(receipt)?shell.openExternal(issuer+'/passkey-cleanup#'+receipt):undefined,
      onError:()=>{finderStatus='Account files temporarily unavailable';updateTray();},
      onMounts:count=>{finderStatus=count?count+' WebDAV '+(count===1?'volume':'volumes')+' connected':'No WebDAV volumes connected';updateTray();},
      showApproval:async ({ticket,method,account})=>{
        const url=issuer+'/files#finder-approval='+ticket+'&account='+encodeURIComponent(account.username);
        if(method==='passkey'){await shell.openExternal(url);return;}
        const approvalSession=session.fromPartition('xid-finder-approval-'+randomUUID());
        await approvalSession.cookies.set({url:issuer,name:sessionName,value:account.cookie,secure:true,httpOnly:true,path:'/'});
        approvalSession.setPermissionCheckHandler(()=>false);
        approvalSession.setPermissionRequestHandler((_contents,_permission,finish)=>finish(false));
        const approval=new BrowserWindow({title:'Unlock folder · @'+account.username,width:520,height:500,
          ...(window?.isVisible()?{parent:window,modal:true}:{}),
          webPreferences:{session:approvalSession,sandbox:true,contextIsolation:true,nodeIntegration:false}});
        approval.once('closed',()=>void approvalSession.clearStorageData().catch(()=>{}));
        approval.webContents.on('will-navigate',event=>{if(!desktopNavigation(event.url))event.preventDefault();});
        approval.webContents.on('will-redirect',event=>{if(event.isMainFrame&&!desktopNavigation(event.url))event.preventDefault();});
        approval.webContents.setWindowOpenHandler(()=>({action:'deny'}));
        await approval.loadURL(url);
        return ()=>{if(!approval.isDestroyed())approval.close();};
      },
      notifyReveal:()=>{const options={type:'info',message:'Hidden folder revealed',detail:'Refresh or reopen the folder in Finder, then open the revealed folder to unlock it.',buttons:['OK']};return window?.isVisible()?dialog.showMessageBox(window,options):dialog.showMessageBox(options);},
      });
      // Presence of the bundled native pair is controlled by the signed macOS
      // distribution. Standard previews keep their existing WebDAV behavior.
      const supportBinary=join(process.resourcesPath,'..','MacOS','xid-file-provider-control');
      const extension=join(process.resourcesPath,'..','PlugIns','XIDFileProvider.appex');
      const available=await Promise.all([access(supportBinary),access(extension)]).then(()=>true).catch(()=>false);
      if(available){
        try {
          const codesign=promisify(execFile);
          const hostBundle=join(process.resourcesPath,'..','..');
          const {stderr}=await codesign('/usr/bin/codesign',['--display','--verbose=4',hostBundle],{timeout:5000});
          const team=/^TeamIdentifier=([A-Z0-9]{10})$/m.exec(stderr)?.[1];
          if(!team)throw new Error('The Finder extension needs a team-signed desktop app.');
          const requirement='anchor apple generic and certificate leaf[subject.OU] = "'+team+'"';
          await Promise.all([hostBundle,supportBinary,extension].map(path=>codesign('/usr/bin/codesign',
            ['--verify','--strict','-R',requirement,path],{timeout:5000})));
          cloudFinder=createProviderHost(accountSession,{
            control:nativeProviderControl(supportBinary), openPath:openFinderPath,
            onMounts:count=>{finderStatus=count+' Finder account locations connected';updateTray();},
            onError:()=>{finderStatus='Finder cloud service unavailable';updateTray();},
          });
        } catch { finderStatus='Finder cloud service unavailable'; }
      }
      updateTray();
      if(preferences.finderEnabled){
        if(cloudFinder)await finder.setEnabled(false);
        void (cloudFinder??finder).start().catch(()=>{finderStatus='Account files temporarily unavailable';updateTray();});
      }else{
        await finder.setEnabled(false);
        await cloudFinder?.setEnabled(false);
        finderStatus='Finder integration is off';
        updateTray();
      }
    }
    setMenu();
    const hidden=pendingDeepLinks.length>0||
      mac&&preferences.runInBackground&&app.getLoginItemSettings().wasOpenedAtLogin;

    try{
      await startAccountWindow({hidden});
    }finally{
      accountWindowStarting=false;
    }

    if(quitting)return;

    if(hidden&&mac)app.dock?.hide();

    if(showAfterStartup){
      showWindow();

      if(queuedMenuPath!==null)
        showPage(queuedMenuPath);

      showAfterStartup=false;
      queuedMenuPath=null;
    }

    deepLinksReady=true;

    for(const value of pendingDeepLinks.splice(0)){
      const url=parseDesktopLink(value);
      if(!url)continue;
      if(isSignInLink(url))presentSignInRequest(url);
      else openIncomingPage(url);
    }

    app.on('activate',showWindow);
    app.on('browser-window-focus',(_event,target)=>{
      if(target===window)checkOnForeground();
    });
  });
  app.on('window-all-closed', () => {
    if(!mac&&!recoveringDashboard&&
       BrowserWindow.getAllWindows().length===0)
      app.quit();
  });
  app.on('before-quit', event => {
    summaries?.stop(window?.webContents);
    if(quitting)return;
    quitting=true;
    nativeAirPlay?.stopAll();
    if(!finder)return;
    event.preventDefault();
    void Promise.allSettled([finder.disconnect(),cloudFinder?.disconnect()]).finally(() => app.quit());
  });
}
