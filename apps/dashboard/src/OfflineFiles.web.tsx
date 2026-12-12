import {useEffect,useRef,useState} from 'react';
import {offlineDownloadState} from './offline-download-state';
import {useOfflineLibrary} from './offline-library.web';
import {offlineFileSource} from './offline-music.web';
import {formatBytes} from './storage-summary';

type Entry={id:string;name:string;size:number;sha256?:string};

export default function OfflineFiles({owner,folder,items}:{owner:string;folder:string|null;items:readonly Entry[]}){
  const offline=useOfflineLibrary(owner,folder,'file');
  const [shown,show]=useState(false);
  const [error,setError]=useState('');
  const exportRequest=useRef<AbortController|null>(null);
  useEffect(()=>()=>exportRequest.current?.abort(),[]);
  const records=new Map(offline.tracks.map(track=>[track.id,track]));
  const state=(item:Entry)=>offlineDownloadState(records.get(item.id),item);
  const rows=offline.downloadedOnly?items.filter(item=>state(item)==='downloaded'):items;

  async function exportFile(item:Entry){
    exportRequest.current?.abort();
    const operation=new AbortController();
    exportRequest.current=operation;
    setError('');
    try{
      const source=await offlineFileSource(owner,folder,item.id);
      if(!source)throw new Error('Refresh this download while connected.');
      if(operation.signal.aborted){source.dispose();return;}
      const anchor=document.createElement('a');
      anchor.download=item.name;
      anchor.href=source.url;
      anchor.click();
      setTimeout(source.dispose,1000);
    }catch(error){
      if(!operation.signal.aborted)setError(error instanceof Error?error.message:'Could not save an offline copy.');
    }
  }

  return <section aria-label="Offline files" className="xc-stack">
    <div><button type="button" className="xc-button xc-secondary" aria-expanded={shown} onClick={()=>show(!shown)}>Offline files</button></div>
    {shown&&<>
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={!!offline.progress||!items.length}
          onClick={()=>void offline.download(items.filter(item=>state(item)!=='downloaded').map(item=>item.id))}>Keep files downloaded</button>
        <button type="button" className="xc-button xc-secondary" aria-pressed={offline.downloadedOnly}
          onClick={()=>offline.setDownloadedOnly(!offline.downloadedOnly)}>Downloaded only</button>
        <label><input type="checkbox" checked={offline.wifiOnly}
          onChange={event=>offline.changeWifiOnly(event.currentTarget.checked)}/> Wi-Fi only</label>
      </div>
      <p>{offline.tracks.length} downloads · {formatBytes(offline.tracks.reduce((bytes,item)=>bytes+item.size,0))}</p>
      {offline.progress&&<div className="xc-actions" role="status">
        <progress value={offline.progress.received} max={Math.max(1,offline.progress.size)} aria-label="Download progress"/>
        <button type="button" className="xc-button xc-secondary" onClick={offline.cancel}>Cancel download</button>
      </div>}
      {rows.map(item=><div key={item.id} className="xc-list-row">
        <span>{item.name}{state(item)==='stale'?' · Needs refresh':state(item)==='expired'?' · Expired':
          state(item)==='downloaded'?' · Downloaded':''}</span>
        <div className="xc-actions">
          <button type="button" className="xc-button xc-secondary" disabled={!!offline.progress}
            onClick={()=>void offline.download([item.id])}>{offline.failed===item.id?'Retry download':
              records.has(item.id)?'Refresh':'Keep downloaded'}</button>
          {state(item)==='downloaded'&&<button type="button" className="xc-button xc-secondary"
            onClick={()=>void exportFile(item)}>Save a copy</button>}
          {records.has(item.id)&&<button type="button" className="xc-button xc-secondary" disabled={!!offline.progress}
            onClick={()=>void offline.remove(item.id)}>Remove download</button>}
        </div>
      </div>)}
      {(offline.error||error)&&<p role="alert">{offline.error||error}</p>}
    </>}
  </section>;
}
