// SPDX-License-Identifier: AGPL-3.0-only
import type {DeviceReview} from './DeviceApprovalReview';

export const primaryTabIds = ['dashboard','devices','apps','files','mail'] as const;
export type PrimaryTab = typeof primaryTabIds[number];
export type NativeDetail =
  | { kind: 'developer-profile' | 'developer-register' | 'profile-edit' | 'profile-username' | 'profile-email' | 'profile-visibility' | 'admin-usernames' | 'admin-volumes' }
  | { kind: 'device-review'; review: DeviceReview }
  | { kind: 'admin-app'; id: string; owner?: string }
  | { kind: 'developer-app' | 'developer-config' | 'admin-support' | 'mail-message' | 'friend-source'; id: string }
  | { kind: 'app-storage' | 'service-files' | 'service-collection'; id: string; admin?: boolean; collection?: string }
  | { kind: 'admin-account'; id: string };

export const nativeDetailTitles: Record<NativeDetail['kind'], string> = {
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
