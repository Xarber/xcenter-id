import {accountMessage,localizedProblem} from './account-locale';
import {useEffect,useRef,useState} from 'react';
import {listOfflineTracks,migrateOfflineVault,offlineFileSource,offlineMusicSource,offlineSessionExpiry,
  offlineVaultOwner,offlineVaultStatus,readWebFileIndex,removeOfflineTrack,type OfflineTrack} from './offline-music.web';
import {offlineDownloadState} from './offline-download-state';
import type {OfflineDirectory} from './offline-file-index';

export function OfflineVaultSettings({owner}:{owner:string}){
  const [legacy,setLegacy]=useState(false);
  const [passphrase,setPassphrase]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let current=true;
    void offlineVaultStatus(owner).then(value=>{if(current)setLegacy(value.enabled);}).catch(()=>{});
    return ()=>{current=false;};
  },[owner]);
  if(!legacy)return null;
  return <section className="xc-card xc-pad xc-stack">
    <h2>{accountMessage('uiMigrateOfflineDownloads',"Migrate offline downloads")}</h2>
    <p>{accountMessage('uiUpgradeOfflineHint',"Enter your previous offline passphrase once to keep your existing downloads. Future downloads open with your current session.")}</p>
    <form className="xc-stack" onSubmit={event=>{
      event.preventDefault();
      setBusy(true);
      setMessage('');
      void migrateOfflineVault(owner,passphrase).then(()=>{
        setLegacy(false);setPassphrase('');
      }).catch(error=>setMessage(localizedProblem(error.message))).finally(()=>setBusy(false));
    }}>
      <label>{accountMessage('uiPreviousOfflinePassphrase',"Previous offline passphrase")}<input type="password" required autoComplete="current-password"
        value={passphrase} onChange={event=>setPassphrase(event.currentTarget.value)}/></label>
      <button className="xc-button xc-primary" disabled={busy}>{accountMessage('uiMigrateDownloads',"Migrate downloads")}</button>
    </form>
    {message&&<p role="alert">{message}</p>}
  </section>;
}

export default function OfflineDownloadsHome(){
  const [owner]=useState(offlineVaultOwner);
  const [path,setPath]=useState<(string|null)[]>([null]);
  const folder=path.at(-1)??null;
  const [listing,setListing]=useState<OfflineDirectory|null>(null);
  const [downloads,setDownloads]=useState<OfflineTrack[]>([]);
  const [message,setMessage]=useState('');
  const [track,setTrack]=useState<{name:string;url:string}>();
  const release=useRef<()=>void>(()=>{});
  const operation=useRef(0);

  useEffect(()=>{
    let current=true;
    const generation=++operation.current;
    setListing(null);
    const expiry=owner?offlineSessionExpiry(owner):0;
    function close(){
      operation.current++;
      release.current();
      setTrack(undefined);
      setListing(null);
      setDownloads([]);
    }
    function account(){if(!owner||!offlineSessionExpiry(owner))close();}
    window.addEventListener('storage',account);
    window.addEventListener('pagehide',close);
    const timer=expiry?setTimeout(close,expiry-Date.now()):undefined;
    if(owner&&expiry){
      void Promise.all([readWebFileIndex(owner,folder),listOfflineTracks(owner)]).then(([index,rows])=>{
        if(current&&generation===operation.current&&offlineSessionExpiry(owner)){
          setListing(index);
          setDownloads(rows.filter(file=>file.leaseExpiresAt>Date.now()));
        }
      }).catch(()=>{if(current)setMessage(accountMessage('uiOfflineDirectoryFailed',"Could not read the file list stored on this device."));});
    }
    return ()=>{
      current=false;
      operation.current++;
      release.current();
      if(timer)clearTimeout(timer);
      window.removeEventListener('storage',account);
      window.removeEventListener('pagehide',close);
    };
  },[owner,folder]);

  async function open(track:OfflineTrack){
    if(!owner||!offlineSessionExpiry(owner))return;
    const generation=++operation.current;
    setMessage('');
    try{
      const source=await (track.storage==='file'?offlineFileSource(owner,track.folder,track.id):
        track.folder?offlineMusicSource(owner,track.folder,track.id):null);
      if(!source)throw new Error('Refresh this download while connected.');
      if(generation!==operation.current||!offlineSessionExpiry(owner)){source.dispose();return;}
      if(track.storage==='file'){
        const anchor=document.createElement('a');
        anchor.download=track.name;anchor.href=source.url;anchor.click();
        setTimeout(source.dispose,1000);
        return;
      }
      release.current();
      const timer=setTimeout(()=>{source.dispose();setTrack(undefined);},Math.max(0,source.expires-Date.now()));
      release.current=()=>{clearTimeout(timer);source.dispose();};
      setTrack({name:track.name,url:source.url});
    }catch(error){if(generation===operation.current)setMessage(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotOpenThisDownload',"Could not open this download."));}
  }

  return <main className="xc-setup xc-stack">
    <h1>{listing?.name??accountMessage('fiYourFiles','Your files')}</h1>
    <p>{accountMessage('uiOfflineFilesHint',"Offline. Only files kept on this device can be opened.")}</p>
    {path.length>1&&<button className="xc-button xc-secondary" onClick={()=>{setTrack(undefined);setPath(prior=>prior.slice(0,-1));}}>{accountMessage('shBack',"Back")}</button>}
    {listing?.folders.map(item=><button key={item.id} className="xc-button xc-secondary" onClick={()=>{setTrack(undefined);setPath(prior=>[...prior,item.id]);}}>{item.name}</button>)}
    {(listing?.files??downloads.filter(item=>item.folder===folder)).map(item=>{
      const download=downloads.find(value=>value.id===item.id);
      const downloaded=!!download&&offlineDownloadState(download,item)==='downloaded';
      return <div key={item.id} className="xc-list-row">
        <span>{item.name} · {downloaded?accountMessage('fiDownloaded',"Downloaded"):accountMessage('uiOnlineOnly2',"Online only")}</span>
        {downloaded&&<button className="xc-button xc-secondary" onClick={()=>void open(download)}>{download.storage==='file'?accountMessage('saveCopy',"Save a copy"):accountMessage('lvPlay',"Play")}</button>}
        {owner&&download&&<button className="xc-button xc-secondary" onClick={()=>void removeOfflineTrack(owner,item.id).then(()=>{
          release.current();setTrack(undefined);setDownloads(rows=>rows.filter(value=>value.id!==item.id));
        }).catch(()=>setMessage(accountMessage('fiRemoveDownloadFailed',"Could not remove the download.")))}>{accountMessage('lvRemoveLocal',"Remove local download")}</button>}
      </div>;
    })}
    {track&&<audio aria-label={track.name} src={track.url} controls autoPlay/>}
    {!listing&&!downloads.length&&<p>{accountMessage('uiOfflineFolderHint',"Open this folder while connected to see its file list offline.")}</p>}
    {message&&<p role="alert">{message}</p>}
    <a href="/files">{accountMessage('uiReconnectToXCenterID',"Reconnect to X-Center ID")}</a>
  </main>;
}
