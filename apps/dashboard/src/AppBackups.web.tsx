import {accountLocale,accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import Skeleton from './Skeleton.web';
import {useEffect,useId,useState} from 'react';
import {ArchiveRestore,Archive,Copy,Trash2} from 'lucide-react';
import {backupContents,canRestore,type Backups} from './app-backups';
import {api} from './web-account';
import {formatBytes} from './storage-summary';
import {useConfirmDialog} from './dialog-model';
import {confirmIdentity} from './Reauthenticate.web';

export default function AppBackups({offline=false,client,back}:{offline?:boolean;client:string;back?:()=>void}){
  const [data,setData]=useState<Backups|null>(null);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const confirm=useConfirmDialog();
  const path='app-backups/'+encodeURIComponent(client);
  const permissionId=useId();
  const load=async()=>{setData(await api(path));};
  async function copy(label:string,value:string){
    try{await navigator.clipboard.writeText(value);setStatus(formatAccountMessage('uiCopiedField',{name:label}));}
    catch{setStatus(formatAccountMessage('uiCopyFieldManually',{name:label}));}
  }
  useEffect(()=>{void load().catch(error=>setStatus(localizedProblem(error.message)));},[client,offline]);
  async function run(work:()=>Promise<unknown>,success:string){
    if(busy||offline)return;
    setBusy(true);
    setStatus('');
    try{await work();await load();setStatus(success);}
    catch(error){setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('uiBackupUnavailable',"Backup unavailable."));}
    finally{setBusy(false);}
  }
  return <section className="xc-pad xc-stack">
    {back?<button type="button" className="xc-button xc-secondary xc-self-start" onClick={back}>{accountMessage('uiBackToApps',"Back to apps")}</button>:<a href="/apps">{accountMessage('uiBackToApps',"Back to apps")}</a>}
    <div className="xc-row-head"><Archive size={20} aria-hidden/><h2>{accountMessage('uiAppBackups',"App backups")}</h2></div>
    {!data&&!status&&<Skeleton card={false} label={accountMessage('uiLoadingBackups',"Loading backups")}/>}
    {data&&!data.policy&&<p>{accountMessage('uiThisAppHasNotEnabledBackups',"This app has not enabled backups.")}</p>}
    {data?.policy&&<>
      <button type="button" className="xc-button xc-primary xc-self-start" disabled={busy||offline} onClick={()=>void run(()=>api(path,{}),accountMessage('uiBackupCreatedMessage',"Backup created."))}>{accountMessage('uiCreateBackup',"Create backup")}</button>
      <div className="xc-row-head xc-backup-permission">
        <label htmlFor={permissionId}>{accountMessage('uiAllowThisAppToRequestBackups',"Allow this app to request backups")}</label>
        <button id={permissionId} type="button" role="switch" aria-checked={data.allowApp} className="xc-permission-switch"
          disabled={busy||offline} onClick={()=>void run(()=>api(path+'/permission',{enabled:!data.allowApp},'PUT'),
            accountMessage('uiBackupAccessSaved','Backup permission saved.'))}><span aria-hidden="true"/></button>
      </div>
    </>}
    {data?.snapshots.map(item=>{
      const when=new Date(item.created).toLocaleString(accountLocale());
      return <div className="xc-list-row xc-backup-entry" key={item.id}>
        <div style={{minWidth:0}}><strong>{when}</strong>{item.requested&&<p>{accountMessage('uiRestoreRequestedByApp',"Restore requested by app")}</p>}<p>{(item.selection.records!==null||item.selection.files!=='all')&&(accountMessage('uiPartialBackup',"Partial")+' · ')}{backupContents(item)} · {formatBytes(item.bytes)} · {formatAccountMessage('uiVersionNumber',{version:item.version})}</p>
          <details><summary>{accountMessage('uiBackupDetails',"Backup details")}</summary>
            {([[accountMessage('uiBackupIdentifier','Backup ID'),item.id],['SHA-256',item.sha256]] as const).map(([label,value])=>value&&<div className="xc-row-head" key={label}>
              <div style={{minWidth:0,overflowWrap:'anywhere'}}><small>{label}</small><br/><code>{value}</code></div>
              <button type="button" className="xc-file-icon" aria-label={formatAccountMessage('uiCopyField',{name:label})} onClick={()=>void copy(label,value)}><Copy size={17}/></button>
            </div>)}
          </details>
          {item.requested&&<button type="button" className="xc-button xc-secondary" disabled={busy||offline}
            onClick={()=>void run(()=>api(path+'/'+item.id+'/dismiss',{}),accountMessage('uiRestoreDismissed',"Restore request dismissed."))}>{accountMessage('uiDismissRequest',"Dismiss request")}</button>}
        </div>
        <div className="xc-actions">
          {canRestore(data.policy,item)&&<button type="button" className="xc-file-icon" disabled={busy||offline}
            aria-label={formatAccountMessage('uiRestoreBackupDate',{date:when})} onClick={async()=>{
              if(!await confirm(accountMessage('uiRestoreThisBackup',"Restore this backup?"),accountMessage('uiRestoreAction','Restore'),accountMessage('uiRestoreIncludedHint','This restores the included records and files. Data outside the backup scope stays in place.')))return;
              await run(async()=>{
                if(!(await api('session/access')).confirmed)await confirmIdentity();
                await api(path+'/'+item.id+'/restore',{});
              },accountMessage('uiBackupRestoredMessage',"Backup restored."));
            }}><ArchiveRestore size={18} aria-hidden/></button>}
          <button type="button" className="xc-file-icon" disabled={busy||offline} aria-label={formatAccountMessage('uiDeleteBackupDate',{date:when})} onClick={async()=>{
            if(await confirm(accountMessage('uiPermanentlyDeleteThisBackup',"Permanently delete this backup?"),accountMessage('uiDeleteBackupAction','Delete backup')))void run(()=>api(path+'/'+item.id,{},'DELETE'),accountMessage('uiBackupDeletedMessage',"Backup deleted."));
          }}><Trash2 size={18} aria-hidden/></button>
        </div>
      </div>;
    })}
    {data&&!data.snapshots.length&&<p>{accountMessage('uiNoBackupsYet',"No backups yet.")}</p>}
    {status&&<p role="status">{status}</p>}
  </section>;
}
