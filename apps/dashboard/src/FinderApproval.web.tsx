import {accountMessage,localizedProblem} from './account-locale';
import {
  nativeCallbackURL,
  legacyCallbackScheme,
  isNativeCallbackScheme,
  type NativeCallbackScheme
} from './native-callback';
import Skeleton from './Skeleton.web';
import {useEffect,useState} from 'react';
import {startAuthentication,startRegistration} from '@simplewebauthn/browser';
import {api,AccountApiError} from './web-account';
import Reauthenticate from './Reauthenticate.web';
import {KeyRound,LockKeyhole} from 'lucide-react';

type Approval={name:string;method:'pin'|'passkey';operation:'open'|'rename'|'delete'|'enroll';destination?:string;native?:boolean;desktop?:boolean;callbackScheme?:NativeCallbackScheme};
export default function FinderApproval({ticket,proof}:{ticket:string;proof?:string}){
  const [approval,setApproval]=useState<Approval|null>(null);
  const [pin,setPin]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  const [needsProof,setNeedsProof]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const auth=proof?{proof}:{};
  useEffect(()=>{
    const controller=new AbortController();
    void api('files/finder',{action:'info',ticket,...auth},'POST',controller.signal).then(setApproval)
      .catch(error=>{if(!controller.signal.aborted){if(proof&&error instanceof AccountApiError&&error.status===428)setNeedsProof(true);else setError(localizedProblem(error.message));}});
    return ()=>controller.abort();
  },[ticket,proof,attempt]);
  async function confirm(){
    if(!approval||busy)return;
    setBusy(true);setError('');
    try{
      let credentials:object={pin};
      if(approval.method==='passkey'){
        const options=await api('files/finder',{action:'options',ticket,...auth});
        credentials={challenge:options.ticket,response:approval.operation==='enroll'?await startRegistration({optionsJSON:options.options}):await startAuthentication({optionsJSON:options.options})};
      }
      await api('files/finder',{action:'confirm',ticket,...auth,...credentials});
      setPin('');setDone(true);
      if(approval.native){
        const callbackScheme=approval.callbackScheme===undefined
          ?legacyCallbackScheme
          :approval.callbackScheme;

        if(!isNativeCallbackScheme(callbackScheme))
          throw new Error('Invalid authentication callback scheme.');

        window.location.href=
          nativeCallbackURL('folder-approval',callbackScheme)+
          '?ticket='+encodeURIComponent(ticket);
      }
    }catch(error){setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotUnlockTheFolder',"Could not unlock the folder."));}
    finally{setBusy(false);}
  }
  if(needsProof&&proof)return <main className="xc-setup"><Reauthenticate request={proof} complete={()=>{setNeedsProof(false);setAttempt(value=>value+1);}}/></main>;
  return <main className="xc-setup"><section className="xc-card xc-pad xc-stack">
    <span className="xc-symbol xc-lavender"><LockKeyhole/></span>
    <h1>{done?accountMessage('uiFolderAccessApproved',"Folder access approved"):approval?.native||approval?.desktop?accountMessage('uiConfirmFolderAccess',"Confirm folder access"):accountMessage('uiConfirmFinderAccess',"Confirm Finder access")}</h1>
    {done?<p>{accountMessage('uiReturnTo',"Return to")} {approval?.native||approval?.desktop?'X-Center ID':'Finder'} {accountMessage('uiToContinue',"to continue.")}</p>:approval&&<>
      <p>{approval.operation==='enroll'?accountMessage('uiCreateAPasskeyFor',"Create a passkey for"):approval.operation==='open'?accountMessage('uiOpen',"Open"):approval.operation==='rename'?accountMessage('uiRenameOrMove',"Rename or move"):accountMessage('dirDelete',"Delete")} <strong>{approval.name}</strong> in {approval.native||approval.desktop?accountMessage('uiTheXCenterIDApp',"the X-Center ID app"):'Finder'}.</p>
      {approval.destination&&<p>{accountMessage('dpDestination',"Destination:")} {approval.destination}</p>}
      {approval.operation==='delete'&&<p>{accountMessage('uiPermanentFolderRemoval',"This removes the folder and its contents permanently.")}</p>}
      <form onSubmit={event=>{event.preventDefault();void confirm();}}>
        {approval.method==='pin'&&<label>{accountMessage('nfFolderPin',"Folder PIN")}<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4,12}" minLength={4} maxLength={12} required value={pin} onChange={e=>setPin(e.target.value)}/></label>}
        <button className="xc-button xc-primary xc-full" disabled={busy}><KeyRound size={18}/>{busy?accountMessage('uiConfirming',"Confirming…"):approval.operation==='enroll'?accountMessage('uiCreatePasskey',"Create passkey"):approval.method==='pin'?accountMessage('uiConfirmPIN',"Confirm PIN"):accountMessage('uiConfirmWithFolderPasskey',"Confirm with folder passkey")}</button>
      </form>
      <button className="xc-button xc-secondary" disabled={busy} onClick={()=>void api('files/finder',{action:'cancel',ticket,...auth}).then(()=>{setApproval(null);setError(accountMessage('uiRequestCancelled',"Request cancelled."));})}>{accountMessage('cancel',"Cancel")}</button>
    </>}
    {!approval&&!done&&!error&&<Skeleton card={false} count={2} label={accountMessage('uiLoadingFolderApproval',"Loading folder approval")}/>}
    {error&&<p role="alert">{error}</p>}
  </section></main>;
}
