// SPDX-License-Identifier: AGPL-3.0-only
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktopSettings',{
  check:(digest=null)=>ipcRenderer.invoke('xid-desktop-settings:check',digest),
  restart:()=>ipcRenderer.invoke('xid-desktop-settings:restart'),
  get:()=>ipcRenderer.invoke('xid-desktop-settings:get'),
  copyDiagnostics:()=>ipcRenderer.invoke(
    'xid-desktop-settings:copy-diagnostics'
  ),
  diagnostics:()=>ipcRenderer.invoke(
    'xid-desktop-settings:diagnostics'
  ),
  set:(settings)=>ipcRenderer.invoke('xid-desktop-settings:set',settings),
});
