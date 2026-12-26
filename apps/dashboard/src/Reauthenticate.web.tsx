import {accountMessage,localizedProblem} from './account-locale';
import {desktopConfirmIdentity,isDesktop} from './desktop-approval.web';
import {useState} from 'react';
import {startAuthentication} from '@simplewebauthn/browser';
import {api,AccountApiError} from './web-account';
import {signalRevokedCredentials} from './passkey-signals';

export async function confirmIdentity(request?:string){
  if(isDesktop&&!request)return desktopConfirmIdentity();
  const optionsJSON=await api('reauth/options',{request});
  const response=await startAuthentication({optionsJSON});
  try{return await api('reauth/finish',{response});}
  catch(error){
    if(error instanceof AccountApiError&&error.body?.code==='credential_removed')await signalRevokedCredentials(window.PublicKeyCredential,location.hostname,[response.id]);
    throw error;
  }
}

export default function Reauthenticate({complete,request}:{complete?:()=>void;request?:string}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  return <section className="xc-card xc-pad xc-stack">
    <h2>{accountMessage('uiConfirmYourIdentity',"Confirm your identity")}</h2>
    <p>{accountMessage('uiVerifySessionHint',"Use a passkey to open protected controls for this session.")}</p>
    {done?<p role="status">{accountMessage('uiIdentityConfirmedReturnToXCenterID',"Identity confirmed. Return to X-Center ID.")}</p>:<button type="button" className="xc-button xc-primary xc-self-start" disabled={busy} onClick={()=>{
      setBusy(true);setError('');
      void (async()=>{
        const result=await confirmIdentity(request);
        if(result.desktopConfirmed){setDone(true);complete?.();return;}
        if(result.returnTo)window.location.assign(result.returnTo);
        else complete?.();
      })().catch(error=>setError(error.name==='NotAllowedError'?accountMessage('uiConfirmationCanceled',"Confirmation canceled."):localizedProblem(error.message))).finally(()=>setBusy(false));
    }}>{accountMessage('nfAuthenticate',"Authenticate")}</button>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
