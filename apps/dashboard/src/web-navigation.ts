// SPDX-License-Identifier: AGPL-3.0-only
const section=/^\/(?:dashboard|profile(?:\/(?:visibility|username|developer))?|devices|security|apps(?:\/[A-Za-z0-9_-]{1,100}\/backups)?|permissions(?:\/[A-Za-z0-9_-]{1,100})?|storage|files|friends|items|calendar|contacts|mail(?:\/[a-f0-9-]{36})?|mail-clients|settings|support|admin(?:\/users\/[a-z0-9._-]{3,24})?|developer(?:\/storage\/[a-f0-9-]{36})?|changelog(?:\/(?:authnjs-)?\d+\.\d+\.\d+)?)\/?$/;
export function dashboardRoute(url:URL,origin:string){
  if(url.origin!==origin||url.username||url.password||url.hash)return false;
  if(url.pathname==='/'&&!url.search)return true;
  if(!section.test(url.pathname))return false;
  // Authentication continuations and account-adding flows remain separate documents.
  if(url.searchParams.has('continue')||url.searchParams.has('addAccount')||url.searchParams.has('request'))return false;
  return true;
}
export function sameNestedRoute(from:URL,to:URL){
  // Contacts, Files and Mail manage subfolders/message history locally. Never remount
  // their content for their own Back/Forward events.
  return (from.pathname==='/contacts'&&to.pathname==='/contacts')||
    (from.pathname==='/files'&&to.pathname==='/files')||
    (/^\/mail(?:\/|$)/.test(from.pathname)&&/^\/mail(?:\/|$)/.test(to.pathname));
}
export function routeKey(url:URL){return url.pathname+url.search+url.hash;}

// The return route is never an arbitrary URL or an authentication endpoint.
export function addAccountHref(returnTo:string,origin:string){
  const url=new URL(returnTo,origin);
  const query=new URLSearchParams({addAccount:'1'});
  if(dashboardRoute(url,origin))query.set('returnTo',routeKey(url));
  return '/signin?'+query;
}
export function cancelAddAccount(continuation:string|null,returnTo:string|null,origin:string){
  if(continuation)return /^\/account-approval\/[A-Za-z0-9_-]{43}$/.test(continuation)?continuation+'?choose=1':continuation;
  if(returnTo?.startsWith('/')){
    try{const url=new URL(returnTo,origin);if(dashboardRoute(url,origin))return routeKey(url);}catch{}
  }
  return '/dashboard';
}


export const webTabIds=[
  'dashboard','devices','apps','files','mail'
] as const;

export type WebTabId=typeof webTabIds[number];

export function webTabFor(url:URL):WebTabId{
  const page=url.pathname.split('/')[1];

  if(page==='apps'||page==='permissions')
    return 'apps';

  if(page==='files')return 'files';
  if(page==='devices')return 'devices';
  if(page==='mail')return 'mail';

  return 'dashboard';
}

/**
 * Only ordinary route descriptors are retained.
 * Never retain account continuations, credentials,
 * protected folder grants or arbitrary URLs.
 */
export function restorableWebRoute(
  url:URL,
  origin:string,
  ordinaryFolderRoute:string|null
):string|null{
  if(!dashboardRoute(url,origin))
    return null;

  const tab=webTabFor(url);
  const fallback='/'+tab;

  if(tab==='files'){
    if(!url.search)return '/files';

    const keys=[...url.searchParams.keys()];
    const id=url.searchParams.get('folder');

    if(
      keys.length===1&&keys[0]==='folder'&&
      id&&/^[a-f0-9-]{36}$/i.test(id)&&
      routeKey(url)===ordinaryFolderRoute
    )return routeKey(url);

    return '/files';
  }

  if(url.search)return fallback;

  if(tab==='mail')
    return /^\/mail(?:\/[a-f0-9-]{36})?$/
      .test(url.pathname)
      ?url.pathname:'/mail';

  if(tab==='apps')
    return url.pathname;

  if(tab==='devices')
    return '/devices';

  if(
    /^\/(?:dashboard|profile(?:\/(?:visibility|username))?|settings|friends|items|calendar|contacts|storage|support|mail-clients)$/
      .test(url.pathname)
  )return url.pathname;

  return '/dashboard';
}

export class WebTabMemory{
  private scope:string|null=null;
  private routes=new Map<WebTabId,string>();

  setScope(scope:string|null){
    if(scope===this.scope)return;

    this.scope=scope;
    this.routes.clear();
  }

  remember(
    url:URL,
    origin:string,
    ordinaryFolderRoute:string|null
  ){
    if(!this.scope)return;

    const route=restorableWebRoute(
      url,origin,ordinaryFolderRoute
    );

    if(route)
      this.routes.set(webTabFor(url),route);
  }

  target(
    tab:WebTabId,
    current:URL,
    origin:string
  ){
    // Selecting an already-active tab is not a request
    // to reset that tab to its root.
    if(
      dashboardRoute(current,origin)&&
      webTabFor(current)===tab
    )return routeKey(current);

    return this.routes.get(tab)??'/'+tab;
  }
}

// These are display routes only. Server checks still decide every privileged
// read and every mutation. Never optimistically mount approval continuations.
export function cachedDashboardRoute(url:URL,origin:string){
  if(!dashboardRoute(url,origin))return false;
  const page=url.pathname.split('/')[1];
  if(['admin','developer','support'].includes(page))return false;
  if(url.search)return page==='files'&&/^\?folder=[a-f0-9-]{36}$/.test(url.search);
  return true;
}
