// SPDX-License-Identifier: AGPL-3.0-only
export const primaryTabIds = ['dashboard','devices','apps','files','mail'] as const;
export type PrimaryTab = typeof primaryTabIds[number];
export type NativeRoute<Page extends string=string> = {page:Page;permissionClient:string;backupClient?:string};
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
