import {accountMessage,localizedProblem} from './account-locale';
import {useState} from 'react';
import {startRegistration} from '@simplewebauthn/browser';
import {api} from './web-account';
import Reauthenticate from './Reauthenticate.web';
import {KeyRound} from 'lucide-react';
export default function DesktopEnrollment({ticket}:{ticket:string}){
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState('');
 if(!confirmed)return <main className="xc-setup"><Reauthenticate request={ticket} complete={()=>setConfirmed(true)}/></main>;
 return <main className="xc-setup"><section className="xc-card xc-pad xc-stack"><h1>{accountMessage('uiAddAPasskey',"Add a passkey")}</h1>{done?<p role="status">{accountMessage('uiPasskeySavedReturnToXCenterID',"Passkey saved. Return to X-Center ID.")}</p>:<button className="xc-button xc-primary" disabled={busy} onClick={()=>{setBusy(true);setError('');void (async()=>{const optionsJSON=await api('add/options',{request:ticket});const response=await startRegistration({optionsJSON});await api('add/finish',{request:ticket,response});setDone(true);})().catch(e=>setError(localizedProblem(e.message))).finally(()=>setBusy(false));}}><KeyRound/> {accountMessage('uiCreatePasskey',"Create passkey")}</button>}{error&&<p role="alert">{error}</p>}</section></main>;
}
