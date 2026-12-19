// SPDX-License-Identifier: AGPL-3.0-only
// Each mounted folder owns one observer. Stack previews share it until that
// folder is removed or the account/session changes.
export function downloadObserver<T>(){
  let current:T|undefined;
  const listeners=new Set<()=>void>();
  return {
    snapshot:()=>current,
    subscribe(listener:()=>void){
      listeners.add(listener);
      return ()=>{listeners.delete(listener);};
    },
    publish(value:T|undefined){
      if(current===value)return;
      current=value;
      for(const listener of listeners)listener();
    },
  };
}
