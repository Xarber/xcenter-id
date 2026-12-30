// SPDX-License-Identifier: AGPL-3.0-only
// Only the provider's immutable, public PNG routes may use the shared cache.
export const isPublicIcon=(path:unknown):path is string=>
  typeof path==='string'&&/^\/public\/app-icons\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\?v=[0-9a-f]{16}$/.test(path);

type Loader=(path:string)=>Promise<string|undefined>;

// An app may appear in several parts of a screen at once. Share the pending
// lookup, including disk reads. The durable cache owns the image afterwards.
export function artworkRequests(load:Loader){
  const pending=new Map<string,Promise<string|undefined>>();
  return (key:string)=>{
    if(!isPublicIcon(key))return Promise.resolve(undefined);
    const active=pending.get(key);
    if(active)return active;
    const request=Promise.resolve().then(()=>load(key)).catch(()=>undefined).finally(()=>pending.delete(key));
    pending.set(key,request);
    return request;
  };
}
