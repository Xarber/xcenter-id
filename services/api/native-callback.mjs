// SPDX-License-Identifier: AGPL-3.0-only

export const legacyCallbackScheme='authnjs-dashboard';
export const publicCallbackScheme='xcenter-id';

export function isNativeCallbackScheme(value){
  return value===legacyCallbackScheme||
         value===publicCallbackScheme;
}

export function nativeCallbackURL(route,scheme=legacyCallbackScheme){
  if(!isNativeCallbackScheme(scheme)||
     ![
       'session',
       'reauth',
       'folder-approval',
       'passkey-cleanup',
       'device-review'
     ].includes(route))
    throw new Error('Invalid native authentication callback.');

  return scheme+'://'+route;
}
