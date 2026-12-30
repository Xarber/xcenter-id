import {accountMessage,localizedProblem} from './account-locale';
import {selectOfflineVaultOwner} from './offline-music.web';
import {ChevronRight,Plus,UserRound,RotateCw} from 'lucide-react';
import {useEffect,useState} from 'react';
import {api} from './web-account';

export type BrowserAccount={slot:number;current:boolean;username:string;givenName:string;surname:string;hasPicture:boolean};

// Other browser sessions can change outside this tab. Fetch their public cards
// only for the open popover, and never cache the slot numbers between openings.
export function SidebarAccounts({add,close}:{add:string;close:(open:false)=>void}){
  const [accounts,setAccounts]=useState<BrowserAccount[]>();
  const [error,setError]=useState('');
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    let active=true;
    setError('');
    void api('switcher',undefined,'GET',controller.signal).then(result=>{
      if(!Array.isArray(result?.accounts))throw Error();
      if(active)setAccounts(result.accounts);
    }).catch(()=>{
      if(active)setError(accountMessage('shServiceDown','The account service is temporarily unavailable.'));
    }).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[attempt]);
  useEffect(()=>{
    const button=document.querySelector<HTMLButtonElement>('.xc-sidebar-profile');
    const panel=button?.closest('.xc-sidebar-account');
    const outside=(event:Event)=>{
      if(event.target instanceof Node&&!panel?.contains(event.target))close(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape')return;
      event.preventDefault();
      event.stopPropagation();
      close(false);
      button?.focus({preventScroll:true});
    };
    document.addEventListener('keydown',escape,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside);
    return ()=>{
      document.removeEventListener('keydown',escape,true);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside);
    };
  },[close]);
  return <div id="xc-other-accounts" className="xc-account-popover" aria-live="polite">
    {error?<div className="xc-stack"><small>{error}</small><button type="button" className="xc-button xc-secondary"
      onClick={()=>retry(n=>n+1)}><RotateCw size={17} aria-hidden="true"/>{accountMessage('tryAgain','Try again')}</button></div>
      :accounts?<AccountSwitcher entries={accounts.filter(entry=>!entry.current)} add={accounts.length<3?add:undefined} onError={setError}/>
      :<small role="status">{accountMessage('refreshing','Refreshing…')}</small>}
  </div>;
}
export default function AccountSwitcher({entries,add,destination='/dashboard',onError}:{entries:BrowserAccount[];add?:string;destination?:string;onError:(message:string)=>void}){
  return <div className="xc-stack xc-switcher-list" aria-label={accountMessage('uiChooseAnAccount',"Choose an account")}>
    {entries.map(account=><button key={account.slot} type="button" className="xc-list-row"
      onClick={()=>void api('switcher',{slot:account.slot}).then(()=>{selectOfflineVaultOwner();window.location.assign(destination);}).catch(error=>onError(localizedProblem(error.message)))}>
      <span className="xc-avatar">{account.hasPicture?<img alt="" src={'/account/switcher/avatar/'+account.slot}/>:<UserRound size={18}/>}</span>
      <span><strong>{account.givenName} {account.surname}</strong><small>@{account.username}</small></span>
      <ChevronRight size={17} aria-hidden="true"/>
    </button>)}
    {add&&<a className="xc-button xc-secondary" href={add}><Plus size={17}/> {accountMessage('uiAddAnotherAccount',"Add another account")}</a>}
  </div>;
}
