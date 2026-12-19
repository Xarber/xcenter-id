import type {useOfflineLibrary} from './offline-library.web';
import {offlineDownloadState} from './offline-download-state';
import {accountMessage} from './account-locale';
export default function DownloadMark({downloads,file,overlay}:{downloads?:ReturnType<typeof useOfflineLibrary>;file:{id:string;size:number;sha256?:string};overlay?:boolean}){
  if(!downloads)return null;
  const p=downloads.progress?.id===file.id?downloads.progress:null;
  if(!p&&offlineDownloadState(downloads.tracks.find(row=>row.id===file.id),file)!=='downloaded')return null;
  const percent=p?Math.min(100,100*p.received/Math.max(1,p.size)):100;
  return <svg viewBox="0 0 24 24" width="23" height="23" role="img" aria-label={p?accountMessage('fiDownloading','Downloading {percent}%').replace('{percent}',String(Math.floor(percent))):accountMessage('fiDownloaded','Downloaded')}
    style={{flexShrink:0,verticalAlign:'middle',...(overlay?{position:'absolute',bottom:5,right:5,borderRadius:'50%',color:'white',background:'#0009'}:{})}}
    stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round">
    {p&&<><circle cx="12" cy="12" r="11" opacity=".24"/><circle cx="12" cy="12" r="11" pathLength="100" strokeWidth="2" transform="rotate(-90 12 12)" strokeDasharray={percent+' 100'}/></>}
    <path d="M12 5v9m-4-4 4 4 4-4M6 18h12" strokeWidth={p?1.6:2.7}/>
  </svg>;
}
