import {accountMessage,localizedProblem} from './account-locale';
import {useEffect,useState} from 'react';
import {webOffline,api} from './web-account';
export default function ContainerPreferences({developer=false}:{developer?:boolean}){
 const offline=webOffline();
 const key=developer?'developerRecords':'showAll';
 const [value,setValue]=useState<boolean|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;setError('');api('file-container-preferences').then(result=>{if(live)setValue(result[key]);}).catch(e=>{if(live)setError(localizedProblem(e.message));});return()=>{live=false;};},[offline,key]);
 return <><label className="xc-list-row"><span className="xc-container-setting-copy"><strong>{developer?accountMessage('uiShowMyAppsRecords',"Show my apps’ records"):accountMessage('uiShowAllAppContainers',"Show all app containers")}</strong><small>{developer?accountMessage('uiDeveloperFilesHint',"Browse your own linked apps’ private records and files."):accountMessage('uiIncludePrivateFolders',"Include non-browseable app folders that contain data.")}</small></span><input type="checkbox" role="switch" checked={value??false} disabled={offline||busy||value===null} onChange={event=>{setBusy(true);setError('');void api('file-container-preferences',{[key]:event.currentTarget.checked}).then(result=>setValue(result[key])).catch(e=>setError(localizedProblem(e.message))).finally(()=>setBusy(false));}}/></label>{error&&<p role="alert">{error}</p>}</>;
}
