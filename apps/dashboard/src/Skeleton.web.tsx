// SPDX-License-Identifier: AGPL-3.0-only
import type {ReactNode} from 'react';
export type SkeletonKind='list'|'cards'|'detail'|'files'|'mail'|'storage';
export function skeletonKind(page:string):SkeletonKind{
  if(page==='dashboard')return 'cards';
  if(page==='files')return 'files';
  if(page==='mail')return 'mail';
  if(page==='storage')return 'storage';
  if(['profile','settings','security','developer','mail-clients','support'].includes(page))return 'detail';
  return 'list';
}
const line=(size:string)=> <span className={'xc-skeleton-line '+size}/>;
export function AuthorizationSkeleton({label}:{label:string}){
  return <main className="xc-auth-night xc-authorization-loading" role="status" aria-busy="true">
    <div className="xc-card xc-skeleton">
      <strong>X-Center ID</strong>
      <span className="xc-sr">{label}</span>
      <div className="xc-skeleton-content" aria-hidden="true">
        <div className="xc-skeleton-hero">
          <span className="xc-skeleton-icon"/>
          <span className="xc-skeleton-lines">{line('long')}{line('medium')}</span>
        </div>
        <div className="xc-skeleton-row xc-authorization-identity">
          <span className="xc-skeleton-avatar"/>
          <span className="xc-skeleton-lines">{line('medium')}{line('short')}</span>
        </div>
        {rows(2)}
        <div className="xc-authorization-actions">{line('medium')}{line('short')}</div>
      </div>
    </div>
  </main>;
}
function rows(count:number,icon=true){
  return Array.from({length:count},(_,index)=><div className="xc-skeleton-row" key={index}>
    {icon&&<span className="xc-skeleton-icon"/>}<span className="xc-skeleton-lines">{line(index%3===0?'medium':'long')}{line('short')}</span><span className="xc-skeleton-action"/>
  </div>);
}
export default function Skeleton({kind='list',count=3,label='Loading content',card=true}:{kind?:SkeletonKind;count?:number;label?:string;card?:boolean}){
  let visual:ReactNode;
  if(kind==='cards')visual=<><div className="xc-skeleton-hero"><div className="xc-skeleton-lines">{line('short')}{line('long')}{line('medium')}</div><span className="xc-skeleton-avatar"/></div><div className="xc-skeleton-grid">{rows(4)}</div></>;
  else if(kind==='storage')visual=<>{line('medium')}<span className="xc-skeleton-meter"/>{rows(count,false)}</>;
  else if(kind==='detail')visual=<><div className="xc-skeleton-row"><span className="xc-skeleton-avatar"/><span className="xc-skeleton-lines">{line('medium')}{line('short')}</span></div>{rows(count,false)}</>;
  else if(kind==='files')visual=<><div className="xc-skeleton-row xc-skeleton-toolbar">{line('medium')}<span className="xc-skeleton-action"/></div>{rows(count)}</>;
  else if(kind==='mail')visual=<>{rows(count)}</>;
  else visual=rows(count);
  return <section className={'xc-skeleton '+(card?'xc-card xc-pad':'')} role="status" aria-busy="true" aria-label={label}>
    <span className="xc-sr">{label}</span><div className="xc-skeleton-content" aria-hidden="true">{visual}</div>
  </section>;
}
