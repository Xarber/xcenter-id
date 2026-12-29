// SPDX-License-Identifier: AGPL-3.0-only
// This module runs only at the identity provider. No external app can list saved
// accounts, discover someone else's links, or enable this feature for a user.
export function signInGroup(registry,accounts,client,owner) {
  if(!owner||!registry?.signInGroups)return null;
  const group=registry.signInGroups.group(client,owner);
  if(!group||!accounts.available(group.developer))return null;
  return {...group,enabled:accounts.signInGroups.enabled(owner,group.id)};
}

function groupIcons(registry,apps) {
  return apps.map(({client,name})=>({name,iconUrl:registry.permissionBadge(client)?.iconUrl??null}));
}

export function disclosure(registry,group,client) {
  if(!group)return null;
  return {name:group.name,enabled:group.enabled,
    apps:groupIcons(registry,group.apps.filter(app=>app.client!==client))};
}

function linkedGroups(registry,accounts,owner){
  const found=new Map(),seen=new Set();
  for(const client of accounts.linkedClients(owner)){
    if(seen.has(client))continue;
    const group=signInGroup(registry,accounts,client,owner);
    if(!group)continue;
    for(const app of group.apps)seen.add(app.client);
    found.set(group.id,{id:group.id,name:group.name,enabled:group.enabled,
      developer:registry.developer(group.developer).name,apps:groupIcons(registry,group.apps)});
  }
  return [...found.values()];
}

export async function groupSettings({req,res,accounts,registry,developer,readJson}){
  const answer=(status,value)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
  const active=accounts.current(req);
  if(!active)return answer(401,{error:'Sign in first.'});
  const owner=active.owner;
  const snapshot=()=>developer?registry.signInGroups.portal(owner):{owner,groups:linkedGroups(registry,accounts,owner)};
  if(req.method==='GET')return answer(200,snapshot());
  if(req.method!=='POST'||!accounts.allowsMutation(req)||
      req.headers['x-authnjs-request']!==(developer?'developer-portal':'account-consent'))
    return answer(403,{error:'Open X-Center ID to manage shared sign-in.'});
  let input;
  try{input=await readJson(req,4096);}catch{return answer(422,{error:'Check the sign-in group settings.'});}
  if(accounts.current(req)?.hash!==active.hash)return answer(403,{error:'The signed-in account changed.'});
  if(developer){
    const value=registry.signInGroups.change(owner,input);
    return value?answer(200,value):answer(409,{error:'Check the group name and available apps. Reload if group membership changed.'});
  }
  // A tab can outlive a session change in another tab. Older clients omit
  // owner, but new clients explicitly bind the action to the account on screen.
  if(input?.owner!==undefined&&input.owner!==owner)
    return answer(403,{error:'The signed-in account changed.'});
  if(typeof input?.enabled!=='boolean'||typeof input.id!=='string')
    return answer(404,{error:'Sign-in group unavailable.'});
  const result=snapshot();
  const target=result.groups.find(group=>group.id===input.id);
  if(!target)return answer(404,{error:'Sign-in group unavailable.'});
  accounts.signInGroups.set(owner,input.id,input.enabled);
  target.enabled=accounts.signInGroups.enabled(owner,input.id);
  return answer(200,result);
}

export async function rememberedAccount({accounts,registry,req,client,validSource}){
  if(!registry?.signInGroups||!accounts.signedInSlots)return null;
  let latest=null;
  for(const slot of accounts.signedInSlots(req)){
    const group=signInGroup(registry,accounts,client,slot.owner);
    if(!group?.enabled)continue;
    const choice=accounts.signInGroups.choice(slot,group);
    if(!choice||latest&&choice.sequence<=latest.choice.sequence||
        !group.apps.some(app=>app.client===choice.client))continue;
    if(!await validSource(slot.owner,choice))continue;
    if(!accounts.sessionActive(slot.owner,slot.hash))continue;
    latest={slot,group,choice};
  }
  return latest;
}
