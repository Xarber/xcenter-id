import {messageCacheQueue,changedPortrait,deletedMessageViews,canCacheDashboardRead,requiresConnection,sanitizeDashboardRead,unavailableOffline} from './offline-dashboard-data';
import {offlineFilesPage} from './offline-file-index';

let serviceUnavailable=false;
export function setServiceUnavailable(value:boolean){serviceUnavailable=value;}
export function webOffline(){return serviceUnavailable||!navigator.onLine||/\bXCenterIDOffline\/1\b/.test(navigator.userAgent);}
export type Identity = { username:string; givenName:string; surname:string; birthday?:string; ageRange?:string; hasPicture:boolean; avatar?:string };
export type Account = {id?:string;verified?:boolean;externalMailLimits?:{daily:number|null;monthly:number|null;usedToday:number;usedMonth:number}; name:string; profile:Identity|null; pendingUsername?:string; passkeys:{id:string;label:string;created:number}[];
  emails:{address:string;verified:number}[]; emailCodeEnabled?:boolean; emailIncomingEnabled?:boolean; emailCodeAddress?:string|null; emailCodeAddresses?:string[]; canSendMail?:boolean; canReceiveMail?:boolean; externalMail?:boolean; externalMailSubmission?:boolean; mailbox?:string; admin?:boolean };

export class AccountApiError extends Error {
  constructor(readonly status:number,readonly body:{error?:string;code?:string;folder?:string;method?:'pin'|'passkey'}|null){
    super(body?.error??'This action could not be completed.');
  }
}

const messages=messageCacheQueue();
const portraits=messageCacheQueue();
export async function api(path:string, payload?:object, method = payload ? 'POST' : 'GET', signal?:AbortSignal,probe=false) {
  const revision=messages.revision(),portraitRevision=portraits.revision();
  const cacheRead=(method==='GET'||method==='PUT'&&path.startsWith('connected-apps/'))&&canCacheDashboardRead(path)||
    method==='POST'&&['file-container-preferences','calendar','contacts'].includes(path);
  if(probe&&(path!=='me'||method!=='GET'||payload))throw new Error(requiresConnection());
  if(webOffline()&&!probe){
    if(method!=='GET')throw new Error(requiresConnection());
    const cache=await import('./offline-music.web');
    const owner=cache.offlineVaultOwner();
    if(owner){
      const files=/^files(?:\?folder=([a-f0-9-]{36}))?$/.exec(path);
      if(files){
        const index=await cache.readWebFileIndex(owner,files[1]??null).catch(()=>null);
        if(owner!==cache.offlineVaultOwner()||signal?.aborted)throw new Error(unavailableOffline());
        if(index)return offlineFilesPage(index);
        if(!files[1])return offlineFilesPage({folder:null,name:'Your files',folders:[],files:[]});
      }else if(canCacheDashboardRead(path)){
        const cached=await cache.readWebDashboardRead(owner,owner+'/screen/'+path).catch(()=>null);
        if(owner===cache.offlineVaultOwner()&&!signal?.aborted&&cached!==null)return cached;
      }
    }
    throw new Error(unavailableOffline());
  }
  const removed=deletedMessageViews(path,method,payload);
  const offlineBefore=removed.length||cacheRead&&path!=='me'
    ?(await import('./offline-music.web')).offlineVaultOwner():null;
  const response = await fetch('/account/'+path,{ method, signal, cache:'no-store', ...(path==='me'?{headers:{'X-XID-Avatar':'inline'}}:{}), ...(payload ? {
    headers:{'Content-Type':'application/json','X-AuthNJS-Request':'account-consent'},body:JSON.stringify(payload),
  } : {}) });
  const result = await response.json().catch(() => null);
  signal?.throwIfAborted();
  const expired=response.status===404?deletedMessageViews(path,method,payload,response.status):removed;
  if(offlineBefore&&expired.length&&(method==='GET'&&response.status===404||response.ok&&result?.deleted))
    await messages.remove(()=>import('./offline-music.web').then(cache=>cache.forgetWebMessages(offlineBefore,expired)));
  if (!response.ok) throw new AccountApiError(response.status,result);
  const photos=changedPortrait(path,method,payload);
  if(offlineBefore&&photos.length)await portraits.remove(()=>import('./offline-music.web').then(cache=>cache.forgetWebMessages(offlineBefore,photos)));
  if(path==='files/secure/configure'&&payload&&'folder' in payload&&typeof payload.folder==='string'){
    const cache=await import('./offline-music.web');
    const owner=cache.offlineVaultOwner();
    if(owner)await cache.forgetProtectedWebFolder(owner,payload.folder).catch(()=>{});
  }
  if(cacheRead){
    const cache=await import('./offline-music.web');
    if(path==='me'&&result?.account?.id&&result.sessionExpiresAt){
      const snapshot=sanitizeDashboardRead(path,result);
      cache.selectOfflineVaultOwner(result.account.id,result.sessionExpiresAt);
      if(snapshot)void cache.saveWebDashboardRead(result.account.id,result.account.id+'/screen/me',snapshot).catch(()=>{});
    }else if(offlineBefore&&cache.offlineVaultOwner()===offlineBefore){
      const value=sanitizeDashboardRead(path,result);
      const save=async()=>{
        if(value&&offlineBefore===cache.offlineVaultOwner()&&!signal?.aborted)
          await cache.saveWebDashboardRead(offlineBefore,offlineBefore+'/screen/'+path,value);
      };
      if(path.startsWith('contacts/photo/'))void portraits.save(portraitRevision,save);
      else if(path.endsWith('/view'))void messages.save(revision,save);
      else void save().catch(()=>{});
    }
  }
  return result;
}

export function fileAsBase64(file: Blob) {
  return new Promise<string>((resolve,reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}

export async function profilePhoto(file: File, dimension=256) {
  if (file.size > 12 * 1024 * 1024 || !/^image\/(jpeg|png|webp|avif)$/.test(file.type)) {
    throw new Error('Choose a JPEG, PNG, WebP or AVIF image under 12 MB.');
  }
  const source = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = source;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = dimension;
    const size = Math.min(img.naturalWidth,img.naturalHeight);
    canvas.getContext('2d')?.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,dimension,dimension);
    return canvas.toDataURL('image/jpeg',.78).split(',')[1];
  } finally { URL.revokeObjectURL(source); }
}

// Restrict optimistic rendering to the same allowlist as offline reads.
// Never use a snapshot as the return value of an authorization check.
export function previewDashboardReads(paths:string[],paint:(data:any[])=>void){
  let active=true;
  if(!webOffline()&&paths.every(canCacheDashboardRead)){
    void import('./offline-music.web').then(async cache=>{
      const owner=cache.offlineVaultOwner();
      if(!owner)return;
      const rows=await Promise.all(paths.map(path=>cache.readWebDashboardRead(owner,owner+'/screen/'+path)));
      if(active&&cache.offlineSessionExpiry(owner)&&rows.every(row=>row!=null))paint(rows);
    }).catch(()=>{});
  }
  return ()=>{active=false;};
}
