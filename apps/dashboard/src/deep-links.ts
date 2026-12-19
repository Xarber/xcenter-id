import {identityOrigin} from './service-domains.ts';
// SPDX-License-Identifier: AGPL-3.0-only

export const desktopScheme='xcenter-id';
export const desktopOrigin=identityOrigin;

const maxLinkLength=16384;

const dashboardPaths=new Set([
  '/','/dashboard','/profile','/devices','/apps',
  '/permissions','/security','/storage','/files',
  '/items','/friends','/mail','/mail-clients','/settings',
  '/developer','/support','/admin','/changelog','/docs'
]);

export function parseDesktopLink(input:unknown){
  if(typeof input!=='string'||
     !input||
     input.length>maxLinkLength||
     /[\u0000-\u0020\u007f]/.test(input))return null;

  let url;

  try{
    url=new URL(input);

    if(url.protocol===desktopScheme+':'){
      if(url.username||url.password||url.port||url.hash)
        return null;

      if(url.hostname==='open'){
        if(!['','/'].includes(url.pathname)||
           [...url.searchParams.keys()].length!==1||
           url.searchParams.getAll('url').length!==1)
          return null;

        const target=url.searchParams.get('url');

        if(!target||
           target.length>maxLinkLength||
           /[\u0000-\u0020\u007f]/.test(target))
          return null;

        url=new URL(target);
      }else{
        const route=url.hostname
          ?'/'+url.hostname+url.pathname
          :url.pathname||'/';

        if(!/^\/[a-zA-Z0-9/_-]*$/.test(route)||
           route.startsWith('//'))return null;

        url=new URL(desktopOrigin+route+url.search);
      }
    }

    if(url.origin!==desktopOrigin||
       url.protocol!=='https:'||
       url.username||url.password||
       url.hash)return null;

    // Browser-originated authentication and passkey flows
    // must not be redirected into a different session.
    if(url.searchParams.has('browser')||
       url.searchParams.has('native'))return null;

    if(/^\/(?:account-approval|app-approval)\/[A-Za-z0-9_-]{43}$/.test(url.pathname)){
      if(url.search)return null;
      return url;
    }

    if(url.pathname==='/device'){
      const codes=url.searchParams.getAll('code');

      if([...url.searchParams.keys()].some(key=>key!=='code')||
         codes.length>1||
         codes.length===1&&!/^[A-Z0-9]{6}$/.test(codes[0]))
        return null;

      return url;
    }

    if(isBrowserAuthorization(url)){
      return url;
    }

    if(!dashboardPaths.has(url.pathname))return null;

    // Only ordinary navigation parameters are accepted.
    // Never accept credentials, callback codes or proofs.
    const allowed=url.pathname==='/files'
      ?new Set(['folder','app'])
      :new Set();

    for(const key of url.searchParams.keys()){
      if(!allowed.has(key)||
         url.searchParams.getAll(key).length!==1||
         !/^[a-zA-Z0-9_-]{1,160}$/.test(
           url.searchParams.get(key)??''
         ))return null;
    }

    return url;
  }catch{
    return null;
  }
}

export function isBrowserAuthorization(url:URL){
  return [
    '/auth','/authorize','/oauth/authorize','/oidc/authorize'
  ].includes(url.pathname)||
    /^\/interaction\/[a-zA-Z0-9_-]{1,160}$/.test(url.pathname);
}

export function isSignInLink(url:URL){
  return url.pathname==='/device'||
    /^\/(?:account-approval|app-approval)\/[A-Za-z0-9_-]{43}$/.test(url.pathname)||
    isBrowserAuthorization(url);
}

export function desktopHandoff(input:unknown){
  const url=parseDesktopLink(input);

  if(!url)return null;

  const handoff=new URL(desktopScheme+'://open');
  handoff.searchParams.set('url',url.href);

  return handoff.href;
}
