import {accountMessage} from './account-locale';
import {confirmIdentity} from './Reauthenticate.web';
import {api} from './web-account';
import {collectionLabel,useDavSettings} from './dav-settings';

export default function DavSettings({offline}:{offline:boolean}){
  const dav=useDavSettings(api,async()=>{
    if(!(await api('session/access')).confirmed)await confirmIdentity();
    return !!(await api('session/access')).confirmed;
  });
  if(!dav.entries.length&&!dav.message&&!dav.error)return null;
  return <section className="xc-card xc-pad xc-stack">
    <h2>{accountMessage('uiCalendarAndContactsAccess',"Calendar and Contacts access")}</h2>
    {dav.entries.map(entry=><div key={entry.id} className="xc-stack"><div className="xc-list-row">
      <div><strong>{collectionLabel(entry)}</strong><p>{entry.kind==='caldav'?'CalDAV':'CardDAV'} · {entry.enabled?accountMessage('uiEnabled',"Enabled"):accountMessage('uiDisabled',"Disabled")}</p></div>
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" aria-expanded={dav.grants?.id===entry.id} disabled={dav.busy||offline} onClick={()=>void dav.showGrants(entry)}>{accountMessage('uiAppAccess',"App access")}</button>
      </div>
    </div>
      {dav.grants?.id===entry.id&&<div className="xc-stack">
        {!dav.grants.apps.length&&<p>{accountMessage('uiNoDavRequests',"No connected apps have requested access to this type of collection.")}</p>}
        {dav.grants.apps.map(app=><fieldset key={app.client}><legend>{app.name}</legend>
          {(['read','write'] as const).map(permission=><label key={permission}>
            <input type="checkbox" checked={app[permission]} disabled={dav.busy||offline||!(permission==='read'?app.canRead:app.canWrite)}
              onChange={event=>void dav.changeGrant(entry,app,permission,event.currentTarget.checked)}/>
            {permission==='read'?accountMessage('uiReadThisCollection',"Read this collection"):accountMessage('uiWriteToThisCollection',"Write to this collection")}
          </label>)}
        </fieldset>)}
      </div>}
    </div>)}
    {dav.message&&<p role="status">{dav.message}</p>}
    {dav.error&&<p role="alert">{dav.error}</p>}
  </section>;
}
