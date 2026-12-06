import Skeleton from './Skeleton.web';
import {useEffect,useState} from 'react';
import {startAuthentication} from '@simplewebauthn/browser';
import {api} from './web-account';
import {KeyRound,LockKeyhole} from 'lucide-react';

type Approval={name:string;method:'pin'|'passkey';operation:'open'|'rename'|'delete';destination?:string};
export default function FinderApproval({ticket}:{ticket:string}){
  const [approval,setApproval]=useState<Approval|null>(null);
  const [pin,setPin]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void api('files/finder',{action:'info',ticket},'POST',controller.signal).then(setApproval)
      .catch(error=>{if(!controller.signal.aborted)setError(error.message);});
    return ()=>controller.abort();
  },[ticket]);
  async function confirm(){
    if(!approval||busy)return;
    setBusy(true);setError('');
    try{
      let credentials:object={pin};
      if(approval.method==='passkey'){
        const options=await api('files/finder',{action:'options',ticket});
        credentials={challenge:options.ticket,response:await startAuthentication({optionsJSON:options.options})};
      }
      await api('files/finder',{action:'confirm',ticket,...credentials});
      setPin('');setDone(true);
    }catch(error){setError(error instanceof Error?error.message:'Could not unlock the folder.');}
    finally{setBusy(false);}
  }
  return <main className="xc-setup"><section className="xc-card xc-pad xc-stack">
    <span className="xc-symbol xc-lavender"><LockKeyhole/></span>
    <h1>{done?'Folder access approved':'Confirm Finder access'}</h1>
    {done?<p>Return to Finder to continue.</p>:approval&&<>
      <p>{approval.operation==='open'?'Open':approval.operation==='rename'?'Rename or move':'Delete'} <strong>{approval.name}</strong> in Finder.</p>
      {approval.destination&&<p>Destination: {approval.destination}</p>}
      {approval.operation==='delete'&&<p>This removes the folder and its contents permanently.</p>}
      <form onSubmit={event=>{event.preventDefault();void confirm();}}>
        {approval.method==='pin'&&<label>Folder PIN<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4,12}" minLength={4} maxLength={12} required value={pin} onChange={e=>setPin(e.target.value)}/></label>}
        <button className="xc-button xc-primary xc-full" disabled={busy}><KeyRound size={18}/>{busy?'Confirming…':approval.method==='pin'?'Confirm PIN':'Confirm with folder passkey'}</button>
      </form>
      <button className="xc-button xc-secondary" disabled={busy} onClick={()=>void api('files/finder',{action:'cancel',ticket}).then(()=>{setApproval(null);setError('Request cancelled.');})}>Cancel</button>
    </>}
    {!approval&&!done&&!error&&<Skeleton card={false} count={2} label="Loading folder approval"/>}
    {error&&<p role="alert">{error}</p>}
  </section></main>;
}
