// SPDX-License-Identifier: AGPL-3.0-only
import {useId,useState} from 'react';
import {Check,ChevronRight,Grid2X2,Link2,LoaderCircle,LockKeyhole,Plus,RefreshCw,Trash2,X} from 'lucide-react';
import {accountMessage as t} from './account-locale';
import {useConfirmDialog} from './dialog-model';
import {useSignInGroups,type GroupIcon,type GroupOptions} from './sign-in-groups';
import {api,previewDashboardReads,webOffline} from './web-account';
import {useAppArtwork} from './use-app-artwork';

function MemberIcon({url}:{url?:string|null}){
  const cached=useAppArtwork(url);
  const [failed,setFailed]=useState<string>();
  const src=cached??url;
  return cached!==null&&src&&src!==failed?<img loading="lazy" decoding="async" alt="" src={src} onError={()=>setFailed(src)}/>:
    <span className="xc-sg-icon"><Grid2X2 aria-hidden size={20}/></span>;
}

function Members({apps}:{apps:GroupIcon[]}){
  const [selected,select]=useState<number|null>(null);
  const caption=useId();
  return <>
    <div className="xc-sg-icons">{apps.map((app,index)=><button type="button" key={app.name+index}
      aria-label={app.name} title={app.name} aria-expanded={selected===index} aria-controls={caption}
      onClick={()=>select(index===selected?null:index)} onKeyDown={e=>{if(e.key==='Escape')select(null);}}>
      <MemberIcon url={app.iconUrl}/>
    </button>)}</div>
    <small id={caption} className="xc-sg-caption" hidden={selected===null||!apps[selected]}>{selected!==null&&apps[selected]?.name}</small>
  </>;
}

export default function SignInGroups({developer,apps,owner}:Pick<GroupOptions,'developer'|'apps'|'owner'>){
  const offline=webOffline();
  const g=useSignInGroups({developer,offline,apps,owner},
    (data,signal)=>api('sign-in-groups',data,undefined,signal),
    paint=>previewDashboardReads(['sign-in-groups'],([snapshot])=>paint(snapshot)));
  const confirm=useConfirmDialog();
  const draft=g.draft;
  const title=developer?t('sgPortal','Sign-in groups'):t('sgTitle','Shared sign-in');
  const help=developer?t('sgHelp','Group your apps so people can use the same account. Each app can belong to one group.'):
    t('sgInfo','Remember your account across apps in a group. You still approve each app separately.');
  return <section className="xc-card xc-pad xc-signin-groups" aria-label={title} aria-busy={g.busy}>
    <div className="xc-portal-toolbar">
      <h2><Link2 size={21} aria-hidden/>{title}{g.busy&&!offline&&<LoaderCircle className="xc-sg-loading" size={17} aria-hidden/>}</h2>
      {developer&&g.verified&&!draft&&<button type="button" className="xc-button xc-secondary" onClick={()=>g.start()}><Plus size={18}/>{t('sgNew','New group')}</button>}
    </div>
    <p>{offline?t('sgOffline','Connect to manage shared sign-in.'):g.verified===false?t('sgVerify','Verify your developer profile to create a group.'):help}</p>
    {!draft&&g.groups.map(group=>{
      const icons=g.icons(group);
      return <div key={group.id} className="xc-sg-row">
        <div className="xc-sg-copy">
          {developer?<button type="button" className="xc-sg-open" onClick={()=>g.start(group)}>{group.name}<ChevronRight size={18}/></button>:<strong>{group.name}</strong>}
          {group.developer&&<small>{group.developer}</small>}
          {icons.length?<Members apps={icons}/>:<small>{t('sgNoMembers','No apps yet')}</small>}
        </div>
        {!developer&&<input type="checkbox" role="switch" aria-label={group.name} checked={!!group.enabled} disabled={g.readOnly} onChange={event=>void g.change(group.id,event.currentTarget.checked)}/>}
      </div>;
    })}
    {g.loaded&&!developer&&!g.groups.length&&<p>{t('sgNone','Groups appear here when you link a participating app.')}</p>}
    {draft&&<form className="xc-sg-editor" onSubmit={event=>{event.preventDefault();if(!g.busy)void g.save();}}>
      <label>{t('sgName','Group name')}<input type="text" value={draft.name} onChange={e=>g.name(e.currentTarget.value)}
        autoComplete="off" maxLength={60} required disabled={g.busy} autoFocus/></label>
      <fieldset disabled={g.busy}><legend>{t('sgApps','Apps in this group')}</legend>
        {!g.choices.length&&<p>{t('sgEligible','Activate an app with a secure callback to add it here.')}</p>}
        {g.choices.map(app=>{
          const other=app.groupId&&app.groupId!==draft.id?g.groups.find(row=>row.id===app.groupId):null;
          return <label className="xc-sg-row" key={app.id}>
            {app.icon?<img width="34" height="34" alt="" src={'data:image/png;base64,'+app.icon}/>:<span className="xc-sg-icon"><Grid2X2 size={19}/></span>}
            <span className="xc-sg-copy"><strong>{app.name}</strong>{other&&<small>{t('sgAlready','Already in')} {other.name}</small>}</span>
            {other?<LockKeyhole size={17} aria-hidden/>:<input type="checkbox" role="switch" checked={draft.apps.includes(app.id)} onChange={()=>g.toggle(app.id)}/>}
          </label>;
        })}
      </fieldset>
      <div className="xc-sg-actions">
        {draft.id&&<button type="button" className="xc-button xc-sg-delete" disabled={g.busy} onClick={async()=>{
          if(await confirm(t('sgDeleteTitle','Delete this group?'),t('sgDelete','Delete group'),t('sgDeleteInfo','Shared sign-in will stop. Each app will stay linked.')))void g.remove();
        }}><Trash2 size={17}/>{t('sgDelete','Delete group')}</button>}
        <button type="button" className="xc-button xc-secondary" disabled={g.busy} onClick={g.cancel}><X size={17}/>{t('cancel','Cancel')}</button>
        <button type="submit" className="xc-button xc-primary" disabled={g.busy||!draft.name.trim()}><Check size={18}/>{t('sgSave','Save group')}</button>
      </div>
    </form>}
    {g.error&&<div role="alert" className="xc-portal-toolbar"><p>{g.error}</p><button className="xc-button xc-secondary" onClick={g.reload}><RefreshCw size={17}/>{t('sgReload','Reload')}</button></div>}
  </section>;
}
