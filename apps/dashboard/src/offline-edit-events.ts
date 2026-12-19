// SPDX-License-Identifier: AGPL-3.0-only
// Tells open viewers which offline text edits the server has just applied,
// so they can adopt the new checksum instead of saving against the old one.
type Listener=(files:readonly string[])=>void;
const listeners=new Set<Listener>();

export function offlineEditsSynced(files:readonly string[]){
  for(const listener of [...listeners]){
    try{listener(files);}catch{}
  }
}

export function onOfflineEditsSynced(listener:Listener){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
