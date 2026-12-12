import {confirmIdentity} from './Reauthenticate.web';
import {api} from './web-account';
import {useConfirmDialog} from './dialog-model';
import {useDavSettings} from './dav-settings';

export default function DavSettings(){
  const confirm=useConfirmDialog();
  const dav=useDavSettings(api,async()=>{
    if(!(await api('session/access')).confirmed)await confirmIdentity();
    return !!(await api('session/access')).confirmed;
  });
  const {draft}=dav;
  return <section className="xc-card xc-pad xc-stack">
    <h2>External calendar and contact imports</h2>
    {dav.entries.map(entry=><div key={entry.id} className="xc-stack"><div className="xc-list-row">
      <div><strong>{entry.label}</strong><p>{entry.kind==='caldav'?'CalDAV':'CardDAV'} · {entry.enabled?'Enabled':'Disabled'}</p></div>
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={dav.busy} onClick={()=>dav.setDraft(entry)}>Edit</button>
        <button type="button" className="xc-button xc-secondary" disabled={dav.busy||!entry.enabled} onClick={()=>void dav.test(entry)}>Test connection</button>
        <button type="button" className="xc-button xc-secondary" disabled={dav.busy} onClick={()=>void dav.showGrants(entry)}>App access</button>
        <button type="button" className="xc-button xc-secondary" disabled={dav.busy} onClick={()=>void dav.toggle(entry)}>{entry.enabled?'Disable':'Enable'}</button>
        <button type="button" className="xc-button xc-secondary" disabled={dav.busy} onClick={async()=>{
          if(await confirm('Remove '+entry.label+'?','Remove account'))void dav.remove(entry.id);
        }}>Remove</button>
      </div>
    </div>
      {dav.grants?.id===entry.id&&<div className="xc-stack">
        {!dav.grants.apps.length&&<p>No connected apps have requested access to this type of collection.</p>}
        {dav.grants.apps.map(app=><fieldset key={app.client}><legend>{app.name}</legend>
          {(['read','write'] as const).map(permission=><label key={permission}>
            <input type="checkbox" checked={app[permission]} disabled={dav.busy||!(permission==='read'?app.canRead:app.canWrite)}
              onChange={event=>void dav.changeGrant(entry,app,permission,event.currentTarget.checked)}/>
            {permission==='read'?'Read this collection':'Write to this collection'}
          </label>)}
        </fieldset>)}
      </div>}
    </div>)}
    {draft?<form className="xc-stack" onSubmit={event=>{event.preventDefault();void dav.save();}}>
      <label>Account type <select value={draft.kind} onChange={event=>dav.setDraft({...draft,kind:event.currentTarget.value==='carddav'?'carddav':'caldav'})}>
        <option value="caldav">CalDAV calendar</option><option value="carddav">CardDAV contacts</option>
      </select></label>
      <label>Account name<input required value={draft.label} maxLength={100} onChange={event=>dav.setDraft({...draft,label:event.currentTarget.value})}/></label>
      <label>HTTPS collection URL<input required type="url" value={draft.endpoint} maxLength={2048} onChange={event=>dav.setDraft({...draft,endpoint:event.currentTarget.value})}/></label>
      <label>Username<input required autoComplete="off" value={draft.username} maxLength={512} onChange={event=>dav.setDraft({...draft,username:event.currentTarget.value})}/></label>
      <label>{draft.id?'New password (optional)':'Password'}<input type="password" autoComplete="new-password" required={!draft.id}
        value={draft.password??''} maxLength={2048} onChange={event=>dav.setDraft({...draft,password:event.currentTarget.value})}/></label>
      <div className="xc-actions">
        <button className="xc-button xc-primary" disabled={dav.busy}>Save account</button>
        <button type="button" className="xc-button xc-secondary" onClick={()=>dav.setDraft(undefined)}>Cancel</button>
      </div>
    </form>:<button type="button" className="xc-button xc-secondary xc-self-start" disabled={dav.busy} onClick={dav.add}>Add account</button>}
    {dav.message&&<p role="status">{dav.message}</p>}
    {dav.error&&<p role="alert">{dav.error}</p>}
  </section>;
}
