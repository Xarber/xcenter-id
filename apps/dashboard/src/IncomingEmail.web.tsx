import {accountMessage,localizedProblem} from './account-locale';
import {useConfirmDialog} from './dialog-model';
import {hasPendingDelivery,verificationStatus,type VerificationAddress,type VerificationStatus} from './email-verification-status';
import {useEffect,useState} from 'react';
import {api} from './web-account';
import {confirmIdentity} from './Reauthenticate.web';

export default function IncomingEmail({updated,addresses,embedded=false}:{embedded?:boolean;updated:()=>Promise<void>;addresses:VerificationAddress[]}){
  const confirmAction=useConfirmDialog();
  const [info,setInfo]=useState<VerificationStatus|null>(null);
  const [email,setEmail]=useState('');
  const [draft,setDraft]=useState<{mailto:string;address:string;expires:number}|null>(null);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  async function check(report=false,address?:string){
    const next:VerificationStatus=await api('email/incoming');
    setInfo(next);
    const target=address??draft?.address??info?.pending?.address??info?.outgoing?.address;
    const message=verificationStatus(next,target);
    if(draft&&(!next.pending||next.pending.address!==draft.address))setDraft(null);
    const completed=!!target&&!hasPendingDelivery(next)&&!!(info?.pending||info?.outgoing||draft);
    if(report||completed||message==='Email verified.'&&!!target)setStatus(message);
    if(report||message==='Email verified.'&&!!target)await updated();
  }
  async function removeAddress(address:string){
    if(!await confirmAction(accountMessage('uiRemoveEmailQuestion','Remove this email address from your account?'),accountMessage('uiRemoveAddressAction','Remove address')))return;
    setBusy(true);setStatus('');
    try{
      if(!(await api('session/access')).confirmed)await confirmIdentity();
      await api('email/remove',{email:address});
      await check();await updated();
      setStatus(accountMessage('uiEmailAddressRemoved',"Email address removed."));
    }catch(error){
      setStatus(error instanceof Error&&error.name==='NotAllowedError'?accountMessage('uiConfirmationCanceled',"Confirmation canceled."):error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotRemoveTheEmailAddress',"Could not remove the email address."));
    }finally{setBusy(false);}
  }
  useEffect(()=>{void check().catch(error=>setStatus(localizedProblem(error.message)));},[]);
  useEffect(()=>{
    if(!info?.pending&&!info?.outgoing)return;
    const refresh=()=>void check().catch(()=>{});
    const timer=setInterval(refresh,5000);
    window.addEventListener('focus',refresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[info?.pending?.address,info?.outgoing?.address,draft]);
  if(!info?.enabled&&!info?.canSendLink&&!status&&!addresses.length)return null;
  return <section className={embedded?'xc-stack':'xc-card xc-pad xc-stack'}>
    {!embedded&&<h2>{accountMessage('uiEmailAddresses',"Email addresses")}</h2>}
    <p>{accountMessage('uiVerifyAddressHint',"Verify an address by opening a link sent to it, or by sending a prepared message from that address.")}</p>
    <form className="xc-inline-form" onSubmit={event=>{
      event.preventDefault();setBusy(true);setStatus('');
      void api('email/add',{email}).then(async()=>{setEmail('');setStatus(accountMessage('uiAddressAddedUnverified',"Address added · Unverified"));await check();await updated();}).catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
    }}>
      <label>{accountMessage('uiEmailToVerify',"Email to verify")}<input type="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)}/></label>
      <button className="xc-button xc-secondary" disabled={busy}>{accountMessage('uiAddEmail',"Add email")}</button>
    </form>
    {addresses.map(item=><div key={item.address} className="xc-list-row"><div><strong>{item.address}</strong><p>{item.verified?accountMessage('uiVerified',"Verified"):accountMessage('uiUnverifiedAddressHint',"Unverified · Cannot be used for sign-in or shared with apps")}</p></div>{!item.verified&&info?.canSendLink&&<button type="button" className="xc-button xc-primary" disabled={busy} onClick={()=>{setBusy(true);setStatus(accountMessage('uiSendingVerificationLink',"Sending verification link…"));void api('email',{email:item.address}).then(()=>check(true,item.address)).catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));}}>{accountMessage('uiEmailMeALink',"Email me a link")}</button>}{!item.verified&&info?.enabled&&<button className="xc-button xc-secondary" disabled={busy} onClick={()=>{setBusy(true);void api('email/incoming',{email:item.address}).then(result=>{setDraft(result);window.location.href=result.mailto;return check(true,result.address);}).catch(e=>setStatus(localizedProblem(e.message))).finally(()=>setBusy(false));}}>{accountMessage('uiSendAVerificationEmail',"Send a verification email")}</button>}<button className="xc-button xc-secondary" disabled={busy} onClick={()=>void removeAddress(item.address)}>{accountMessage('pkRemove',"Remove")}</button></div>)}
    {draft&&<><p>{accountMessage('uiSendFrom',"Send from")} <strong>{draft.address}</strong>{accountMessage('uiAuthenticateMessageHint',". Your email provider must authenticate the message.")}</p>
      <a className="xc-button xc-primary xc-self-start" href={draft.mailto}>{accountMessage('uiOpenVerificationEmail',"Open verification email")}</a>
      <p>{accountMessage('uiExpires',"Expires")} {new Date(draft.expires).toLocaleTimeString()}{accountMessage('uiDeliveryNormallyTakesAFewMinutes',". Delivery normally takes a few minutes.")}</p></>}
    {hasPendingDelivery(info,Date.now(),addresses)&&<button type="button" className="xc-button xc-secondary xc-self-start" disabled={busy} onClick={()=>{setBusy(true);setStatus(accountMessage('uiCheckingVerification',"Checking verification…"));void check(true).catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));}}>{accountMessage('uiCheckDelivery',"Check delivery")}</button>}
    {status&&<p role="status">{status}</p>}
  </section>;
}
