import {
  nativeCallbackURL,
  legacyCallbackScheme,
  publicCallbackScheme
} from './native-callback';
import {useEffect,useRef,useState} from 'react';
import {KeyRound} from 'lucide-react';
import {api} from './web-account';
import {removeFolderPasskeys} from './SecureFolderDialog.web';

export default function PasskeyCleanup(){
  const [receipt]=useState(()=>location.hash.slice(1));
  const [native]=useState(()=>new URLSearchParams(location.search).get('native')==='1');
  const [status,setStatus]=useState<'ready'|'working'|'done'|'manual'>('ready');
  const started=useRef(false);
  async function clean(){
    if(started.current)return;
    started.current=true;
    setStatus('working');
    try{
      const result=await api('passkey/cleanup',{receipt});
      history.replaceState(null,'','/passkey-cleanup');
      setStatus(await removeFolderPasskeys(result.ids)?'done':'manual');
    }catch{setStatus('manual');}
  }
  useEffect(()=>{if(/^[A-Za-z0-9_-]{43}$/.test(receipt))void clean();},[receipt]);
  const requestedCallback=
    new URLSearchParams(window.location.search)
      .get('callback_scheme');

  const callbackScheme=
    requestedCallback===publicCallbackScheme
      ?publicCallbackScheme
      :legacyCallbackScheme;

  const returnToApp=()=>window.location.assign(
    native
      ?nativeCallbackURL('passkey-cleanup',callbackScheme)
      :'/signin'
  );
  return <main className="xc-setup"><section className="xc-card xc-pad xc-stack">
    <span className="xc-symbol xc-lavender"><KeyRound/></span>
    <h1>Remove saved passkeys</h1>
    {status==='ready'||status==='working'?<>
      <p>Update this device’s password manager to remove revoked X-Center ID passkeys.</p>
      <button className="xc-button xc-primary" disabled={status==='working'||!/^[A-Za-z0-9_-]{43}$/.test(receipt)} onClick={()=>void clean()}>{status==='working'?'Updating…':'Update password manager'}</button>
    </>:<p role="status">{status==='done'?'The removal request was sent to your password manager.':'Your account credentials have been revoked. Open your password manager to remove any saved copies.'}</p>}
    <button className="xc-button xc-secondary" onClick={returnToApp}>Return to X-Center ID</button>
  </section></main>;
}
