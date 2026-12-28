// SPDX-License-Identifier: AGPL-3.0-only
// Project each source grant into the existing permission groups, never into
// app_data_grants. Getting permission metadata does not read any locations.
const dashboard='@dashboard';
const read='tracked_read',write='tracked_write';
const deny=(status,message)=>{throw Object.assign(new Error(message),{status});};

export function openTrackedPermissions({db,accounts,registry,linked,scopes,notify}){
  const existing=db.prepare('SELECT mode FROM tracked_targets WHERE owner=? AND reader=? AND target=?');
  const save=db.prepare('INSERT OR REPLACE INTO tracked_targets VALUES(?,?,?,?)');
  const revoke=db.prepare('DELETE FROM tracked_targets WHERE owner=? AND reader=? AND target=?');
  const active=(owner,id)=>id===dashboard||linked(owner,id);
  const allowed=(source,destination)=>source===dashboard||registry.crossReadAllowed(source,destination);

  const badge=client=>registry.permissionBadge?registry.permissionBadge(client):registry.brand(client);
  function rows(owner,source,destination,requested){
    if(source===destination||destination===dashboard||!active(owner,source)||!linked(owner,destination))return [];
    const mode=existing.get(owner,destination,source)?.mode;
    const enabled=scope=>requested.some(row=>row.scope===scope&&row.enabled);
    const permitted=allowed(source,destination);
    if(!mode&&(!permitted||!requested.some(row=>row.scope===read)))return [];
    const from=source===dashboard?{name:'X-Center ID',iconUrl:'/assets/branding/xcenter-id-192.png'}:badge(source);
    const to=badge(destination);
    const globalRead=enabled('tracked_read_all');
    const info={source,destination,sourceName:from?.name??source,sourceIcon:from?.iconUrl,
      destinationName:to?.name??destination,destinationIcon:to?.iconUrl,unsecure:!!to?.local};
    return [read,write].flatMap(scope=>{
      const writing=scope===write;
      if(writing&&mode!=='write'&&!requested.some(row=>row.scope===write))return [];
      const selected=writing?mode==='write':!!mode;
      const global=globalRead&&(!writing||enabled('tracked_write_all'));
      const reason=!permitted?'restricted':!enabled(read)?'readScope':
        writing&&!enabled(write)?'writeScope':writing&&!mode?'readFirst':undefined;
      return [{...info,tracked:scope,collection:'@'+scope,enabled:selected,blocked:reason,global,
        label:writing?'Update tracked items':'Read tracked items'}];
    });
  }

  return {
    async list(owner,client){
      if(!scopes||!linked(owner,client))return [];
      const apps=[...new Set(accounts.linkGrants(owner).map(row=>row.client))].filter(id=>linked(owner,id));
      const result=[];
      // Only pairs involving the open app. Never enumerate the full graph.
      for(const destination of apps){
        const requested=await scopes(owner,destination);
        if(destination===client){
          for(const source of [dashboard,...apps])result.push(...rows(owner,source,destination,requested));
        }else result.push(...rows(owner,client,destination,requested));
      }
      return result;
    },
    async change(req,owner,input){
      const {source,destination,tracked,enabled}=input;
      if(!scopes||typeof source!=='string'||typeof destination!=='string'||typeof enabled!=='boolean'||
         ![read,write].includes(tracked)||input.collection!==undefined||destination===dashboard||
         !linked(owner,destination))deny(422,'Choose a requested item permission.');
      const requested=await scopes(owner,destination);
      if(accounts.current(req)?.owner!==owner||!accounts.allowsMutation(req)||
         req.headers['x-authnjs-request']!=='account-consent')deny(403,'Change permissions from your account.');
      const item=rows(owner,source,destination,requested).find(row=>row.tracked===tracked);
      if(!item)deny(422,'Choose a requested item permission.');
      if(item.enabled===enabled)return;
      if(enabled&&item.blocked)deny(403,'Check the app’s sign-in permissions and source access.');
      if(enabled&&(tracked===write&&input.confirmed!==true||item.unsecure&&input.confirmUnsecure!==true))
        deny(422,'Confirm the change to tracked item access.');
      // Derive the new mode from the current row. A stale write-off request
      // must never restore access revoked in another tab.
      if(!enabled&&tracked===read)revoke.run(owner,destination,source);
      else save.run(owner,destination,source,enabled&&tracked===write?'write':'read');
      notify(owner,destination,'permissions',enabled?{added:[tracked]}:{removed:[tracked]});
    }
  };
}
