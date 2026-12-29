// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useId,useRef,useState} from 'react';
import {CheckCircle2,ContactRound,Search,X} from 'lucide-react';
import {api} from './web-account';
import {accountMessage as t} from './account-locale';
import {useDavContactLink} from './dav-contact-link';
import ListPages from './ListPages.web';

type Props={friend:string;username:string};

export default function DavContactLink(props:Props){
  const [open,show]=useState(false);
  return <>
    <button type="button" className="xc-button xc-secondary" aria-haspopup="dialog" aria-expanded={open}
      onClick={()=>show(true)}><ContactRound size={18} aria-hidden/>{t('clLink','Link to X-Center contact')}</button>
    {open&&<ContactSheet key={props.friend} {...props} close={()=>show(false)}/>}
  </>;
}

function ContactSheet({friend,username,close}:Props&{close:()=>void}){
  const link=useDavContactLink(friend,api);
  const title=useId(),dialog=useRef<HTMLDialogElement>(null),list=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{if(list.current)list.current.scrollTop=0;},[link.query,link.pages.page,link.pages.size]);
  return <dialog className="xc-intro xc-contact-sheet" aria-labelledby={title} ref={dialog} onCancel={close}>
    <div className="xc-contact-heading">
      <h2 id={title}>{t('clLink','Link to X-Center contact')}<small>@{username}</small></h2>
      <button type="button" className="xc-close" onClick={close} aria-label={t('clClose','Close contacts')}><X size={20}/></button>
    </div>
    <div className="xc-contact-content" ref={list}>
      <p>{t('clExplain','Privately associate this friend with a contact in your X-Center address book. Your friend won’t see your contact details.')}</p>
      {link.bookNote&&<p className="xc-contact-book">{link.bookNote}</p>}
      {link.info?.link&&<div className="xc-actions">
        <strong role="status">{t('clLinked','Contact linked')}</strong>
        <button type="button" className="xc-button xc-secondary" disabled={link.busy} onClick={()=>void link.unlink()}>{t('clUnlink','Unlink contact')}</button>
      </div>}
      {link.truncated&&<p>{t('clTruncated','Showing up to 500 contact choices.')}</p>}
      {link.searchable&&<label className="xc-contact-search">
        <Search size={18} aria-hidden/>
        <input type="search" aria-label={t('search','Search')} placeholder={t('search','Search')}
          autoComplete="off" value={link.query} onChange={event=>link.search(event.target.value)}/>
      </label>}
      {link.busy&&<p role="status">{t('clLoading','Loading contacts…')}</p>}
      {link.error?<div className="xc-actions"><span role="alert">{link.error}</span>
        <button type="button" className="xc-button xc-secondary" onClick={()=>void link.retry()}>{t('dirRetry','Try again')}</button>
      </div>:<>
        {!link.busy&&!link.contacts.length&&<p role="status">{link.query?t('uiNoResults','No results.'):t('clEmpty','No contacts available. Sync a contact through Internet Accounts first.')}</p>}
        <ListPages state={link.pages} label={t('contacts','Contacts')}/>
        <div aria-busy={link.busy}>{link.contacts.map(contact=>
          <button type="button" key={contact.name} className="xc-contact-choice"
            disabled={link.busy||contact.ambiguous} aria-pressed={link.selected(contact)} onClick={()=>void link.link(contact)}>
            <span>{contact.label}{contact.ambiguous?' · '+t('clDuplicate','Duplicate identifier'):''}</span>
            {link.selected(contact)&&<CheckCircle2 size={20} aria-hidden/>}
          </button>)}</div>
      </>}
    </div>
  </dialog>;
}
