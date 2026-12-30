// SPDX-License-Identifier: AGPL-3.0-only
export const notificationPath='tracked-items?view=notifications';
export type Channels={friends:boolean;apps:boolean};

export function savedNotifications(value:unknown){
  const {owner,preferences}=(value??{}) as {owner?:string;preferences?:Partial<Channels>};
  if(typeof owner!=='string'||!owner||typeof preferences?.friends!=='boolean'||typeof preferences.apps!=='boolean')
    return null;
  return {owner,preferences:{friends:preferences.friends,apps:preferences.apps}};
}

// A previous server may return a full listing. Show it online only.
// Never infer opt-in from the empty events array of a saved item listing.
export function notificationState(value:unknown,owner:string,online:boolean){
  const saved=savedNotifications(value);
  const legacy=value as {events?:unknown[];items?:unknown[];owner?:string;pushKey?:string}|null;
  if(!owner||legacy?.owner!==undefined&&legacy.owner!==owner)return null;
  const pushKey=online&&typeof legacy?.pushKey==='string'?legacy.pushKey:'';
  if(saved)return {...saved.preferences,pushKey};
  if(online&&legacy?.owner===undefined&&Array.isArray(legacy?.items)&&Array.isArray(legacy.events)){
    const kinds=new Set(legacy.events.map(e=>(e as {kind?:string}|null)?.kind));
    return {friends:kinds.has('friends'),apps:kinds.has('apps'),pushKey};
  }
  return null;
}
