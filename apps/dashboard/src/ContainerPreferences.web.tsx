// SPDX-License-Identifier: AGPL-3.0-only
import {LoaderCircle} from 'lucide-react';
import {accountMessage} from './account-locale';
import {api,previewDashboardReads,webOffline} from './web-account';
import {preferencePath,useContainerPreference} from './container-preference';

export default function ContainerPreferences({developer=false,owner}:{developer?:boolean;owner?:string}){
  const offline=webOffline();
  const preference=useContainerPreference({developer,offline,session:owner},
    (data,signal)=>api(preferencePath,data,undefined,signal),
    paint=>previewDashboardReads([preferencePath],([snapshot])=>paint(snapshot),owner));
  return <>
    <label className="xc-list-row" aria-busy={preference.pending}>
      <span className="xc-container-setting-copy">
        <strong>{preference.title}</strong><small>{preference.hint}</small>
      </span>
      {preference.pending&&<span role="status" aria-label={accountMessage('refreshing','Refreshing…')}>
        <LoaderCircle aria-hidden className="xc-sg-loading" size={18}/>
      </span>}
      {preference.value!==undefined&&<input type="checkbox" role="switch" checked={preference.value}
        disabled={preference.disabled} onChange={event=>void preference.change(event.currentTarget.checked)}/>}
    </label>
    {preference.error&&<div className="xc-list-row">
      <span role="alert">{preference.error}</span>
      {!offline&&<button type="button" className="xc-button xc-secondary" onClick={preference.retry}>{accountMessage('dirRetry','Try again')}</button>}
    </div>}
  </>;
}
