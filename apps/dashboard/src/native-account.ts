import {identityOrigin} from './service-domains.ts';
import {directoryCache,messageCacheQueue,changedPortrait,deletedMessageViews,cacheDashboardResponse,canCacheDashboardRead,requiresConnection,sanitizeDashboardRead,unavailableOffline} from './offline-dashboard-data';
import {mailChange,mailQuery,mergeMailbox,forgetMailRows} from './offline-mail-index';
import {offlineFilesPage} from './offline-file-index';

let accountCache:{token:string;owner:string;expires:number}|undefined;
let offlineMode=false;
export function setNativeOfflineSession(session:typeof accountCache,offline=false){
  accountCache=session;
  offlineMode=offline;
}
export function nativeOffline(){return offlineMode;}
export function currentNativeSession(token:string){
  return accountCache?.token===token&&accountCache.expires>Date.now();
}
import {
  canceledNativeSession,
  nativeCallbackURL,
  parseNativeCallback,
  publicCallbackScheme,
  defaultCallbackScheme,
  type NativeCallbackScheme
} from './native-callback';
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openAuthSessionAsync } from 'expo-web-browser';

export const accountHost = identityOrigin;
const sessionKey = 'authnjs.dashboard.nativeSession';

export class AccountRequestError extends Error {
  constructor(readonly status:number,message:string,readonly body?:any) { super(message); }
}

const messages=messageCacheQueue();
const portraits=messageCacheQueue();
const directory=directoryCache();
export function previewNativeDashboardRead(token:string,path:string,paint:(data:unknown)=>void){
  const session=accountCache;
  let active=true;
  if(!offlineMode&&session?.token===token&&session.expires>Date.now()&&canCacheDashboardRead(path)){
    void import('./native-offline-music').then(async cache=>{
      const saved=await cache.readNativeDashboardRead(session.owner,token,path);
      if(active&&session===accountCache&&session.expires>Date.now()&&saved!=null)paint(saved);
    }).catch(()=>{});
  }
  return ()=>{active=false;};
}

export async function nativeRequest(path:string, token?:string, data?:object, method=data?'POST':'GET',signal?:AbortSignal,onlineOnly=false) {
  const revision=messages.revision(),portraitRevision=portraits.revision();
  const directorySave=directory(path,method);
  const cacheRead=cacheDashboardResponse(path,method);
  const scoped=accountCache?.token===token?accountCache:undefined;
  if(offlineMode&&!onlineOnly){
    if(method!=='GET')throw new Error(requiresConnection());
    if(scoped&&token&&scoped.expires>Date.now()){
      const cache=await import('./native-offline-music');
      const stillValid=()=>scoped===accountCache&&offlineMode&&scoped.expires>Date.now()&&!signal?.aborted;
      const files=/^files(?:\?folder=([a-f0-9-]{36}))?$/.exec(path);
      if(files){
        const index=await cache.readNativeFileIndex(scoped.owner,token,files[1]??null).catch(()=>null);
        if(!stillValid())throw new Error(unavailableOffline());
        if(index)return offlineFilesPage(index);
        if(!files[1])return offlineFilesPage({folder:null,name:'Your files',folders:[],files:[]});
      }else if(mailQuery(path)){
        const page=await cache.readNativeMailbox(scoped.owner,token,path).catch(()=>null);
        if(stillValid()&&page)return page;
      }else if(canCacheDashboardRead(path)){
        const result=await cache.readNativeDashboardRead(scoped.owner,token,path).catch(()=>null);
        if(stillValid()&&result!==null)return result;
      }
    }
    throw new Error(unavailableOffline());
  }
  const response=await fetch(accountHost+'/account/'+path,{
    method, signal, credentials:'omit',
    headers:{
      'X-AuthNJS-Native':'account-manager','X-AuthNJS-Request':'account-consent',
      'X-AuthNJS-Device-Platform':Platform.OS,
      ...(path==='me'?{'X-XID-Avatar':'inline'}:{}),
      ...(token?{Authorization:'Bearer '+token}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  }).catch((failure:unknown)=>{
    // URLSession can reject with a plain Error while Wi-Fi remains connected.
    // Only classify failures of fetch itself. Never downgrade an HTTP denial.
    if(signal?.aborted||failure instanceof TypeError)throw failure;
    throw new TypeError(failure instanceof Error?failure.message:requiresConnection());
  });
  const result=await response.json().catch(()=>null);
  const removed=deletedMessageViews(path,method,data,response.status);
  if(removed.length&&(method==='GET'&&response.status===404||response.ok&&result?.deleted)&&scoped&&token)
    await messages.remove(()=>import('./native-offline-music').then(async cache=>{
      await Promise.all([cache.forgetNativeMessages(scoped.owner,token,removed),
        cache.updateNativeMailbox(scoped.owner,token,index=>forgetMailRows(index,removed))]);
    }));
  if(!response.ok)throw new AccountRequestError(response.status,result?.error??'X-Center ID could not complete this request.',result);
  if(method==='PATCH'&&scoped&&token&&result?.updated&&scoped===accountCache){
    const patch=mailChange(path,data,result.updated);
    if(patch)await messages.remove(()=>import('./native-offline-music').then(cache=>cache.updateNativeMailbox(scoped.owner,token,patch)));
  }
  if(directorySave&&result?.owner&&scoped&&result.owner!==scoped.owner)throw new AccountRequestError(403,'Sign in again.');
  const photos=changedPortrait(path,method,data);
  if(scoped&&token&&photos.length)await portraits.remove(()=>import('./native-offline-music').then(cache=>cache.forgetNativeMessages(scoped.owner,token,photos)));
  if(path==='files/secure/configure'&&token&&scoped&&data&&'folder' in data&&typeof data.folder==='string'){
    const folder=data.folder;
    await import('./native-offline-music').then(cache=>cache.forgetProtectedNativeFolder(scoped.owner,token,folder)).catch(()=>{});
  }
  if(cacheRead&&scoped&&token&&scoped===accountCache){
    const value=sanitizeDashboardRead(path,result);
    const save=async()=>{
      const cache=await import('./native-offline-music');
      if(scoped!==accountCache||scoped.expires<=Date.now()||signal?.aborted)return;
      if(path.startsWith('inbox?'))await cache.updateNativeMailbox(scoped.owner,token,index=>mergeMailbox(index,path,result));
      else await cache.saveNativeDashboardRead(scoped.owner,token,path,value);
    };
    if(directorySave&&value)await directorySave(save);
    else if(value&&path.startsWith('contacts/photo/'))void portraits.save(portraitRevision,save);
    else if(value&&(path.endsWith('/view')||path.startsWith('inbox?')))void messages.save(revision,save);
    else if(value)void save().catch(()=>{});
  }
  return result;
}

const randomSecret=()=>btoa(String.fromCharCode(...Crypto.getRandomBytes(32))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
export async function nativeSignInProof(){
  const verifier=randomSecret();
  const base64=await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,verifier,{encoding:Crypto.CryptoEncoding.BASE64});
  const challenge=base64.replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  return {verifier,challenge};
}
export async function nativePasskeySession(
  signUp=false,
  adding=false,
  username?:string,
  callbackScheme:NativeCallbackScheme=defaultCallbackScheme
) {
  const returnTo=nativeCallbackURL('session',callbackScheme);
  const {verifier,challenge}=await nativeSignInProof();
  const state=randomSecret();
  const params=new URLSearchParams({challenge,state});

  // Omit the new parameter for legacy compatibility.
  if(callbackScheme===publicCallbackScheme)
    params.set('callback_scheme',callbackScheme);
  const next='/native-session?'+params;
  const query=new URLSearchParams({continue:next});
  if(adding||username||signUp)query.set('addAccount','1');
  if(!signUp)query.set('passkey','1');
  if(username)query.set('username',username);
  const result=await openAuthSessionAsync(accountHost+(signUp?'/signup':'/signin')+'?'+query,returnTo);
  if(result.type!=='success')return null;
  const callback=parseNativeCallback(
    result.url,'session',callbackScheme
  );
  if(canceledNativeSession(callback,state))return null;
  const code=callback?.searchParams.get('code');

  if(!callback||
     callback.searchParams.get('state')!==state||
     [...callback.searchParams.keys()].some(
       key=>key!=='code'&&key!=='state'
     )||
     !code||
     !/^[A-Za-z0-9_-]{43}$/.test(code)){
    throw new Error('Could not validate the X-Center ID return.');
  }
  const exchanged=await nativeRequest('native/exchange',undefined,{code,state,verifier},'POST',undefined,true);
  return exchanged.token as string;
}

export const readSession=()=>SecureStore.getItemAsync(sessionKey);
export const saveSession=(token:string)=>SecureStore.setItemAsync(sessionKey,token,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
export const clearSession=()=>SecureStore.deleteItemAsync(sessionKey);

export async function nativeReauthenticate(
  token:string,
  callbackScheme:NativeCallbackScheme=defaultCallbackScheme
) {
  const request=await nativeRequest(
    'reauth/native',token,
    callbackScheme===publicCallbackScheme
      ?{callback_scheme:callbackScheme}:{}
  );

  const result=await openAuthSessionAsync(
    request.url,
    nativeCallbackURL('reauth',callbackScheme)
  );

  if(result.type!=='success')return false;

  const callback=parseNativeCallback(
    result.url,'reauth',callbackScheme
  );

  if(!callback||
     typeof request.state!=='string'||
     !/^[A-Za-z0-9_-]{43}$/.test(request.state)||
     callback.searchParams.get('state')!==request.state||
     [...callback.searchParams.keys()].some(key=>key!=='state'))
    throw new Error('Invalid confirmation return.');

  // A callback is not itself proof of recent authentication.
  const access=await nativeRequest('session/access',token);

  if(!access.confirmed)
    throw new Error('Identity confirmation was not completed.');

  return true;
}

export type StoredAccount = {token:string;id:string;username:string;name:string;hasPicture:boolean;sessionExpiresAt?:number};
const switcherKey='authnjs.dashboard.accounts.v1';
type StoredAccounts={active:string|null;entries:StoredAccount[]};

export async function readStoredAccounts():Promise<StoredAccounts>{
  const saved=await SecureStore.getItemAsync(switcherKey);
  if(saved){
    try{
      const value=JSON.parse(saved);
      if(Array.isArray(value.entries)&&value.entries.every((entry:StoredAccount)=>typeof entry.token==='string'&&typeof entry.id==='string')){
        return {active:typeof value.active==='string'?value.active:null,entries:value.entries.slice(0,3)};
      }
    }catch{}
  }
  return {active:await readSession(),entries:[]};
}

export async function saveStoredAccounts(value:StoredAccounts){
  await SecureStore.setItemAsync(switcherKey,JSON.stringify(value),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
  await clearSession();
}

export async function cleanupNativePasskeys(receipt?:string,callbackScheme:NativeCallbackScheme=defaultCallbackScheme){
  if(!receipt||!/^[A-Za-z0-9_-]{43}$/.test(receipt))return;
  // The browser consumes a short-lived receipt containing only revoked IDs.
  // It has no access to the native account bearer.
  const callback=nativeCallbackURL('passkey-cleanup',callbackScheme);
  const params=new URLSearchParams({
    native:'1',
    callback_scheme:callbackScheme
  });
  await openAuthSessionAsync(
    accountHost+'/passkey-cleanup?'+params+'#'+receipt,
    callback
  ).catch(()=>{});
}


/**
 * Compatibility browser review for older approval workflows.
 * A true result means the review sheet returned successfully,
 * not that the user approved the underlying authorization.
 */
export async function openNativeDeviceBrowserReview(
  token:string,
  target:{code:string}|{target:string},
  callbackScheme:NativeCallbackScheme=defaultCallbackScheme
):Promise<boolean>{
  const request=await nativeRequest('device/browser',token,{
    ...target,
    ...(callbackScheme===publicCallbackScheme
      ?{callback_scheme:callbackScheme}:{})
  });

  const destination=new URL(request.url);

  if(destination.origin!==accountHost||
     destination.pathname!=='/device/native'||
     destination.search||
     destination.username||
     destination.password||
     !/^#[A-Za-z0-9_-]{43}$/.test(destination.hash))
    throw new Error('Invalid device review location.');

  const result=await openAuthSessionAsync(
    destination.href,
    nativeCallbackURL('device-review',callbackScheme)
  );

  if(result.type!=='success')return false;

  const callback=parseNativeCallback(
    result.url,'device-review',callbackScheme
  );

  if(!callback||callback.search)
    throw new Error('Invalid device review return.');

  return true;
}
