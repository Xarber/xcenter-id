import {accountMessage,localizedProblem} from './account-locale';
import Skeleton from './Skeleton.web';
import ListPages from './ListPages.web';
import {useListPage} from './list-page';
import { IconAction } from './AdminUsers.web';
import { ArrowLeft, Check, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api,previewDashboardReads } from './web-account';
import type { SupportMessage, SupportRequest } from './support-model';

export function SupportPage({offline=false}:{offline?:boolean}) {
  const [requests,setRequests]=useState<{id:string;subject:string;reply:string|null}[]>([]);
  const [ready,setReady]=useState(false);
  const [revision,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const paint=(result:{requests:typeof requests})=>{
      if(!controller.signal.aborted){setRequests(result.requests);setReady(true);}
    };
    const stop=previewDashboardReads(['support'],([saved])=>paint(saved));
    void api('support',undefined,'GET',controller.signal).then(paint)
      .catch(error=>{if(!controller.signal.aborted)setStatus(localizedProblem(error.message));})
      .finally(()=>{stop();if(!controller.signal.aborted)setReady(true);});
    return ()=>{stop();controller.abort();};
  },[offline,revision]);
  const [subject,setSubject]=useState('');
  const [text,setText]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  return <form className="xc-card xc-pad xc-stack" onSubmit={event=>{
    event.preventDefault();if(offline)return;setBusy(true);setStatus('');
    void api('support',{subject,text}).then(()=>{
      reload(v=>v+1);setSubject('');setText('');setStatus(accountMessage('uiRequestSentCheckMailForAReply',"Request sent. Check Mail for a reply."));
    }).catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
  }}>
    <h2>{accountMessage('shContactSupport',"Contact support")}</h2>
    {!ready&&<Skeleton card={false} count={2} label={accountMessage('uiLoadingSupportRequests',"Loading support requests")}/>}
    {requests.map(request=><div key={request.id}><strong>{request.subject}</strong><p style={{whiteSpace:'pre-wrap'}}>{request.reply??accountMessage('uiAwaitingReply','Awaiting a reply.')}</p></div>)}
    {!offline&&<><p>{accountMessage('uiFeedbackHint',"Send feedback or get help with your account. X-Center administrators can read your request.")}</p>
    <label>{accountMessage('subject',"Subject")}<input required maxLength={120} value={subject} onChange={event=>setSubject(event.target.value)}/></label>
    <label>{accountMessage('message',"Message")}<textarea required rows={5} maxLength={3000} value={text} onChange={event=>setText(event.target.value)}/></label>
    <button className="xc-button xc-primary xc-self-start" disabled={busy||!subject.trim()||!text.trim()}>{accountMessage('uiSendToSupport',"Send to support")}</button></>}
    {status&&<p role="status">{status}</p>}
  </form>;
}

export function AdminSupport() {
  const [requests,setRequests]=useState<SupportRequest[]>([]);
  const page=useListPage(requests.length);
  const [open,setOpen]=useState<{id:string;message:SupportMessage}|null>(null);
  const [text,setText]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState(false);
  async function load(){setRequests((await api('admin/support')).requests);}
  function run(work:()=>Promise<void>){
    setBusy(true);setStatus('');
    void work().catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
  }
  useEffect(()=>{
    const id=new URLSearchParams(location.search).get('support');
    run(async()=>{
      await load();
      if(id&&/^[0-9a-f-]{36}$/.test(id)){
        setOpen({id,message:await api('admin/support/'+id)});
        requestAnimationFrame(()=>document.getElementById('support-inbox')?.scrollIntoView());
      }
    });
  },[]);
  return <section id="support-inbox" className="xc-card xc-pad xc-stack">
    <h2>{accountMessage('nfSupportInbox',"Support inbox")}</h2>
    {open?<article className="xc-stack">
      <IconAction label={accountMessage('uiAllRequests',"All requests")} disabled={busy} onClick={()=>{setOpen(null);setConfirm(false);}}><ArrowLeft size={20}/></IconAction>
      <h3>{open.message.subject||accountMessage('noSubject','(No subject)')}</h3>
      <p>{open.message.sender}{open.message.external?accountMessage('uiUnverifiedEmailSender',"· Unverified email sender"):''}</p>
      <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{open.message.text}</p>
      {open.message.canReply&&<form className="xc-stack" onSubmit={event=>{
        event.preventDefault();
        run(async()=>{await api('admin/support/'+open.id,{text});setOpen(null);setText('');await load();setStatus(accountMessage('nfReplyDelivered',"Reply delivered to Mail."));});
      }}>
        <label>{accountMessage('nfReply',"Reply")}<textarea required rows={4} maxLength={3000} value={text} onChange={event=>setText(event.target.value)}/></label>
        <IconAction type="submit" label={accountMessage('nfSendReply',"Send mailbox reply")} disabled={busy||!text.trim()}><Send size={20}/></IconAction>
      </form>}
      {open.message.external&&<p>{accountMessage('uiExternalReplyHint',"External replies require a configured email sender.")}</p>}
      <IconAction label={confirm?accountMessage('pkConfirmRemoval',"Confirm removal"):accountMessage('nfRemoveRequest',"Remove request")} disabled={busy} onClick={()=>{
        if(!confirm){setConfirm(true);return;}
        run(async()=>{await api('admin/support/'+open.id,{},'DELETE');setOpen(null);setConfirm(false);await load();});
      }}>{confirm?<Check size={20}/>:<Trash2 size={20}/>}</IconAction>
    </article>:<>
      <IconAction label={accountMessage('nfRefreshRequests',"Refresh requests")} disabled={busy} onClick={()=>run(load)}><RefreshCw size={20}/></IconAction>
      {requests.length===0&&!busy&&<p>{accountMessage('nfNoSupport',"No support requests.")}</p>}
      {requests.slice(page.start,page.end).map(request=><button type="button" className="xc-button xc-secondary xc-self-start" key={request.id} disabled={busy}
        onClick={()=>run(async()=>{setOpen({id:request.id,message:await api('admin/support/'+request.id)});setText('');setConfirm(false);})}>
        {request.external?accountMessage('nfIncomingEmail',"Incoming email"):request.replied?accountMessage('nfAnsweredRequest',"Answered request"):accountMessage('nfAccountRequest',"Account request")} · {new Date(request.received).toLocaleString()}
      </button>)}
      <ListPages state={page} label={accountMessage('nfSupportRequests',"Support requests")}/>
    </>}
    {status&&<p role="status">{status}</p>}
  </section>;
}
