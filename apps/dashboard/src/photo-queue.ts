// SPDX-License-Identifier: AGPL-3.0-only
export function visibleFiles<T extends {favorite?:boolean}>(files:readonly T[],library:boolean,favoritesOnly:boolean){
  return files.filter(file=>!library||!favoritesOnly||file.favorite);
}
export function viewerQueue<T extends {id:string}>(files:readonly T[],library:boolean,selected:string|null,offline:boolean,available:(file:T)=>boolean){
  if(!selected)return [];
  const visible=files.filter(file=>(library||file.id===selected)&&(!offline||available(file)));
  return visible.some(file=>file.id===selected)?visible:[];
}
