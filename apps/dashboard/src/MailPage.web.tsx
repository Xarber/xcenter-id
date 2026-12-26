import Skeleton from './Skeleton.web';
import {LocalMailDrafts,useLocalMailDrafts} from './LocalMailDrafts';
import {offlineSessionExpiry,webUploadStore} from './offline-music.web';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Archive,BadgeCheck,Bold,ChevronLeft,Forward,Italic,Mail,MailPlus,Paperclip,Reply,ShieldCheck,Star,Trash2,X} from 'lucide-react';
import {useConfirmDialog} from './dialog-model';
import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import type {MailMessage,PrivateAddress} from './mail-message';
import {formatBytes} from './storage-summary';
import {api,webOffline,previewDashboardReads,fileAsBase64,type Account} from './web-account';
import {MailboxList,folderLabel,type MailFolder,type MailSummary,type MailboxResult,type MailChange} from './MailboxList.web';

const notice=(error:unknown)=>error instanceof Error?localizedProblem(error.message):localizedProblem('Could not complete this action.');
const date=(value:number)=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const mailLocation=()=>/^\/mail\/([0-9a-f-]{36})$/.exec(window.location.pathname)?.[1]??null;

export default function MailPage({ account }:{account:Account}) {
  const offline=webOffline();
  const confirmAction=useConfirmDialog();
  const [data,setData]=useState<MailboxResult|null>(null);
  const [folder,setFolder]=useState('INBOX');
  const [query,setQuery]=useState<Record<string,string>>({});
  const [offset,setOffset]=useState(0);
  const [revision,refresh]=useState(0);
  const [loading,setLoading]=useState(true);
  const [failure,setFailure]=useState('');
  const [status,setStatus]=useState('');
  const [messageId,setMessageId]=useState(mailLocation);
  const [loaded,setLoaded]=useState<{id:string;message:MailSummary&MailMessage&{address?:string;toAddress?:string;formatted?:boolean;hasHtml?:boolean}}|null>(null);
  const open=loaded?.id===messageId?loaded:null;
  const [draftId,setDraftId]=useState('');
  const [premiumAliases,setPremiumAliases]=useState(false);const [aliasName,setAliasName]=useState('');const [creatingAlias,setCreatingAlias]=useState(false);
  const [aliases,setAliases]=useState<PrivateAddress[]>([]);
  const [confirmAlias,setConfirmAlias]=useState('');
  const [compose,setCompose]=useState(false);
  const [draft,setDraft]=useState({to:'',subject:'',text:''});
  const [sender,setSender]=useState('');
  const [busy,setBusy]=useState(false);
  const [formatted,setFormatted]=useState(false);
  const [attachment,setAttachment]=useState<{name:string;content:string}|undefined>();
  const [deliveryError,setDeliveryError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const visible=useRef(false);

  function replaceInboxLocation(){
    if(!visible.current)return;

    if(!/^\/mail(?:\/|$)/.test(location.pathname))
      return;

    window.history.replaceState(null,'','/mail');

    window.dispatchEvent(
      new Event('xid:nested-navigation')
    );
  }

  useLayoutEffect(()=>{
    visible.current=true;
    setMessageId(mailLocation());

    const composeDialog=dialog.current;

    return ()=>{
      visible.current=false;

      if(composeDialog?.open)
        composeDialog.close();
    };
  },[]);
  const editor=useRef<HTMLTextAreaElement>(null);
  const filePicker=useRef<HTMLInputElement>(null);
  function wrapSelection(marker:string){
    const field=editor.current;
    if(!field)return;
    const {selectionStart:start,selectionEnd:end}=field;
    setFormatted(true);
    setDraft(value=>({...value,text:value.text.slice(0,start)+marker+value.text.slice(start,end)+marker+value.text.slice(end)}));
    requestAnimationFrame(()=>{field.focus();field.setSelectionRange(start+marker.length,end+marker.length);});
  }
  const refreshMail=()=>refresh(value=>value+1);
  const storeReady=!!account.id&&!!account.canSendMail&&!!offlineSessionExpiry(account.id);
  const draftStore=useMemo(()=>storeReady?webUploadStore(account.id!):undefined,[account.id,storeReady]);
  const localDrafts=useLocalMailDrafts({owner:account.id,store:draftStore,offline,request:api,refresh:refreshMail});
  function chooseFolder(name:string){
    if(name===folder&&offset===0)return;
    setFolder(name);setOffset(0);setData(current=>current?{...current,messages:[],total:0,nextOffset:null}:null);
  }
  useEffect(()=>{
    if(!account.canReceiveMail&&!account.canSendMail)return;
    const controller=new AbortController();
    setLoading(true);setFailure('');
    const params=new URLSearchParams({...query,folder,offset:String(offset)});
    const cancel=previewDashboardReads(['inbox?'+params],([saved])=>{
      if(!offset||saved.messages.length)setData(saved);
    });
    void api('inbox?'+params,undefined,'GET',controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      if(offset&&offset>=result.total){setOffset(Math.max(0,Math.floor((result.total-1)/50)*50));return;}
      setData(result);
    }).catch(error=>{if(!controller.signal.aborted)setFailure(notice(error));})
      .finally(()=>{cancel();if(!controller.signal.aborted)setLoading(false);});
    return ()=>{cancel();controller.abort();};
  },[offline,folder,query,offset,revision,account.canReceiveMail,account.canSendMail]);
  useEffect(()=>{
    if(!account.canReceiveMail)return;
    const apply=(result:any)=>{setAliases(result.aliases);setPremiumAliases(result.premium);};
    const cancel=previewDashboardReads(['mail/aliases'],([data])=>apply(data));
    void api('mail/aliases').then(apply).catch(()=>{}).finally(cancel);
    return cancel;
  },[account.canReceiveMail]);
  useEffect(()=>{
    const element=dialog.current;

    if(compose&&visible.current&&!element?.open)
      element?.showModal();

    return ()=>{
      if(element?.open)element.close();
    };
  },[compose]);
  useEffect(()=>{
    const sync=()=>{
      if(!visible.current||
        !/^\/mail(?:\/|$)/.test(location.pathname))return;

      setStatus('');
      setMessageId(mailLocation());
    };
    window.addEventListener('popstate',sync);
    return ()=>window.removeEventListener('popstate',sync);
  },[]);
  useEffect(()=>{
    if(!messageId)return;
    let current=true;
    const path='inbox/'+messageId+'/view';
    const cancel=previewDashboardReads([path],([message])=>setLoaded({id:messageId,message}));
    void api(path).then(message=>{
      if(!current)return;
      cancel();setLoaded({id:messageId,message});
      if(!offline&&!message.flags?.includes('\\Seen')&&message.folder!=='Drafts'){
        void api('inbox/'+messageId,{action:'read',enabled:true},'PATCH').then(({updated})=>{
          if(updated){setLoaded(previous=>previous?.id===messageId?{...previous,message:{...previous.message,flags:[...new Set([...(previous.message.flags??[]),'\\Seen'])]}}:previous);refreshMail();}
        }).catch(error=>{if(current)setStatus(notice(error));});
      }
    }).catch(error=>{if(current)setStatus(notice(error));});
    return ()=>{current=false;cancel();};
  },[messageId,offline]);

  function returnToInbox() {
    if(!visible.current)return;

    if(window.history.state?.inboxNavigation) window.history.back();
    else {
      replaceInboxLocation();
      setMessageId(null);
    }
  }

  async function changeMessages(ids:string[],change:MailChange){
    setBusy(true);setStatus('');
    try{
      const {updated}=await api('inbox',{ids,...change},'PATCH');
      if(!updated)throw new Error('These messages are no longer available.');
      if(open&&ids.includes(open.id)){
        if(change.action==='move'){
          replaceInboxLocation();setMessageId(null);
        }else{
          const flag=change.action==='read'?'\\Seen':'\\Flagged';
          const flags=new Set(open.message.flags??[]);
          if(change.enabled)flags.add(flag);else flags.delete(flag);
          setLoaded({...open,message:{...open.message,flags:[...flags]}});
        }
      }
      refreshMail();
      setStatus(change.action==='move'?formatAccountMessage('uiMovedToMailbox',{name:folderLabel(change.folder)}):updated===1?accountMessage('uiMessageUpdated',"Message updated."):formatAccountMessage('uiMessagesUpdated',{count:updated}));
      return true;
    }catch(error){setStatus(notice(error));return false;}
    finally{setBusy(false);}
  }
  async function deleteMessages(ids:string[]){
    if(!await confirmAction(ids.length===1?accountMessage('uiDeleteEmailQuestion','Permanently delete this email?'):formatAccountMessage('uiDeleteEmailsQuestion',{count:ids.length}),accountMessage('nfDeletePermanently','Delete permanently')))return false;
    setBusy(true);
    try{
      const {deleted}=await api('inbox',{ids,folder:'Trash'},'DELETE');
      if(!deleted)throw new Error('These messages are no longer in Trash.');
      if(open&&ids.includes(open.id)){replaceInboxLocation();setMessageId(null);}
      setStatus(deleted===1?accountMessage('emailDeleted',"Email deleted."):formatAccountMessage('uiEmailsDeleted',{count:deleted}));
      refreshMail();return true;
    }catch(error){setStatus(notice(error));return false;}
    finally{setBusy(false);}
  }
  async function editFolder(action:'create'|'rename'|'delete',name:string,next?:string){
    if(action==='delete'&&!await confirmAction(formatAccountMessage('uiDeleteEmptyMailbox',{name}),accountMessage('nfDeleteFolder','Delete folder')))return false;
    setBusy(true);
    try{
      await api('inbox/folders',{action,name,next});
      chooseFolder(action==='delete'?'INBOX':next??name);refreshMail();return true;
    }catch(error){setStatus(notice(error));return false;}
    finally{setBusy(false);}
  }
  function startDraft(values={to:'',subject:'',text:''},id='',file?:{name:string;content:string},from='',operation=''){
    localDrafts.open(operation);
    setDraft(values);setDraftId(id);setAttachment(file);setSender(from);
    setFormatted(false);setDeliveryError('');setCompose(true);
  }
  async function resumeDraft(){
    if(!open)return;
    const {message,id}=open;
    const [file]=message.attachments;
    if(message.hasHtml&&!message.formatted){
      setStatus(accountMessage('uiRichDraftHint',"This draft uses rich formatting. Finish it in your mail client to preserve the original."));
      return;
    }
    if(message.attachments.length>1||file?.size>256*1024){
      setStatus(accountMessage('uiDraftSizeHint',"This draft has attachments that exceed the dashboard composer limits. You can finish it in your mail client."));
      return;
    }
    setBusy(true);
    try{
      let existing;
      if(file){
        const response=await fetch('/account/inbox/'+id+'/attachments/'+file.index);
        if(!response.ok)throw new Error('Could not load the draft attachment.');
        existing={name:file.name,content:await fileAsBase64(new File([await response.blob()],file.name))};
      }
      startDraft({to:message.toAddress??'',subject:message.subject,text:message.text},id,existing,
        aliases.some(alias=>alias.active&&alias.premium&&alias.address===message.address)?message.address:'');
      setFormatted(message.formatted??false);
    }catch(error){setStatus(notice(error));}
    finally{setBusy(false);}
  }
  function quoteMessage(forward:boolean){
    if(!open)return;
    const message=open.message;
    const prefix=forward?'Fwd: ':'Re: ';
    startDraft({to:forward?'':message.address??'',subject:(message.subject.toLowerCase().startsWith(prefix.toLowerCase())?message.subject:prefix+message.subject).slice(0,120),text:'\n\n'+formatAccountMessage('uiQuotedSender',{name:message.from})+'\n'+message.text.split('\n').map(line=>'> '+line).join('\n').slice(0,27000)});
  }
  async function saveDraft(){
    setBusy(true);setDeliveryError('');
    try{
      const fields={...draft,id:draftId||undefined,from:sender||undefined,formatted,attachment};
      if(localDrafts.local){
        await localDrafts.save(fields);
        if(messageId){replaceInboxLocation();setMessageId(null);}
        setDraftId('');setCompose(false);setStatus('');
        return;
      }
      const {id}=await api('inbox/drafts',fields);
      chooseFolder('Drafts');
      if(messageId){replaceInboxLocation();setMessageId(null);}
      setDraftId(id);setCompose(false);setStatus(accountMessage('nfDraftSaved',"Draft saved."));refreshMail();
    }catch(error){setDeliveryError(notice(error));}
    finally{setBusy(false);}
  }

  return <section className="xc-card xc-pad xc-mailbox">
    <header className="xc-mail-top"><div className="xc-row-head"><span className="xc-symbol xc-sky"><Mail size={21}/></span><strong className="xc-mail-identity">{account.mailbox??accountMessage('uiXCenterMailbox','X-Center mailbox')}</strong></div>
      {account.canSendMail&&(!offline||localDrafts.enabled)&&<button type="button" className="xc-button xc-primary" onClick={()=>startDraft()}><MailPlus size={18}/> {accountMessage('newEmail',"New email")}</button>}
    </header>
    {(account.canReceiveMail||account.canSendMail)?<div hidden={!!messageId}>
      {offline&&<p role="status">{accountMessage('offlineMailbox','Offline · Showing saved messages and searching their previews.')}</p>}
      <LocalMailDrafts colors={{ink:'var(--ink, currentColor)',muted:'var(--muted, currentColor)',line:'var(--line, #8888)'}}
        busy={busy} drafts={localDrafts} edit={item=>{
          startDraft({to:item.to,subject:item.subject,text:item.text},item.id,item.attachment,item.from,item.operation);
          setFormatted(item.formatted);
        }} remove={id=>{void (async()=>{
          if(!await confirmAction(accountMessage('draftDiscardBody','Delete this unsynced draft from this device?'),accountMessage('draftDiscard','Discard local draft')))return;
          setBusy(true);
          try{await localDrafts.remove(id);}catch{setStatus(accountMessage('draftLocalError','Could not save this draft on this device.'));}
          finally{setBusy(false);}
        })();}}/>
      <MailboxList offline={offline} folder={folder} data={data} loading={loading} busy={busy} failure={failure} offset={offset}
        onFolder={chooseFolder} onQuery={values=>{setQuery(values);setOffset(0);}} onOffset={setOffset} onRefresh={refreshMail}
        onOpen={item=>{
          if(!visible.current)return;

          setStatus('');
          setLoaded(null);

          window.history.pushState(
            {inboxNavigation:true},'','/mail/'+item.id
          );

          setMessageId(item.id);

          window.dispatchEvent(
            new Event('xid:nested-navigation')
          );
        }}
        onChange={changeMessages} onDelete={deleteMessages} onFolderEdit={editFolder}/>
    </div>:<p>{accountMessage('nfMailUnavailable',"Mailbox delivery is unavailable.")}</p>}
    {messageId&&<button className="xc-button xc-secondary xc-self-start" onClick={()=>{setStatus('');returnToInbox();}}><ChevronLeft size={17}/> {accountMessage('uiBackToMail',"Back to mail")}</button>}
    {messageId&&!open&&!status&&<Skeleton kind="detail" label={accountMessage('uiLoadingMessage',"Loading message")}/>}
    {open&&<article className="xc-mail-reader xc-stack">
      <div className="xc-mail-reader-actions xc-actions">
        {account.canSendMail&&(!offline||localDrafts.enabled&&(open.message.folder!=='Drafts'||!open.message.attachments.length))&&(open.message.folder==='Drafts'?<button className="xc-button xc-primary" disabled={busy} onClick={()=>void resumeDraft()}>{accountMessage('nfEditDraft',"Edit draft")}</button>:<>
          <button className="xc-button xc-secondary" onClick={()=>quoteMessage(false)}><Reply size={17}/> {accountMessage('nfReply',"Reply")}</button>
          <button className="xc-button xc-secondary" onClick={()=>quoteMessage(true)}><Forward size={17}/> {accountMessage('nfForward',"Forward")}</button></>)}
        {!offline&&<><button className="xc-button xc-secondary" disabled={busy} aria-pressed={open.message.flags?.includes('\\Flagged')??false} onClick={()=>void changeMessages([open.id],{action:'flagged',enabled:!open.message.flags?.includes('\\Flagged')})}><Star size={17}/> {open.message.flags?.includes('\\Flagged')?accountMessage('nfUnflag',"Unflag"):accountMessage('nfFlag',"Flag")}</button>
        <button className="xc-button xc-secondary" disabled={busy} onClick={()=>void changeMessages([open.id],{action:'read',enabled:!open.message.flags?.includes('\\Seen')})}>{open.message.flags?.includes('\\Seen')?accountMessage('nfMarkUnread',"Mark unread"):accountMessage('nfMarkRead',"Mark read")}</button>
        <button className="xc-button xc-secondary" disabled={busy} onClick={()=>void changeMessages([open.id],{action:'move',folder:['Archive','Trash','Junk'].includes(open.message.folder)?'INBOX':'Archive'})}><Archive size={17}/> {['Archive','Trash','Junk'].includes(open.message.folder)?accountMessage('nfMoveToInbox',"Move to Inbox"):accountMessage('nfArchive',"Archive")}</button>
        <button className="xc-button xc-secondary" disabled={busy} onClick={()=>open.message.folder==='Trash'?void deleteMessages([open.id]):void changeMessages([open.id],{action:'move',folder:'Trash'})}><Trash2 size={17}/> {open.message.folder==='Trash'?accountMessage('nfDeletePermanently',"Delete permanently"):accountMessage('nfMoveToTrash',"Move to Trash")}</button>
        {!!data?.folders.length&&<select aria-label={accountMessage('uiMoveEmailTo',"Move email to")} value="" disabled={busy} onChange={event=>{if(event.target.value)void changeMessages([open.id],{action:'move',folder:event.target.value});}}><option value="">{accountMessage('nfMoveTo',"Move to…")}</option>{data.folders.filter(item=>item.name!==open.message.folder&&item.name!=='Drafts'&&item.name!=='Sent').map(item=><option key={item.name} value={item.name}>{folderLabel(item.name)}</option>)}</select>}
        </>}
      </div>
      <header className="xc-stack xc-mail-envelope">
        <h3>{open.message.subject||accountMessage('noSubject','(No subject)')}</h3>
        <div><strong>{open.message.from||accountMessage('nfUnknownSender','Unknown sender')}</strong>{open.message.to&&<p>To {open.message.to}</p>}</div>
        {open.message.received>0&&<time dateTime={new Date(open.message.received).toISOString()}>{date(open.message.received)}</time>}
        <div className="xc-actions">{open.message.badges?.verified&&<span className="xc-pill"><BadgeCheck size={16}/> {accountMessage('nfVerifiedSender',"Verified sender")}</span>}{open.message.badges?.admin&&<span className="xc-pill"><ShieldCheck size={16}/> {accountMessage('nfAdministrator',"Administrator")}</span>}</div>
      </header>
      <div className="xc-mail-body">{open.message.text||accountMessage('uiMessageNoBody','This message has no text body.')}</div>
      {!offline&&!!open.message.attachments.length&&<section aria-label={accountMessage('nfAttachments',"Attachments")} className="xc-stack">{open.message.attachments.map(file=><a className="xc-button xc-secondary xc-self-start" key={file.index} href={'/account/inbox/'+open.id+'/attachments/'+file.index}><Paperclip size={16}/> {file.name} · {formatBytes(file.size)}</a>)}</section>}
      {!offline&&<a href={'/account/inbox/'+open.id}>{accountMessage('downloadEmail','Download original email')}</a>}
    </article>}
    {!messageId&&account.externalMailLimits&&<p>{accountMessage('uiExternalEmailAllowance',"External email allowance:")} {account.externalMailLimits.usedToday} / {account.externalMailLimits.daily??'unlimited'} {accountMessage('uiToday',"today ·")} {account.externalMailLimits.usedMonth} / {account.externalMailLimits.monthly??'unlimited'} {accountMessage('uiThisMonth',"this month.")}</p>}
    {!messageId&&!offline&&account.canReceiveMail&&<section className="xc-mail-tools"><div className="xc-actions"><button className="xc-button xc-secondary" onClick={()=>setCreatingAlias(!creatingAlias)}>{accountMessage('nfCreateAlias',"Create private email address")}</button><a className="xc-button xc-secondary" href="/mail-clients">{accountMessage('nfMailClients',"Mail clients")}</a></div>{creatingAlias&&<form className="xc-stack" onSubmit={event=>{event.preventDefault();setBusy(true);void api('mail/aliases',{name:aliasName||undefined}).then(()=>api('mail/aliases')).then(result=>{setAliases(result.aliases);setAliasName('');setCreatingAlias(false);setStatus(accountMessage('nfAliasCreated',"Private address created."));}).catch(error=>setStatus(notice(error))).finally(()=>setBusy(false));}}>{account.admin&&premiumAliases&&<label>{accountMessage('nfAliasName',"Address name (optional)")}<input value={aliasName} maxLength={24} pattern="[a-zA-Z][a-zA-Z0-9]{2,23}" onChange={e=>setAliasName(e.target.value)}/></label>}<p>{accountMessage('uiGenerateAliasHint',"Generate a separate address that delivers to this inbox.")}</p><button className="xc-button xc-primary" disabled={busy}>{accountMessage('nfCreateAddress',"Create address")}</button></form>}</section>}
    {!messageId&&aliases.length>0&&<section id="private-addresses" className="xc-stack">
      <h3>{accountMessage('privateAddresses','Hide My Email addresses')} · {aliases.filter(item=>item.active).length} {accountMessage('uiOn',"On /")} {aliases.filter(item=>!item.active).length} {accountMessage('modeOff',"Off")}</h3><p>{accountMessage('uiForwardingHint',"On forwards incoming mail to your inbox. Off stops new deliveries to that address.")}</p>
      {aliases.map(item=><div className="xc-list-row" key={item.address}>
        <div><strong>{item.address}</strong><p>{item.active?accountMessage('uiAliasEnabled',"On")+' · '+(item.premium?accountMessage('uiPremiumAddress',"Premium address"):accountMessage('uiPrivateAddress',"Private address")):accountMessage('nfAliasOff',"Off · Not receiving mail")}</p><small>{item.clientLabel??(item.client.startsWith('dashboard')?accountMessage('nfCreatedByYou',"Created by you"):item.client)}</small></div>
        {!offline&&!item.active&&<button type="button" className="xc-button xc-secondary" onClick={async()=>{if(!await confirmAction(formatAccountMessage('nfDeleteAliasTitle',{address:item.address}),accountMessage('nfDeleteAddress','Delete address')))return;void api('mail/aliases/'+item.address+'?permanent=true',{},'DELETE').then(()=>setAliases(items=>items.filter(alias=>alias.address!==item.address))).catch(error=>setStatus(notice(error)));}}>{accountMessage('nfDeleteAddress',"Delete address")}</button>}
        {!offline&&!item.active&&<button className="xc-button xc-secondary" disabled={busy} onClick={()=>{setBusy(true);void api('mail/aliases/'+item.address,{active:true},'PUT').then(()=>api('mail/aliases')).then(r=>{setAliases(r.aliases);setStatus(accountMessage('nfAliasEnabled',"Private address enabled."));}).catch(e=>setStatus(notice(e))).finally(()=>setBusy(false));}}>{accountMessage('nfTurnOn',"Turn on")}</button>}
        {!offline&&item.active&&<button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>{
          if(confirmAlias!==item.address){setConfirmAlias(item.address);return;}
          setBusy(true);
          void api('mail/aliases/'+item.address,{},'DELETE').then(()=>api('mail/aliases'))
            .then(result=>{setAliases(result.aliases);setConfirmAlias('');setStatus(accountMessage('nfAliasDisabled',"Private address disabled."));})
            .catch(error=>setStatus(notice(error))).finally(()=>setBusy(false));
        }}>{confirmAlias===item.address?accountMessage('uiConfirmStoppingDelivery',"Confirm stopping delivery"):accountMessage('disableAddress','Disable address')}</button>}
        {confirmAlias===item.address&&<button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setConfirmAlias('')}>{accountMessage('cancel','Cancel')}</button>}
      </div>)}
    </section>}
    {compose&&<dialog ref={dialog} className="xc-compose-dialog" aria-labelledby="compose-title"
      onCancel={event=>{event.preventDefault();if(!busy)setCompose(false);}}>
      <div className="xc-compose-header"><h2 id="compose-title">{accountMessage('newEmail','New email')}</h2>
        <button type="button" className="xc-button xc-secondary" aria-label={accountMessage('uiCloseCompose',"Close compose")} disabled={busy} onClick={()=>setCompose(false)}><X size={19}/></button>
      </div>
      <form className="xc-stack" onSubmit={event=>{
        event.preventDefault();
        if(busy||localDrafts.local||webOffline())return;
        setBusy(true);setDeliveryError('');
        void api('mail/send',{...draft,from:sender||undefined,formatted,attachment,draftId:draftId||undefined}).then(result=>{
          setFormatted(false);setAttachment(undefined);
          setDraft({to:'',subject:'',text:''});setCompose(false);setStatus(result.sentCopy===false?accountMessage('nfSentNoCopy',"Message sent. The Sent copy could not be saved."):accountMessage('uiMessageAcceptedForDelivery',"Message accepted for delivery."));refreshMail();
          if(result.sentCopy!==false&&draftId&&open?.id===draftId){replaceInboxLocation();setMessageId(null);}
        }).catch(error=>setDeliveryError(notice(error))).finally(()=>setBusy(false));
      }}>
        {localDrafts.local&&<p role="status">{accountMessage('draftSaveHint','Save a draft here. Send it from Drafts when online.')}</p>}
        {!localDrafts.local&&!account.externalMailSubmission&&<p>{accountMessage('uiSendToAXCenterMailbox',"Send to a X-Center mailbox.")}</p>}
        <label>{accountMessage('uiFrom',"From")}<select value={sender} onChange={event=>setSender(event.target.value)}><option value="">{account.mailbox}</option>{sender&&!aliases.some(item=>item.active&&item.premium&&item.address===sender)&&<option value={sender}>{sender}</option>}{aliases.filter(item=>item.active&&item.premium).map(item=><option key={item.address} value={item.address}>{item.address}</option>)}</select></label>
        <label>{accountMessage('recipient','Recipient')}<input type="email" autoFocus required maxLength={254} value={draft.to} onChange={event=>setDraft({...draft,to:event.target.value})}/></label>
        <label>{accountMessage('subject','Subject')}<input required maxLength={120} value={draft.subject} onChange={event=>setDraft({...draft,subject:event.target.value})}/></label>
        <label>{accountMessage('message','Message')}<textarea ref={editor} maxLength={30000} aria-label={accountMessage('message','Message')} required rows={5} value={draft.text} onChange={event=>setDraft({...draft,text:event.target.value})}/></label>
        <div className="xc-compose-tools" role="group" aria-label={accountMessage('uiMessageTools',"Message tools")}>
          <button type="button" className="xc-button xc-secondary" aria-label={accountMessage('uiBoldSelectedText',"Bold selected text")} onClick={()=>wrapSelection('**')}><Bold size={18}/></button>
          <button type="button" className="xc-button xc-secondary" aria-label={accountMessage('uiItalicizeSelectedText',"Italicize selected text")} onClick={()=>wrapSelection('_')}><Italic size={18}/></button>
          <button type="button" className="xc-button xc-secondary" aria-label={accountMessage('uiAttachAFileUpTo256KB',"Attach a file up to 256 KB")} onClick={()=>filePicker.current?.click()}><Paperclip size={18}/></button>
        </div>
        <input hidden ref={filePicker} type="file" onChange={event=>{
          const file=event.target.files?.[0];event.target.value='';
          if(!file)return;
          if(file.size>256*1024 || !file.size){setDeliveryError(accountMessage('uiSmallFileHint','Choose a file between 1 byte and 256 KB.'));return;}
          setBusy(true);
          void fileAsBase64(file).then(content=>{setAttachment({name:file.name,content});setDeliveryError('');})
            .catch(error=>setDeliveryError(notice(error))).finally(()=>setBusy(false));
        }}/>
        {attachment&&<button type="button" className="xc-button xc-secondary" onClick={()=>setAttachment(undefined)}>{accountMessage('pkRemove',"Remove")} {attachment.name}</button>}
        {deliveryError&&<p role="alert">{deliveryError}</p>}
        <div className="xc-actions"><button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>void saveDraft()}>{localDrafts.changed?accountMessage('draftAsCopy','Save as new draft'):accountMessage('nfSaveDraft',"Save draft")}</button>{!localDrafts.local&&<button className="xc-button xc-primary xc-self-start" disabled={busy}>{busy?accountMessage('uiSending',"Sending…"):accountMessage('sendEmail','Send email')}</button>}</div>
      </form>
    </dialog>}
    {status&&<p role="status">{status}</p>}
  </section>;
}

