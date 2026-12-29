// SPDX-License-Identifier: AGPL-3.0-only
// Disable actions requiring a server. Uploads to known ordinary destinations can queue.
type Target={secure?:boolean;hidden?:boolean;folder?:boolean};
export function fileActions(offline:boolean,ordinary:boolean,items:readonly Target[],total:number){
  const files=items.length>0&&items.every(item=>!item.folder);
  const writable=!offline&&items.length>0&&items.every(item=>!item.secure&&!item.hidden);
  return {
    all:total>0&&items.length===total,
    canSelect:!offline&&total>0,
    upload:!offline||ordinary,
    download:!offline&&files,
    share:!offline&&ordinary&&files,
    keep:!offline&&ordinary&&files,
    move:writable,
    delete:writable,
  };
}

// A changing query resets the page in the component. Never mount the entire address book.
export const friendBatch=30;
export function shareCandidates<T extends {username:string}>(friends:readonly T[],query:string,limit:number){
  const search=query.trim().replace(/^@/,'').toLowerCase();
  const matches:T[]=[];
  for(const person of friends){
    if(search&&!person.username.toLowerCase().includes(search))continue;
    if(matches.length>=limit)return {matches,more:true};
    matches.push(person);
  }
  return {matches,more:false};
}
