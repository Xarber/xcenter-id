import {accountMessage as t} from './account-locale.ts';
export type HostedPermission={
  source:string;destination:string;collection:string;label:string;
  tracked?:'tracked_read'|'tracked_write';blocked?:'restricted'|'readScope'|'writeScope'|'readFirst';global?:boolean;
  sourceName:string;destinationName:string;sourceIcon?:string;destinationIcon?:string;enabled:boolean;unsecure?:boolean;
};
export const permissionDirections=()=>[
  ['destination',t('permIncoming','Data this app can access'),t('permNoIncoming','No incoming data access.')],
  ['source',t('permOutgoing','Data shared from this app'),t('permNoOutgoing','No outgoing data access.')],
] as const;

export function groupHostedPermissions(items:HostedPermission[],client:string,direction:'source'|'destination'){
  const groups=new Map<string,{id:string;name:string;icon?:string;permissions:HostedPermission[]}>();
  for(const item of items){
    if(item[direction]!==client)continue;
    const incoming=direction==='destination';
    const id=incoming?item.source:item.destination;
    let group=groups.get(id);
    if(!group){
      group={id,name:incoming?item.sourceName:item.destinationName,
        icon:incoming?item.sourceIcon:item.destinationIcon,permissions:[]};
      groups.set(id,group);
    }
    group.permissions.push(item);
  }
  return [...groups.values()];
}

export function hostedChange(item:HostedPermission,enabled:boolean) {
  const {source,destination,collection,unsecure,tracked}=item;
  return {source,destination,enabled,confirmUnsecure:unsecure,
    ...tracked?{tracked,confirmed:enabled&&tracked==='tracked_write'}:{collection}};
}

export function hostedLabel(item:HostedPermission) {
  if(item.tracked==='tracked_read')return t('permTrackRead','Read tracked items');
  if(item.tracked==='tracked_write')return t('permTrackWrite','Update tracked items');
  return item.label;
}

export function hostedHint(item:HostedPermission) {
  if(!item.tracked)return '';
  if(item.blocked==='restricted')return t('permLimited','The source app restricts this access.');
  if(item.global)return t('permGlobal','Account-wide access also applies. Review sign-in permissions.');
  if(item.blocked==='readScope')return t('permEnableRead','Enable selected-source reading in the receiving app’s sign-in permissions.');
  if(item.blocked==='writeScope')return t('permEnableWrite','Enable updates in the receiving app’s sign-in permissions.');
  if(item.blocked==='readFirst')return t('permReadFirst','Allow reading this source first.');
  if(item.tracked==='tracked_read')return t('permReadNote','Includes location and history. Turning this off also stops updates from this grant.');
  return '';
}
