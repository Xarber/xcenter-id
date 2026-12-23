// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect, useRef, useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {accountMessage} from './account-locale';

function meta(name: string) {
  return typeof document === 'undefined' ? '' :
    document.querySelector<HTMLMetaElement>('meta[name="'+name+'"]')?.content ?? '';
}

export default function WebBuildRevision() {
  // A tab may outlive several releases. Report the bundle it actually loaded.
  const hash = meta('xid-web-revision');
  return /^[a-f0-9]{40}$/.test(hash) ?
    <p>{accountMessage('webRevision','Build revision')} <code title={hash}>{hash.slice(0,12)}</code></p> : null;
}

type Update = {version:string; features:string[]};

export function WebUpdateNotice({settings}: {settings:boolean}) {
  const shell = meta('xid-shell');
  const enabled = !!shell && typeof navigator !== 'undefined' && 'serviceWorker' in navigator &&
    !navigator.userAgent.includes('XCenterIDDesktop/');
  const [available,setAvailable] = useState<Update>();
  const [status,setStatus] = useState<'idle'|'checking'|'current'|'error'>('idle');
  const check = useRef<()=>void>(()=>{});
  useEffect(()=>{
    if (!enabled) return;
    const service = navigator.serviceWorker;
    let active = true;
    let last = Date.now();
    let port: MessagePort | undefined;
    function inspect() {
      if (!active) return;
      const worker = service.controller;
      if (!worker) return;
      const channel = new MessageChannel();
      port?.close();
      port = channel.port1;
      port.onmessage = ({data})=>{
        channel.port1.close();
        if (!active || worker !== service.controller || data?.type !== 'xid-shell') return;
        setAvailable(data.shell !== shell ? {version:data.version,features:data.features} : undefined);
      };
      worker.postMessage({type:'xid-check-shell'},[channel.port2]);
    }
    const refresh = async (explicit:boolean)=>{
      if (!explicit && (document.hidden || Date.now()-last < 5*60_000)) return;
      last = Date.now();
      if (explicit) setStatus('checking');
      try {
        const registration = await service.getRegistration();
        if (!registration || !navigator.onLine) throw Error();
        await registration.update();
        const installing = registration.installing || registration.waiting;
        if (installing) await new Promise<void>((resolve,reject)=>{
          const changed = ()=>{
            if (installing.state==='activated') resolve();
            else if (installing.state==='redundant') reject();
            else return;
            installing.removeEventListener('statechange',changed);
          };
          installing.addEventListener('statechange',changed);
          changed();
        });
        if (!active) return;
        inspect();
        if (explicit) setStatus('current');
      } catch {
        if (active && explicit) setStatus('error');
      }
    };
    check.current = ()=>void refresh(true);
    function resume() { void refresh(false); }
    service.addEventListener('controllerchange',inspect);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    inspect();
    return ()=>{
      active = false;
      port?.close();
      service.removeEventListener('controllerchange',inspect);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('online',resume);
    };
  },[enabled,shell]);

  if (!enabled) return null;
  if (available) return <div className="xc-notice xc-web-update" role="status">
    <div><strong>{accountMessage('webReady','Update ready')} · {available.version}</strong>
      {available.features.length>0&&<p>{available.features.join(' · ')}</p>}
      <p>{accountMessage('webSave','Finish any edits before reloading.')}</p>
    </div>
    <button className="xc-button xc-secondary" type="button" onClick={()=>location.reload()}>
      <RefreshCw size={17} aria-hidden="true"/>{accountMessage('webReload','Reload')}
    </button>
  </div>;
  if (!settings) return null;
  return <div className="xc-web-update">
    <span role="status">{status==='current'?accountMessage('webCurrent','Up to date'):
      status==='error'?accountMessage('webFailed','Couldn’t check for updates. Try again when online.'):null}</span>
    <button type="button" className="xc-button xc-secondary" disabled={status==='checking'} onClick={()=>check.current()}>
      <RefreshCw size={17} aria-hidden="true"/>{status==='checking'?accountMessage('webChecking','Checking…'):accountMessage('webCheck','Check for updates')}
    </button>
  </div>;
}
