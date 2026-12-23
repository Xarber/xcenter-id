import Skeleton from './Skeleton.web';
import {useHostedPermissions} from './use-hosted-permissions';
import {ArrowDownLeft,ArrowUpRight,LockKeyhole} from 'lucide-react';
import {groupHostedPermissions,permissionDirections,hostedLabel,hostedHint} from './hosted-permission-groups';

import AppIcon from './AppIcon.web';
import {api} from './web-account';

export default function HostedDataPermissions({client,offline}:{client:string;offline:boolean}){
  const {items,ready,status,busy,change}=useHostedPermissions(client,api,offline);
  return <>
    {permissionDirections().map(([direction,title,empty])=>{
      const groups=groupHostedPermissions(items,client,direction);
      const DirectionIcon=direction==='destination'?ArrowDownLeft:ArrowUpRight;
      return <section className="xc-card xc-pad xc-hosted-permissions" key={direction}>
        <div className="xc-row-head"><DirectionIcon size={20} aria-hidden="true"/><h2>{title}</h2></div>
        {groups.map(group=><section className="xc-permission-group" key={group.id}>
          <div className="xc-row-head"><AppIcon icon={group.icon}/><h3>{group.name}</h3></div>
          {group.permissions.map(item=><div className="xc-list-row" key={item.collection}>
            <div><span>{hostedLabel(item)}</span>{!!hostedHint(item)&&<p>{hostedHint(item)}</p>}</div>
            <button type="button" role="switch" aria-checked={item.enabled} aria-label={hostedLabel(item)+' · '+group.name}
              className="xc-permission-switch" disabled={busy||!item.enabled&&!!item.blocked} onClick={()=>change(item,!item.enabled)}><span aria-hidden="true"/></button>
          </div>)}
        </section>)}
        {!ready&&!status&&<Skeleton card={false} count={2} label={title}/>}
        {ready&&!groups.length&&<div className="xc-empty"><LockKeyhole size={17} aria-hidden="true"/> {empty}</div>}
      </section>;
    })}
    {status&&<p role="alert">{status}</p>}
  </>;
}
