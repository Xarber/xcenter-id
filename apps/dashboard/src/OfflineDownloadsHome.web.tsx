import {useEffect,useRef,useState} from 'react';
import {initializeOfflineVault,listOfflineTracks,lockOfflineVault,offlineFileSource,
  offlineMusicSource,offlineVaultOwner,offlineVaultStatus,unlockOfflineVault,type OfflineTrack} from './offline-music.web';

export function OfflineVaultSettings({owner}:{owner:string}){
  const [status,setStatus]=useState<Awaited<ReturnType<typeof offlineVaultStatus>>>();
  const [passphrase,setPassphrase]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{void offlineVaultStatus(owner).then(setStatus).catch(()=>setMessage('Offline storage is unavailable in this browser.'));},[owner]);
  async function submit(){
    setBusy(true);setMessage('');
    try{
      if(status?.enabled)await unlockOfflineVault(owner,passphrase);
      else{
        if(passphrase!==confirmation)throw new Error('The offline passphrases must match.');
        await initializeOfflineVault(owner,passphrase);
      }
      setPassphrase('');setConfirmation('');
      setStatus(await offlineVaultStatus(owner));
    }catch(error){setMessage(error instanceof Error?error.message:'Could not prepare offline access.');}
    finally{setBusy(false);}
  }
  return <section className="xc-card xc-pad xc-stack">
    <h2>Offline reopening</h2>
    <p>Set an offline passphrase to reopen downloaded files after closing the browser. Download access expires after 24 hours.</p>
    {status?.unlocked?<><p>Offline downloads unlocked in this tab.</p>
      <button type="button" className="xc-button xc-secondary" onClick={()=>{lockOfflineVault(owner);void offlineVaultStatus(owner).then(setStatus);}}>Lock downloads</button>
    </>:status&&!status.enabled&&status.downloads>0?
      <p>Remove your existing downloads before setting an offline passphrase, then download the files again.</p>:
      status&&<form className="xc-stack" onSubmit={event=>{event.preventDefault();void submit();}}>
        <label>Offline passphrase<input type="password" minLength={12} maxLength={256} required autoComplete={status.enabled?'current-password':'new-password'}
          value={passphrase} onChange={event=>setPassphrase(event.currentTarget.value)}/></label>
        {!status.enabled&&<label>Confirm offline passphrase<input type="password" minLength={12} maxLength={256} required autoComplete="new-password"
          value={confirmation} onChange={event=>setConfirmation(event.currentTarget.value)}/></label>}
        <button className="xc-button xc-primary" disabled={busy}>{status.enabled?'Unlock downloads':'Set offline passphrase'}</button>
      </form>}
    {status?.enabled&&<a href="/offline-downloads">Open offline downloads</a>}
    {message&&<p role="alert">{message}</p>}
  </section>;
}

export default function OfflineDownloadsHome(){
  const [owner]=useState(offlineVaultOwner);
  const [offline,setOffline]=useState(()=>!navigator.onLine||/\bXCenterIDOffline\/1\b/.test(navigator.userAgent));
  const [downloads,setDownloads]=useState<OfflineTrack[]>();
  const [passphrase,setPassphrase]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [track,setTrack]=useState<{name:string;url:string}>();
  const authenticated=useRef(false);
  const operation=useRef(0);
  const release=useRef<()=>void>(()=>{});

  function close(){
    authenticated.current=false;
    operation.current++;
    if(owner)lockOfflineVault(owner);
    release.current();
    setTrack(undefined);
    setDownloads(undefined);
    setBusy(false);
  }
  useEffect(()=>{
    function network(){
      setOffline(!navigator.onLine);
      if(navigator.onLine)close();
    }
    function account(){if(offlineVaultOwner()!==owner)close();}
    window.addEventListener('online',network);
    window.addEventListener('offline',network);
    window.addEventListener('storage',account);
    window.addEventListener('pagehide',close);
    return ()=>{
      window.removeEventListener('online',network);
      window.removeEventListener('offline',network);
      window.removeEventListener('storage',account);
      window.removeEventListener('pagehide',close);
      close();
    };
  },[owner]);

  async function unlock(){
    if(!owner||!offline||busy)return;
    const generation=++operation.current;
    setBusy(true);setMessage('');
    try{
      await unlockOfflineVault(owner,passphrase);
      if(generation!==operation.current||offlineVaultOwner()!==owner){
        lockOfflineVault(owner);return;
      }
      const rows=await listOfflineTracks(owner);
      if(generation!==operation.current)return;
      authenticated.current=true;
      setPassphrase('');
      setDownloads(rows.filter(file=>file.leaseExpiresAt>Date.now()));
    }catch(error){
      if(generation===operation.current)setMessage(error instanceof Error?error.message:'Could not unlock downloads.');
    }finally{if(generation===operation.current)setBusy(false);}
  }

  async function open(track:OfflineTrack){
    if(!owner||!authenticated.current)return;
    const generation=++operation.current;
    setMessage('');
    try{
      const source=await (track.storage==='file'?offlineFileSource(owner,track.folder,track.id):
        track.folder?offlineMusicSource(owner,track.folder,track.id):null);
      if(!source)throw new Error('This download expired. Reconnect to refresh it.');
      if(generation!==operation.current||!authenticated.current){source.dispose();return;}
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
    }catch(error){if(generation===operation.current)setMessage(error instanceof Error?error.message:'Could not open this download.');}
  }

  return <main className="xc-setup xc-stack">
    <h1>Offline downloads</h1>
    {!offline?<p>Use your signed-in Files page while connected.</p>:!owner?
      <p>Set an offline passphrase in Settings while connected to use this screen.</p>:
      downloads?<>
        <button type="button" className="xc-button xc-secondary" onClick={close}>Lock downloads</button>
        {!downloads.length&&<p>There are no unexpired downloads.</p>}
        {track&&<><p>{track.name}</p><audio src={track.url} controls autoPlay/></>}
        {downloads.map(item=><div key={item.id} className="xc-list-row">
          <span>{item.name}</span>
          <button type="button" className="xc-button xc-secondary" onClick={()=>void open(item)}>{item.storage==='file'?'Save a copy':'Play'}</button>
        </div>)}
      </>:<form className="xc-stack" onSubmit={event=>{event.preventDefault();void unlock();}}>
        <label>Offline passphrase<input type="password" required minLength={12} maxLength={256} autoComplete="current-password"
          value={passphrase} onChange={event=>setPassphrase(event.currentTarget.value)}/></label>
        <button className="xc-button xc-primary" disabled={busy}>Unlock downloads</button>
      </form>}
    {message&&<p role="alert">{message}</p>}
    <a href="/files">Go to Files</a>
  </main>;
}
