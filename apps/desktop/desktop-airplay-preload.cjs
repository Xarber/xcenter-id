// SPDX-License-Identifier: AGPL-3.0-only

const {
  contextBridge,
  ipcRenderer
}=require('electron');

if(
  process.isMainFrame&&
  process.platform==='darwin'&&
  location.origin==='https://id.xcenter.it'
){
  contextBridge.exposeInMainWorld(
    'xidDesktopAirPlay',
    {
      start:input=>ipcRenderer.invoke(
        'xid-airplay:start',input
      ),

      status:lease=>ipcRenderer.invoke(
        'xid-airplay:status',lease
      ),

      stop:lease=>ipcRenderer.invoke(
        'xid-airplay:stop',lease
      )
    }
  );
}
