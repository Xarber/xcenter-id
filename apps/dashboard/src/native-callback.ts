// SPDX-License-Identifier: AGPL-3.0-only
import {nativeReturn} from './authorization-route.ts';

export const legacyCallbackScheme='authnjs-dashboard' as const;
export const publicCallbackScheme='xcenter-id' as const;

export type NativeCallbackScheme=
  typeof legacyCallbackScheme|typeof publicCallbackScheme;

export const nativeCallbackRoutes=[
  'session',
  'reauth',
  'folder-approval',
  'passkey-cleanup',
  'device-review'
] as const;

export type NativeCallbackRoute=typeof nativeCallbackRoutes[number];

// Preserve installed-client compatibility until migration.
export const defaultCallbackScheme:NativeCallbackScheme=
  legacyCallbackScheme;

export function isNativeCallbackScheme(
  value:unknown
):value is NativeCallbackScheme{
  return value===legacyCallbackScheme||
         value===publicCallbackScheme;
}

export function nativeCallbackURL(
  route:NativeCallbackRoute,
  scheme:NativeCallbackScheme=defaultCallbackScheme
):string{
  if(!isNativeCallbackScheme(scheme)||
     !nativeCallbackRoutes.includes(route))
    throw new Error('Invalid authentication callback.');

  return scheme+'://'+route;
}

export function nativeSessionCancellation(continuation:string|null):string|null{
  if(!continuation||!nativeReturn.test(continuation))return null;
  const params=new URLSearchParams(continuation.slice(continuation.indexOf('?')+1));
  const scheme=params.get('callback_scheme')??defaultCallbackScheme;
  const state=params.get('state');
  if(!state||!isNativeCallbackScheme(scheme))return null;
  return nativeCallbackURL('session',scheme)+'?'+new URLSearchParams({error:'access_denied',state});
}

export function canceledNativeSession(callback:URL|null,state:string){
  return callback?.searchParams.get('state')===state&&callback.searchParams.get('error')==='access_denied'&&
    [...callback.searchParams.keys()].length===2;
}

export function parseNativeCallback(
  input:unknown,
  route:NativeCallbackRoute,
  scheme:NativeCallbackScheme
):URL|null{
  if(typeof input!=='string'||
     input.length>16384||
     /[\u0000-\u0020\u007f]/.test(input)||
     !isNativeCallbackScheme(scheme))
    return null;

  try{
    const url=new URL(input);

    if(url.protocol!==scheme+':'||
       url.hostname!==route||
       url.username||
       url.password||
       url.port||
       url.pathname||
       url.hash)return null;

    // Reject ambiguous repeated parameters.
    for(const key of url.searchParams.keys()){
      if(url.searchParams.getAll(key).length!==1)
        return null;
    }

    return url;
  }catch{
    return null;
  }
}

// This only identifies callback URLs. It does NOT validate
// or authorize an authentication transaction.
export function isAuthenticationCallback(input:unknown):boolean{
  if(typeof input!=='string')return false;

  try{
    const url=new URL(input);
    return isNativeCallbackScheme(url.protocol.slice(0,-1))&&
      nativeCallbackRoutes.some(route=>route===url.hostname);
  }catch{
    return false;
  }
}
