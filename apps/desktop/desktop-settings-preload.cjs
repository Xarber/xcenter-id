// SPDX-License-Identifier: AGPL-3.0-only
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktopSettings',{
  get:()=>ipcRenderer.invoke('xid-desktop-settings:get'),
  set:(settings)=>ipcRenderer.invoke('xid-desktop-settings:set',settings),
});
