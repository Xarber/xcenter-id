// SPDX-License-Identifier: AGPL-3.0-only
import type {DeviceReview} from './DeviceApprovalReview';

export const primaryTabIds = ['dashboard','devices','apps','files','mail'] as const;
export type PrimaryTab = typeof primaryTabIds[number];
export type NativeDetail =
  | { kind: 'contact' | 'contact-edit'; id: string }
  | { kind: 'developer-profile' | 'developer-register' | 'profile-edit' | 'profile-username' | 'profile-email' | 'profile-visibility' | 'admin-usernames' | 'admin-volumes' }
  | { kind: 'mail-settings' }
  | { kind: 'device-review'; review: DeviceReview }
  | { kind: 'admin-app'; id: string; owner?: string }
  | { kind: 'developer-app' | 'developer-config' | 'admin-support' | 'mail-message' | 'friend-source'; id: string }
  | { kind: 'app-storage' | 'service-files' | 'service-collection'; id: string; admin?: boolean; collection?: string }
  | { kind: 'admin-account'; id: string };

export const nativeDetailTitles: Record<NativeDetail['kind'], string> = {
  'contact': 'Contact',
  'contact-edit': 'Edit contact',
  'device-review': 'Review sign-in',
  'admin-app': 'Registered application',
  'developer-profile': 'Developer profile',
  'developer-register': 'Register an app',
  'developer-app': 'Application',
  'developer-config': 'App configuration',
  'profile-edit': 'Edit profile',
  'profile-username': 'Change username',
  'profile-visibility': 'Public profile settings',
  'friend-source': 'Shared app data',
  'profile-email': 'Email addresses',
  'admin-usernames': 'Username requests',
  'admin-volumes': 'Server storage',
  'admin-account': 'Account',
  'admin-support': 'Support request',
  'app-storage': 'Application database',
  'service-files': 'Service storage',
  'service-collection': 'Collection',
  'mail-message': 'Message',
  'mail-settings': 'Addresses and limits',
};

export type NativeRoute<Page extends string=string> = {page:Page;permissionClient:string;backupClient?:string;detail?:NativeDetail};

export function nativeRouteKey(route:NativeRoute):string {
  const {detail}=route;
  return JSON.stringify([route.page,route.permissionClient,route.backupClient??null,
    detail?.kind??null,detail&&'id' in detail?detail.id:null,
    detail&&'owner' in detail?detail.owner??null:null,
    detail&&'admin' in detail?!!detail.admin:false,
    detail&&'collection' in detail?detail.collection??null:null]);
}

export function pushNativeRoute<Route extends NativeRoute>(stack:Route[],route:Route,parent?:string):Route[]{
  if(parent&&nativeRouteKey(stack[stack.length-1])!==parent)return stack;
  const key=nativeRouteKey(route);
  const existing=stack.findIndex(item=>nativeRouteKey(item)===key);
  return existing<0?[...stack,route]:stack.slice(0,existing+1);
}

export function dismissNativeRoute<Route extends NativeRoute>(stack:Route[],key:string,count=1):Route[]{
  if(nativeRouteKey(stack[stack.length-1])!==key)return stack;
  return stack.slice(0,Math.max(1,stack.length-Math.max(1,count)));
}

export function isPrimaryTab(page:string):page is PrimaryTab{
  return (primaryTabIds as readonly string[]).includes(page);
}
export function primaryTabFor(page:string):PrimaryTab{
  return isPrimaryTab(page)?page:page==='permissions'?'apps':'dashboard';
}
export function nativeRoute<Page extends string>(page:Page,client?:string):NativeRoute<Page>{
  return {page,permissionClient:page==='permissions'?client??'':'',...(page==='apps'&&client?{backupClient:client}:{})};
}

export function pushFileScreen<Screen extends {key:string}>(stack:Screen[], screen:Screen):Screen[]{
  const existing=stack.findIndex(item=>item.key===screen.key);
  return existing<0?[...stack,screen]:stack.slice(0,existing+1);
}


/** Anchor secondary sidebar screens at the corresponding primary tab. */
export function sidebarNativeRoutes<Page extends string>(page:Page,root:Page,client?:string):NativeRoute<Page>[] {
  const target=nativeRoute(page,client);
  const anchor=nativeRoute(root);
  return nativeRouteKey(anchor)===nativeRouteKey(target)?[anchor]:[anchor,target];
}


/** Navigation belongs to one authenticated account session. */
export type NativeTabState<Page extends string>={
  selected:PrimaryTab;
  stacks:Record<PrimaryTab,NativeRoute<Page>[]>;
};

export function createNativeTabState<
  Page extends string
>(
  rootFor:(tab:PrimaryTab)=>Page
):NativeTabState<Page>{
  return {
    selected:'dashboard',
    stacks:Object.fromEntries(
      primaryTabIds.map(tab=>[
        tab,[nativeRoute(rootFor(tab))]
      ])
    ) as Record<PrimaryTab,NativeRoute<Page>[]>
  };
}

export function selectNativeTab<Page extends string>(
  state:NativeTabState<Page>,
  selected:PrimaryTab
):NativeTabState<Page>{
  if(selected===state.selected)return state;

  // A device authorization review is a transient,
  // session-bound security decision, not a saved page.
  const leaving=state.stacks[state.selected];

  const reviewIndex=leaving.findIndex(
    route=>route.detail?.kind==='device-review'
  );

  const stacks=reviewIndex>0
    ?{
      ...state.stacks,
      [state.selected]:leaving.slice(0,reviewIndex)
    }
    :state.stacks;

  return {...state,selected,stacks};
}

export function replaceNativeTabStack<
  Page extends string
>(
  state:NativeTabState<Page>,
  routes:NativeRoute<Page>[]
):NativeTabState<Page>{
  if(!routes.length)return state;

  const selected=primaryTabFor(routes[0].page);

  const next=selectNativeTab(state,selected);

  return {
    ...next,
    stacks:{
      ...next.stacks,
      [selected]:routes
    }
  };
}

export function pushActiveTabRoute<
  Page extends string
>(
  state:NativeTabState<Page>,
  owner:PrimaryTab,
  route:NativeRoute<Page>,
  parent?:string
):NativeTabState<Page>{
  if(state.selected!==owner)return state;

  const current=state.stacks[owner];
  const next=pushNativeRoute(current,route,parent);

  if(next===current)return state;

  return {
    ...state,
    stacks:{
      ...state.stacks,
      [owner]:next
    }
  };
}

export function dismissActiveTabRoute<
  Page extends string
>(
  state:NativeTabState<Page>,
  owner:PrimaryTab,
  key:string,
  count=1
):NativeTabState<Page>{
  if(state.selected!==owner)return state;

  const current=state.stacks[owner];
  const next=dismissNativeRoute(current,key,count);

  if(next===current)return state;

  return {
    ...state,
    stacks:{
      ...state.stacks,
      [owner]:next
    }
  };
}

/**
 * Discard private preview state and protected folders.
 * Retain only the verified ordinary folder prefix.
 */
export function retainOrdinaryFileRoutes<
  Route extends {
    folder:string|null;
    ordinary?:boolean;
    preview?:unknown;
    app?:unknown;
  }
>(
  routes:Route[]
):Route[]{
  if(!routes.length)return routes;

  const retained=[routes[0]];

  for(const route of routes.slice(1)){
    if(
      route.preview||
      route.app||
      !route.folder||
      route.ordinary!==true
    )break;

    retained.push(route);
  }

  return retained;
}
