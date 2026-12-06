import {app, BrowserWindow, dialog, Menu, session, shell} from 'electron';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {destinations, desktopNavigation, externalNavigation, issuer} from './navigation.mjs';
import {createFinderIntegration} from './finder.mjs';

const offlinePage = fileURLToPath(new URL('./offline.html', import.meta.url));
const mac = process.platform === 'darwin';
let window;
let finder;

function openExternal(url) {
  const validated = externalNavigation(url);
  if (validated) void shell.openExternal(validated).catch(() => undefined);
}

function showPage(path = '/') {
  if (!window) return;
  void window.loadURL(issuer + path).catch(() => undefined);
}

function showFinderError(error) {
  if (window) void dialog.showMessageBox(window, {type: 'warning', title: 'X-Center ID Files',
    message: error.message, buttons: ['OK']});
}

function setMenu() {
  const items = Object.entries(destinations).map(([label, path], index) => ({
    label, accelerator: 'CommandOrControl+' + (index + 1), click: () => showPage(path),
  }));
  if (mac) items.push({type: 'separator'},
    {label: 'Mount Files in Finder', click: () => void finder.mount().catch(showFinderError)},
    {label: 'App containers in Finder', click: () => void finder.openApps().catch(showFinderError)},
    {label: 'Lock Finder folders', click: () => void finder.lock().catch(showFinderError)},
    {label: 'Disconnect Finder', click: () => void finder.disconnect().catch(showFinderError)});
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{role: 'appMenu'}] : []),
    {label: 'Go', submenu: items},
    {role: 'editMenu'},
    {label: 'View', submenu: [
      {label: 'Reload', accelerator: 'CommandOrControl+R', click: () => {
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

function createWindow(accountSession) {
  window = new BrowserWindow({
    title: 'X-Center ID', width: 1200, height: 860, minWidth: 420, minHeight: 520, show: false,
    autoHideMenuBar: !mac, backgroundColor: '#101c36',
    webPreferences: {
      session: accountSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  const contents = window.webContents;
  contents.setUserAgent(contents.getUserAgent().replace(/ Electron\/[^ ]+/i, '') + ' XCenterIDDesktop/' + app.getVersion());
  contents.on('will-navigate', event => {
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
    if (mainFrame && code !== -3 && desktopNavigation(url)) void window?.loadFile(offlinePage).catch(() => undefined);
  });
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => {
    window = undefined;
    if (finder) void finder.disconnect(true).catch(() => undefined);
  });
  showPage();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    const accountSession = session.fromPartition('persist:xcenter-id');
    accountSession.setPermissionCheckHandler(() => false);
    accountSession.setPermissionRequestHandler((_contents, _permission, finish) => finish(false));
    if (mac) finder = createFinderIntegration(accountSession, async path => {
      // LaunchServices may synchronously query the mounted filesystem. Run it
      // outside Electron's main process so the WebDAV server can answer.
      try{await promisify(execFile)('/usr/bin/open',[path],{timeout:15000});return '';}
      catch{return 'Finder could not open the mounted volume.';}
    }, {
      showApproval:async ({ticket,method})=>{
        const url=issuer+'/files#finder-approval='+ticket;
        if(method==='passkey'){await shell.openExternal(url);return;}
        const approval=new BrowserWindow({title:'Unlock folder',width:520,height:500,parent:window,modal:true,
          webPreferences:{session:accountSession,sandbox:true,contextIsolation:true,nodeIntegration:false}});
        approval.webContents.on('will-navigate',event=>{if(!desktopNavigation(event.url))event.preventDefault();});
        approval.webContents.on('will-redirect',event=>{if(event.isMainFrame&&!desktopNavigation(event.url))event.preventDefault();});
        approval.webContents.setWindowOpenHandler(()=>({action:'deny'}));
        await approval.loadURL(url);
        return ()=>{if(!approval.isDestroyed())approval.close();};
      },
      notifyReveal:()=>dialog.showMessageBox(window,{type:'info',message:'Hidden folder revealed',detail:'Refresh or reopen the folder in Finder, then open the revealed folder to unlock it.',buttons:['OK']}),
    });
    setMenu();
    createWindow(accountSession);
    app.on('activate', () => { if (!window) createWindow(accountSession); });
  });
  app.on('window-all-closed', () => { if (!mac) app.quit(); });
  let quitting = false;
  app.on('before-quit', event => {
    if (!finder || quitting) return;
    event.preventDefault();
    quitting = true;
    void finder.disconnect(true).catch(() => undefined).finally(() => app.quit());
  });
}
